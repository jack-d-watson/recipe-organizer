import type { DraftIngredient, DraftTechnique, ImportResult, RecipeDraft } from '../recipe/types';
import { parseTextDuration } from './duration';
import { parseIngredientLine } from './ingredient';
import { parseQuantity } from './quantity';

type SectionKind = 'ingredients' | 'steps' | 'notes';

interface Section {
  kind: SectionKind;
  start: number; // index of the heading line in the cleaned lines
  lines: string[];
}

export interface ParseTextOptions {
  source: RecipeDraft['source'];
  title?: string;
}

export const WARNING_NO_INGREDIENTS = 'No ingredients found.';
export const WARNING_NO_STEPS = 'No steps found.';
export const WARNING_TITLE_GUESSED = 'Title was guessed from the first line.';

const HEADINGS: Record<string, SectionKind> = {
  ingredients: 'ingredients',
  instructions: 'steps',
  directions: 'steps',
  method: 'steps',
  steps: 'steps',
  preparation: 'steps',
  notes: 'notes',
  'recipe notes': 'notes',
  tips: 'notes',
};
const STOP_HEADING =
  /^(nutrition|comments|leave a comment|leave a reply|reader interactions|reviews|\d+\s+(comments|responses|thoughts|reviews))\b/i;

// Browser print headers and footers: "12/20/2020 Title", "https://site/page/ 1/2", "3/20", "15 of 29 11/29/26, 11:26 AM".
const DATE_FIRST = /^\d{1,2}\/\d{1,2}\/\d{2,4}\b/;
const URL_FOOTER = /^https?:\/\/\S+(\s+\d+\s*\/\s*\d+)?$/;
const PAGE_COUNTER = /^\d+\s*\/\s*\d+$/;
const PAGE_OF = /^\d+\s+of\s+\d+(\s+\d{1,2}\/\d{1,2}\/\d{2,4}.*)?$/i;
const REPEAT_LIMIT = 3;

// Values come after the label on the same line (": ", tab, or space) or on the next line.
const FIELD_LABEL = /^(servings|yield|makes|prep time|cook time|total time)\b\s*:?\s*(.*)$/i;
const FIELD_WINDOW = 40;

const NUMBERED_ITEM = [/^\d+[.)]\s+/, /^step\s+\d+[:.]?\s*/i, /^\d+\s+(?=[A-Z])/];
const NUMBER_ONLY = /^\d+[.)]?$/;
// Unambiguous step starts; "2 Tbsp butter" must not count, so the "1 Capital" form is left out.
const STEP_START = [/^\d+[.)]\s+/, /^step\s+\d+/i, NUMBER_ONLY];
const WRAP_LENGTH = 50;

/** The text before the first tab, without a trailing colon. */
function labelOf(line: string): string {
  return line.split('\t')[0].trim().replace(/:$/, '').trim();
}

function headingKind(line: string): SectionKind | undefined {
  return HEADINGS[labelOf(line).toLowerCase()];
}

function cleanLines(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);

  return lines.filter(
    (line) =>
      !URL_FOOTER.test(line) &&
      !DATE_FIRST.test(line) &&
      !PAGE_COUNTER.test(line) &&
      !PAGE_OF.test(line.replace(/\t+/g, ' ')) &&
      // Repeats are print headers and footers; ingredient lines can repeat across groups, so they are kept.
      (headingKind(line) !== undefined || parseQuantity(line) !== null || (counts.get(line) ?? 0) < REPEAT_LIMIT),
  );
}

function splitSections(lines: string[]): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  lines.forEach((line, index) => {
    const kind = headingKind(line);
    if (kind) {
      current = { kind, start: index, lines: [] };
      sections.push(current);
    } else if (STOP_HEADING.test(labelOf(line))) {
      current = null;
    } else if (current) {
      current.lines.push(line.replace(/\t+/g, ' ').trim());
    }
  });
  return sections;
}

/** The ingredient section with the most quantity lines; ties go to the later one. */
function chooseIngredientSection(sections: Section[]): Section | undefined {
  let best: Section | undefined;
  let bestScore = -1;
  for (const section of sections) {
    if (section.kind !== 'ingredients') continue;
    const score = section.lines.filter((line) => parseQuantity(line) !== null).length;
    if (score >= bestScore) {
      best = section;
      bestScore = score;
    }
  }
  return best;
}

function countQuantityLines(lines: string[]): number {
  return lines.filter((line) => parseQuantity(line) !== null).length;
}

function isGroupHeader(line: string): boolean {
  return parseQuantity(line) === null && line.length <= 40 && (line.endsWith(':') || /^for the\b/i.test(line));
}

function continuesLine(line: string, previous: string | undefined): boolean {
  return previous !== undefined && (line.startsWith('(') || (/^[a-z]/.test(line) && previous.length >= WRAP_LENGTH));
}

/**
 * Ingredient-looking lines at the top of a steps section, up to the first step.
 * Two-column print layouts put both headings first and the ingredients under "Instructions".
 */
