import { readFileSync } from 'fs';
import { join } from 'path';
import { parseRecipeText } from '../parse/text';
import { parseTextDuration } from '../parse/duration';

const text = readFileSync(join(__dirname, 'fixtures/blog-printout.txt'), 'utf8');
const { draft, warnings } = parseRecipeText(text, { source: { type: 'text' } });
const steps = draft.techniques.filter((t) => t.kind === 'step').map((t) => t.text);
const notes = draft.techniques.filter((t) => t.kind === 'note').map((t) => t.text);

test('picks the recipe-card ingredients, joins "(105g)", and sets the group', () => {
  expect(draft.ingredients.map((i) => [i.raw, i.group])).toEqual([
    ['1 cup unsalted butter, softened', undefined],
    ['1/3 cup sugar', undefined],
    ['2 1/4 cups all purpose flour', undefined],
    ['1/2 teaspoon salt', undefined],
    ['1/3 cup raspberry jam -- I used seedless jam for this recipe (105g)', 'For the filling'],
  ]);
  expect(draft.ingredients[2]).toMatchObject({ quantity: 2.25, unit: 'cup' });
});

test('splits steps on numbers and joins wrapped lines', () => {
  expect(steps).toEqual([
    'Beat the butter and sugar until creamy, about 2 minutes.',
    'Mix in the flour and salt.',
    'Roll into balls, press a thumbprint into each, and fill with jam.',
    'Bake for 11 minutes.',
  ]);
});

test('puts numbered notes after the steps', () => {
  expect(notes).toEqual([
    'Make ahead: the dough keeps in the fridge for 3 days.',
    'Freeze baked cookies for up to 3 months.',
  ]);
  expect(draft.techniques.findIndex((t) => t.kind === 'note')).toBe(4);
});

test('reads servings and times', () => {
  expect(draft).toMatchObject({ servings: '24 cookies', prepMinutes: 20, cookMinutes: 65, totalMinutes: 85 });
});

test('guesses the title and says so', () => {
  expect(draft.title).toBe('Raspberry Thumbprint Cookies');
  expect(warnings).toEqual(['Title was guessed from the first line.']);
});

test('drops story, comments, nutrition, headers, URLs, dates, and page counters', () => {
  expect(JSON.stringify(draft)).not.toMatch(
    /childhood|margarine|Leave a Comment|example\.com|12\/20\/2020|Calories|Example Kitchen/,
  );
});

test('CRLF line endings give the same result', () => {
  expect(parseRecipeText(text.replace(/\n/g, '\r\n'), { source: { type: 'text' } })).toEqual({ draft, warnings });
});

test('a given title is used without a warning', () => {
  const r = parseRecipeText(text, { source: { type: 'pdf' }, title: 'From Metadata' });
  expect(r.draft.title).toBe('From Metadata');
  expect(r.warnings).toEqual([]);
});

test('lowercase lines join only after a long, wrapped ingredient line', () => {
  const r = parseRecipeText(
    'Ingredients\n1 cup unsalted butter softened to room temperature, cut into\ncubes\n1 tsp vanilla\nsalt and pepper to taste\nInstructions\n1. Mix.',
    { source: { type: 'text' } },
  );
  expect(r.draft.ingredients.map((i) => i.raw)).toEqual([
    '1 cup unsalted butter softened to room temperature, cut into cubes',
    '1 tsp vanilla',
    'salt and pepper to taste',
  ]);
});

test('a section with no numbered lines makes one item per line', () => {
  const r = parseRecipeText('Ingredients\n1 cup rice\nDirections\nRinse the rice.\nBoil it.', { source: { type: 'text' } });
  expect(r.draft.techniques).toEqual([
    { kind: 'step', text: 'Rinse the rice.' },
    { kind: 'step', text: 'Boil it.' },
  ]);
});

test('warns when no steps are found', () => {
  expect(parseRecipeText('Ingredients\n1 cup rice', { source: { type: 'text' } }).warnings).toContain('No steps found.');
});

