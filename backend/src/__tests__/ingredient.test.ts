import { parseIngredientLine } from '../parse/ingredient';

test.each([
  ['1 cup flour', 1, 'cup', 'flour'],
  ['2 1/4 cups all purpose flour (280g)', 2.25, 'cup', 'all purpose flour (280g)'],
  ['1-1/4 cups sugar', 1.25, 'cup', 'sugar'],
  ['½ tsp salt', 0.5, 'teaspoon', 'salt'],
  ['2½ Tbsp. butter', 2.5, 'tablespoon', 'butter'],
  ['1 ½ cups milk', 1.5, 'cup', 'milk'],
  ['1-2 cloves garlic', 1, 'clove', 'garlic'],
  ['2–3 tablespoons honey', 2, 'tablespoon', 'honey'],
  ['1 to 2 cups broth', 1, 'cup', 'broth'],
  ['1/2-3/4 cup water', 0.5, 'cup', 'water'],
  ['0.5 lb ground beef', 0.5, 'pound', 'ground beef'],
  ['100g almond flour', 100, 'gram', 'almond flour'],
  ['1 cup of rolled oats', 1, 'cup', 'rolled oats'],
  ['3 large egg whites', 3, undefined, 'large egg whites'],
  ['1 cup sugar', 1, 'cup', 'sugar'],
  ['2 garlic cloves', 2, undefined, 'garlic cloves'],
])('parses %s', (raw, quantity, unit, item) => {
  expect(parseIngredientLine(raw)).toEqual({ raw, quantity, unit, item });
});

test('keeps only raw when there is no quantity', () => {
  expect(parseIngredientLine('Salt and pepper, to taste')).toEqual({ raw: 'Salt and pepper, to taste' });
});