function leadingIngredientLines(lines: string[]): string[] {
  const taken: string[] = [];
  for (const line of lines) {
    if (STEP_START.some((re) => re.test(line))) break;
    const looksLikeIngredient =
      parseQuantity(line) !== null || isGroupHeader(line) || continuesLine(line, taken[taken.length - 1]);
    if (!looksLikeIngredient) break;
    taken.push(line);
  }
  return taken;
}

function parseIngredients(lines: string[]): DraftIngredient[] {
  const rows: { raw: string; group?: string }[] = [];
  let group: string | undefined;

  for (const line of lines) {
    if (isGroupHeader(line)) {
      group = line.replace(/:$/, '').trim();
      continue;
    }
    const previous = rows[rows.length - 1];
    if (previous && continuesLine(line, previous.raw)) {
      previous.raw = `${previous.raw} ${line}`;
      continue;
    }
    rows.push({ raw: line, group });
  }

  return rows.map(({ raw, group: groupName }) => ({
    ...parseIngredientLine(raw),
    ...(groupName ? { group: groupName } : {}),
  }));
}

/** Splits steps or notes into items at numbers; with no numbers, each line is an item. */
function parseItems(lines: string[]): string[] {
  const isNumbered = (line: string) => NUMBER_ONLY.test(line) || NUMBERED_ITEM.some((re) => re.test(line));
  if (!lines.some(isNumbered)) return lines;

  const items: string[] = [];
  let startNext = false;
  for (const line of lines) {
    if (NUMBER_ONLY.test(line)) {
      startNext = true;
      continue;
    }
    const prefix = NUMBERED_ITEM.find((re) => re.test(line));
    if (prefix || startNext || items.length === 0) {
      items.push(prefix ? line.replace(prefix, '') : line);
      startNext = false;
    } else {
      items[items.length - 1] = `${items[items.length - 1]} ${line}`;
    }
  }
  return items.filter(Boolean);
}

function readFields(lines: string[], anchor: number): Partial<RecipeDraft> {
  if (anchor < 0) return {};
  const fields: Partial<RecipeDraft> = {};
  for (let i = Math.max(0, anchor - FIELD_WINDOW); i < anchor; i++) {
    const match = FIELD_LABEL.exec(lines[i].replace(/\t+/g, ' '));
    if (!match) continue;
    const value = (match[2].trim() || lines[i + 1] || '').trim();
    if (!value) continue;
    const label = match[1].toLowerCase();
    if (['servings', 'yield', 'makes'].includes(label)) {
      fields.servings ??= value;
    } else {
      const minutes = parseTextDuration(value);
      if (minutes === undefined) continue;
      if (label === 'prep time') fields.prepMinutes ??= minutes;
      if (label === 'cook time') fields.cookMinutes ??= minutes;
      if (label === 'total time') fields.totalMinutes ??= minutes;
    }
  }
  return fields;
}

/** Rule-based parse of recipe text: keeps known sections and fields, drops everything else. */
export function parseRecipeText(text: string, options: ParseTextOptions): ImportResult {
  const lines = cleanLines(text);
  const sections = splitSections(lines);
  const ingredientSection = chooseIngredientSection(sections);
  const anchor = ingredientSection?.start ?? -1;

  const stepSection =
    sections.find((s) => s.kind === 'steps' && s.start > anchor) ?? sections.find((s) => s.kind === 'steps');
  const noteLines = sections.filter((s) => s.kind === 'notes' && s.start > anchor).flatMap((s) => s.lines);

  let ingredientLines = ingredientSection?.lines ?? [];
  let stepLines = stepSection?.lines ?? [];
  const spilled = leadingIngredientLines(stepLines);
  if (countQuantityLines(spilled) > countQuantityLines(ingredientLines)) {
    ingredientLines = spilled;
    stepLines = stepLines.slice(spilled.length);
  }

  const techniques: DraftTechnique[] = [
    ...parseItems(stepLines).map((text) => ({ kind: 'step' as const, text })),
    ...parseItems(noteLines).map((text) => ({ kind: 'note' as const, text })),
  ];
  const ingredients = parseIngredients(ingredientLines);

  const warnings: string[] = [];
  if (ingredients.length === 0) warnings.push(WARNING_NO_INGREDIENTS);
  if (!techniques.some((t) => t.kind === 'step')) warnings.push(WARNING_NO_STEPS);

  let title = options.title?.trim() ?? '';
  if (!title) {
    title = lines.find((line) => headingKind(line) === undefined) ?? '';
    warnings.push(WARNING_TITLE_GUESSED);
  }

  return {
    draft: {
      title,
      ...readFields(lines, anchor),
      ingredients,
      techniques,
      tags: [],
      source: options.source,
    },
    warnings,
  };
}

/** True when a parse found ingredients or steps. */
export function hasRecipeContent({ draft }: ImportResult): boolean {
  return draft.ingredients.length > 0 || draft.techniques.some((t) => t.kind === 'step');
}