test.each([
  ['20 minutes', 20],
  ['1 hour 5 minutes', 65],
  ['1 hr 30 mins', 90],
  ['2 hours', 120],
  ['45 min', 45],
  ['about an hour', undefined],
])('parseTextDuration(%s)', (input, minutes) => {
  expect(parseTextDuration(input)).toBe(minutes);
});

describe('browser print layouts', () => {
  const parse = (t: string) => parseRecipeText(t, { source: { type: 'pdf' } });
  const stepTexts = (t: string) => parse(t).draft.techniques.filter((x) => x.kind === 'step').map((x) => x.text);

  test('two-column layout: ingredients that follow "Instructions" before step 1 become ingredients', () => {
    const text = [
      'Lemon Bars',
      'Ingredients',
      'Instructions',
      '1 cup flour',
      '1/2 cup butter, melted and cooled to room temperature before mixing',
      '(113g)',
      '2 large eggs',
      '1. Mix the flour and butter.',
      '2. Bake for 20 minutes.',
    ].join('\n');
    expect(parse(text).draft.ingredients.map((i) => i.raw)).toEqual([
      '1 cup flour',
      '1/2 cup butter, melted and cooled to room temperature before mixing (113g)',
      '2 large eggs',
    ]);
    expect(stepTexts(text)).toEqual(['Mix the flour and butter.', 'Bake for 20 minutes.']);
  });

  test('a sidebar under "Ingredients" loses to the quantity lines after "Instructions"', () => {
    const text = [
      'Sugar Cookies',
      'Ingredients',
      '5 from 41 reviews',
      'Email Address\tFirst Name',
      'SUBSCRIBE',
      'Instructions',
      '3 cups all-purpose flour',
      '1 and 1/2 teaspoons baking powder',
      '1/2 teaspoon salt',
      '1',
      'Whisk the flour, baking powder, and salt.',
      '2',
      'Bake for 12 minutes.',
    ].join('\n');
    expect(parse(text).draft.ingredients.map((i) => i.raw)).toEqual([
      '3 cups all-purpose flour',
      '1 and 1/2 teaspoons baking powder',
      '1/2 teaspoon salt',
    ]);
    expect(stepTexts(text)).toEqual(['Whisk the flour, baking powder, and salt.', 'Bake for 12 minutes.']);
  });

  test('drops print headers and footers: date + title, URL + page counter, "N of M" + date', () => {
    const text = [
      '12/20/2020 Lemon Bars - Example Kitchen',
      'https://example.com/lemon-bars/ 1/2',
      'Lemon Bars',
      'Ingredients',
      '1 cup flour',
      'Instructions',
      '1. Mix the flour',
      'with water.',
      '15 of 29 \t11/29/26, 11:26 AM',
      '2. Bake.',
      '12/20/2020 Lemon Bars - Example Kitchen',
      'https://example.com/lemon-bars/ 2/2',
    ].join('\n');
    const { draft } = parse(text);
    expect(draft.title).toBe('Lemon Bars');
    expect(stepTexts(text)).toEqual(['Mix the flour with water.', 'Bake.']);
  });
});

describe('review fixes', () => {
  const parse = (t: string) => parseRecipeText(t, { source: { type: 'text' } });

  test('ingredient lines repeated across groups are kept', () => {
    const groups = ['For the cake:', 'For the filling:', 'For the frosting:'];
    const text = ['Layer Cake', 'Ingredients']
      .concat(...groups.map((g) => [g, '1 cup sugar', '1 teaspoon vanilla extract', '1/4 teaspoon salt']))
      .concat(['Instructions', '1. Make each layer.'])
      .join('\n');
    expect(parse(text).draft.ingredients).toHaveLength(9);
  });

  test('comment threads after Notes are dropped', () => {
    const text = [
      'Ingredients', '1 cup rice', 'Instructions', '1. Boil.', 'Notes', 'Rinse first.',
      '14 Comments', 'Great recipe!', 'Leave a Reply', 'Your email address will not be published.',
    ].join('\n');
    expect(parse(text).draft.techniques.filter((t) => t.kind === 'note').map((t) => t.text)).toEqual(['Rinse first.']);
  });
});
