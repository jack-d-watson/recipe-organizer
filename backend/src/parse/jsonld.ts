import * as cheerio from 'cheerio';
import type { DraftTechnique, ImportResult, RecipeDraft } from '../recipe/types';
import { parseIsoDuration } from './duration';
import { htmlSnippetToText } from './html';
import { parseIngredientLine } from './ingredient';
import { WARNING_NO_INGREDIENTS, WARNING_NO_STEPS, WARNING_TITLE_GUESSED } from './text';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecipeType(type: unknown): boolean {
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
}

function findRecipeNode(node: unknown, depth = 0): JsonObject | null {
  if (depth > 5) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRecipeNode(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!isObject(node)) return null;
  if (isRecipeType(node['@type'])) return node;
  return '@graph' in node ? findRecipeNode(node['@graph'], depth + 1) : null;
}

/** The first schema.org Recipe in the page's JSON-LD blocks; blocks that fail to parse are skipped. */
export function findJsonLdRecipe(html: string): JsonObject | null {
  const $ = cheerio.load(html);
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    const raw = script.children.map((child) => ('data' in child ? child.data : '')).join('');
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    const recipe = findRecipeNode(data);
    if (recipe) return recipe;
  }
  return null;
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  return htmlSnippetToText(String(value)) || undefined;
}

function texts(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.map(text).filter((s): s is string => Boolean(s));
}

function joined(value: unknown): string | undefined {
  return texts(value).join(', ') || undefined;
}

function keywords(value: unknown): string[] {
  const words = typeof value === 'string' ? value.split(',') : texts(value);
  return [...new Set(words.map((w) => (text(w) ?? '').toLowerCase()).filter(Boolean))];
}

function instructions(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/\n+/).map(text).filter((s): s is string => Boolean(s));
  if (Array.isArray(value)) return value.flatMap(instructions);
  if (isObject(value)) {
    if ('itemListElement' in value) return instructions(value.itemListElement);
    const step = text(value.text) ?? text(value.name);
    return step ? [step] : [];
  }
  return [];
}

function longest(values: string[]): string | undefined {
  return values.reduce<string | undefined>((best, v) => (!best || v.length > best.length ? v : best), undefined);
}

/** Maps a schema.org Recipe node to a draft. `pageTitle` is used only when the node has no name. */
export function mapJsonLdRecipe(node: JsonObject, source: RecipeDraft['source'], pageTitle = ''): ImportResult {
  const name = text(node.name);
  const title = name ?? pageTitle;
  const techniques: DraftTechnique[] = instructions(node.recipeInstructions).map((step) => ({ kind: 'step', text: step }));
  const ingredients = texts(node.recipeIngredient).map(parseIngredientLine);

  const warnings: string[] = [];
  if (ingredients.length === 0) warnings.push(WARNING_NO_INGREDIENTS);
  if (techniques.length === 0) warnings.push(WARNING_NO_STEPS);
  if (!name) warnings.push(WARNING_TITLE_GUESSED);

  const draft: RecipeDraft = { title, ingredients, techniques, tags: keywords(node.keywords), source };
  const optional: Partial<RecipeDraft> = {
    description: text(node.description),
    servings: longest(texts(node.recipeYield)),
    prepMinutes: parseIsoDuration(node.prepTime),
    cookMinutes: parseIsoDuration(node.cookTime),
    totalMinutes: parseIsoDuration(node.totalTime),
    category: joined(node.recipeCategory),
    cuisine: joined(node.recipeCuisine),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) Object.assign(draft, { [key]: value });
  }
  return { draft, warnings };
}
