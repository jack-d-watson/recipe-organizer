import request from 'supertest';
import { importFromHtml } from '../import/fromHtml';
import { FetchPageError } from '../import/fetchPage';
import { parseIsoDuration } from '../parse/duration';
import { htmlToText } from '../parse/html';
import { fixture, makeTestApp } from './helpers';

const URL_ = 'https://example.com/macarons';

test('maps JSON-LD, skips the broken block, and takes notes from the page', () => {
  const { draft, warnings } = importFromHtml(fixture('recipe-jsonld.html'), URL_);
  expect(draft).toMatchObject({
    title: "Mom's Macarons",
    description: 'Crisp & chewy.',
    servings: '24 cookies',
    prepMinutes: 60,
    cookMinutes: 15,
    totalMinutes: 75,
    category: 'Dessert',
    cuisine: 'French',
    tags: ['cookies', 'gluten-free'],
    source: { type: 'url', value: URL_ },
  });
  expect(draft.ingredients.map((i) => i.raw)).toEqual(['100 g almond flour', '3 large egg whites']);
  expect(draft.ingredients.every((i) => i.group === undefined)).toBe(true);
  expect(draft.techniques).toEqual([
    { kind: 'step', text: 'Sift the almond flour.' },
    { kind: 'step', text: 'Whip the egg whites.' },
    { kind: 'step', text: 'Bake for 15 minutes.' },
    { kind: 'step', text: 'Cool, then fill.' },
    { kind: 'note', text: 'Age the egg whites overnight.' },
  ]);
  expect(warnings).toEqual([]);
});

test('falls back to the text rules when there is no Recipe data', () => {
  const { draft, warnings } = importFromHtml(fixture('recipe-plain.html'), URL_);
  expect(draft.title).toBe('Weeknight Noodles');
  expect(draft.ingredients.map((i) => i.raw)).toEqual(['8 oz egg noodles', '1 cup shredded cheddar']);
  expect(draft.techniques.map((t) => t.text)).toEqual(['Boil the noodles.', 'Stir in the cheese.']);
  expect(draft.source).toEqual({ type: 'url', value: URL_ });
  expect(warnings).toContain('Title was guessed from the first line.');
});

test.each([
  ['PT20M', 20],
  ['PT1H5M', 65],
  ['P0DT2H', 120],
  ['', undefined],
  ['soon', undefined],
  [undefined, undefined],
])('parseIsoDuration(%s)', (input, minutes) => {
  expect(parseIsoDuration(input)).toBe(minutes);
});

test('htmlToText puts list items on their own lines and drops scripts', () => {
  expect(
    htmlToText('<body><script>x=1</script><ul><li>1 cup flour</li><li>2 eggs</li></ul></body>')
      .split('\n')
      .filter(Boolean),
  ).toEqual(['1 cup flour', '2 eggs']);
});

test('POST /api/import/url returns the draft', async () => {
  const { app } = await makeTestApp({ fetchPage: async () => fixture('recipe-jsonld.html') });
  const { body } = await request(app).post('/api/import/url').send({ url: URL_ }).expect(200);
  expect(body.draft.title).toBe("Mom's Macarons");
});

test('fetch failure gives the spec message', async () => {
  const { app } = await makeTestApp({
    fetchPage: async () => {
      throw new FetchPageError('404');
    },
  });
  await request(app)
    .post('/api/import/url')
    .send({ url: URL_ })
    .expect(422, { error: "Couldn't load this page. Save it as a PDF or paste the recipe text instead." });
});

test.each(['ftp://example.com/x', 'not a url', ''])('rejects %p without fetching', async (url) => {
  const fetchPage = jest.fn();
  const { app } = await makeTestApp({ fetchPage });
  await request(app)
    .post('/api/import/url')
    .send({ url })
    .expect(422, { error: 'Enter a web address that starts with http:// or https://.' });
  expect(fetchPage).not.toHaveBeenCalled();
});

test('htmlToText breaks lines around headings and table cells', () => {
  const lines = htmlToText(
    '<body><a href="#r">Jump to Recipe</a><h2>Ingredients</h2><ul><li>1 cup flour</li></ul>' +
      '<table><tr><td>Prep Time</td><td>20 mins</td></tr></table><figcaption>Photo</figcaption><h3>Notes</h3></body>',
  ).split('\n');
  expect(lines).toEqual(['Jump to Recipe', 'Ingredients', '1 cup flour', 'Prep Time', '20 mins', 'Photo', 'Notes']);
});

test('a site that blocks the request gets the blocked message', async () => {
  const { app } = await makeTestApp({
    fetchPage: async () => {
      throw new FetchPageError('403', { blocked: true });
    },
  });
  await request(app)
    .post('/api/import/url')
    .send({ url: URL_ })
    .expect(422, {
      error: 'This site blocked the import. Save the page as a PDF or paste the recipe text instead.',
    });
});
