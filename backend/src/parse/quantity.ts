const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4,
  '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6,
  '⅚': 5 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
};
const FRACTION_CHARS = `[${Object.keys(UNICODE_FRACTIONS).join('')}]`;
const WHOLE_THEN_UNICODE = new RegExp(`^(\\d+) ?(${FRACTION_CHARS})`);
const LONE_UNICODE = new RegExp(`^(${FRACTION_CHARS})`);
const RANGE_SEPARATOR = /^\s*(?:-|–|—|to)\s*/i;

export interface ParsedQuantity {
  value: number;
  length: number; // characters consumed from the start of the text
}

function fraction(numerator: string, denominator: string): number | null {
  const d = Number(denominator);
  return d === 0 ? null : Number(numerator) / d;
}

function parseSingle(text: string): ParsedQuantity | null {
  let m: RegExpExecArray | null;

  // Hyphenated mixed number first, so "1-1/4" is 1.25 rather than a range.
  if ((m = /^(\d+)-(\d+)\/(\d+)/.exec(text))) {
    const f = fraction(m[2], m[3]);
    return f === null ? null : { value: Number(m[1]) + f, length: m[0].length };
  }
  if ((m = /^(\d+) +(\d+)\/(\d+)/.exec(text))) {
    const f = fraction(m[2], m[3]);
    return f === null ? null : { value: Number(m[1]) + f, length: m[0].length };
  }
  if ((m = WHOLE_THEN_UNICODE.exec(text))) {
    return { value: Number(m[1]) + UNICODE_FRACTIONS[m[2]], length: m[0].length };
  }
  if ((m = LONE_UNICODE.exec(text))) {
    return { value: UNICODE_FRACTIONS[m[1]], length: m[0].length };
  }
  if ((m = /^(\d+)\/(\d+)/.exec(text))) {
    const f = fraction(m[1], m[2]);
    return f === null ? null : { value: f, length: m[0].length };
  }
  if ((m = /^(\d*\.\d+|\d+)/.exec(text))) {
    return { value: Number(m[1]), length: m[0].length };
  }
  return null;
}

/**
 * Reads a quantity at the start of `text`. A range ("1-2", "1 to 2") keeps the
 * lower number but consumes both halves.
 */
export function parseQuantity(text: string): ParsedQuantity | null {
  const first = parseSingle(text);
  if (!first) return null;

  const separator = RANGE_SEPARATOR.exec(text.slice(first.length));
  if (separator) {
    const second = parseSingle(text.slice(first.length + separator[0].length));
    if (second) {
      return { value: first.value, length: first.length + separator[0].length + second.length };
    }
  }
  return first;
}
