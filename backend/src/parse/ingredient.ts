import type { DraftIngredient } from '../recipe/types';
import { parseQuantity } from './quantity';

const UNITS: Record<string, string[]> = {
  cup: ['c', 'cup', 'cups'],
  tablespoon: ['tbsp', 'tbs', 'tbl', 'tablespoon', 'tablespoons'],
  teaspoon: ['tsp', 'teaspoon', 'teaspoons'],
  'fluid ounce': ['fl oz', 'fl. oz', 'fluid ounce', 'fluid ounces'],
  ounce: ['oz', 'ounce', 'ounces'],
  pound: ['lb', 'lbs', 'pound', 'pounds'],
  gram: ['g', 'gr', 'gram', 'grams'],
  kilogram: ['kg', 'kilogram', 'kilograms'],
  milliliter: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'],
  liter: ['l', 'liter', 'liters', 'litre', 'litres'],
  pinch: ['pinch', 'pinches'],
  dash: ['dash', 'dashes'],
  clove: ['clove', 'cloves'],
  can: ['can', 'cans'],
  stick: ['stick', 'sticks'],
  package: ['package', 'packages', 'pkg'],
  quart: ['qt', 'quart', 'quarts'],
  pint: ['pt', 'pint', 'pints'],
  gallon: ['gal', 'gallon', 'gallons'],
  slice: ['slice', 'slices'],
  sprig: ['sprig', 'sprigs'],
  bunch: ['bunch', 'bunches'],
  jar: ['jar', 'jars'],
};

const ALIAS_TO_UNIT = new Map<string, string>();
for (const [unit, aliases] of Object.entries(UNITS)) {
  for (const alias of aliases) ALIAS_TO_UNIT.set(alias, unit);
}

// Longest aliases first so "cups" wins over "c" and "fl oz" over "fl".
const UNIT_PATTERN = new RegExp(
  `^\\s*(${[...ALIAS_TO_UNIT.keys()]
    .sort((a, b) => b.length - a.length)
    .map((alias) => alias.replace(/[.]/g, '\\.').replace(/ /g, '\\s+'))
    .join('|')})\\.?(?![a-z])`,
  'i',
);

export function parseIngredientLine(raw: string): DraftIngredient {
  const text = raw.replace(/\u00a0/g, ' ').trim();
  const quantity = parseQuantity(text);
  if (!quantity) return { raw };

  let rest = text.slice(quantity.length);
  const result: DraftIngredient = { raw, quantity: quantity.value };

  const unitMatch = UNIT_PATTERN.exec(rest);
  if (unitMatch) {
    result.unit = ALIAS_TO_UNIT.get(unitMatch[1].toLowerCase().replace(/\s+/g, ' '));
    rest = rest.slice(unitMatch[0].length);
  }

  const item = rest.trim().replace(/^of\s+/i, '');
  if (item) result.item = item;
  return result;
}
