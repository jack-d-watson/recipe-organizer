# Recipe Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline in the current session. Steps use checkbox (`- [ ]`) syntax for tracking. Do not commit; leave all changes in the working tree.

**Goal:** Import recipes from a URL, pasted text, or a text PDF; review them on a confirm step; save them as typed JSON files.

**Architecture:** The Express backend owns all parsing (JSON-LD, rule-based text, PDF text) and storage (`backend/data`). The Next.js frontend has one `/import` page with an input step and a confirm step, and reaches the backend only through Next.js rewrites of `/api/*`.

**Tech Stack:** pnpm 9 workspaces, Express 4 + TypeScript (CommonJS), Jest + ts-jest + Supertest, zod 4, cheerio 1.2, pdf-parse 2, multer 2, pdf-lib (tests only), Next.js 14 Pages Router, Chakra UI v2, Storybook 8.

**Spec:** `docs/superpowers/specs/2026-12-11-recipe-import-design.md`

## Global Constraints

- No AI anywhere: no Claude, no model APIs, no agentic parsing. Parsing is fixed, rule-based code.
- Nothing is saved without passing through the confirm step.
- New backend libraries must work under the CommonJS build and ts-jest.
- Every screen works at phone, tablet, and desktop widths; laid out for phone width first; inputs and buttons large enough to use by touch.
- URL fetch: only `http` and `https`; timeout; 5 MB response cap.
- PDF upload: PDF only, 10 MB max, processed in memory, not kept.
- Fewer than 20 words of PDF text means image-only.
- Lines appearing three or more times are print headers and footers.
- Exact messages:
  - URL fetch failure: "Couldn't load this page. Save it as a PDF or paste the recipe text instead."
  - Image-only PDF: "This PDF has no text to read. It may be a scan or an image. Paste the recipe text instead."
  - Unopenable PDF: "This PDF couldn't be opened."
- Test fixtures are hand-written samples, never copies of real recipe pages. Tests make no internet calls.
- Data lives under `DATA_DIR` (default `backend/data`), gitignored.

## Review Focus

1. Pasted text with Windows line endings, tabs between a label and its value, or non-breaking spaces must parse the same as clean text. Pinned in Task 2 (non-breaking spaces) and Task 4 (CRLF and tabs).
2. A long paste, such as a whole blog page well over Express's default 100 KB JSON limit, must be accepted. Pinned in Task 4.
3. A page with a broken JSON-LD block before the real one, or `@type` given as an array, must still import. Pinned in Task 5.
4. A URL that returns 404, isn't HTML, or is too large must give a friendly 422 and leave the server running. Pinned in Task 5.
5. A double tap on Save on a phone must not save two copies. Pinned in Task 7 (Saving story with a disabled button) and checked by hand in Task 8.

---

### Task 1: Backend app factory and tooling

**Files:**
- Create: `backend/src/app.ts`, `backend/src/__tests__/helpers.ts`, `backend/src/__tests__/app.test.ts`
- Modify: `backend/src/index.ts`, `backend/package.json` (via pnpm), `.gitignore`

**Interfaces:**
- Produces: `createApp(deps: AppDeps): Express` and `interface AppDeps { dataDir: string }` in `app.ts`. Task 5 adds `fetchPage: FetchPage` to `AppDeps`.
- Produces: `makeTestApp(overrides?: Partial<AppDeps>): Promise<{ app: Express; dataDir: string }>` in `helpers.ts`. It creates a fresh temp folder with `fs.mkdtemp` for `dataDir`.

- [ ] **Step 1: Install tooling and dependencies**

Run from the repo root:
```bash
npm install -g pnpm@9
pnpm install
pnpm --filter backend add cheerio@^1.2.0 multer@^2.0.0 pdf-parse@^2.4.5 zod@^4
pnpm --filter backend add -D @types/multer pdf-lib
pnpm --filter backend remove cors @types/cors
```
Expected: each command exits 0, and `pnpm-lock.yaml` updates.

- [ ] **Step 2: Write the failing test** in `app.test.ts`

```ts
test('GET /health returns ok', async () => {
  const { app } = await makeTestApp();
  await request(app).get('/health').expect(200, { status: 'ok' });
});
```

- [ ] **Step 3: Run it and see it fail**

Run: `cd backend && pnpm jest src/__tests__/app.test.ts`
Expected: FAIL, cannot find module `../app`.

- [ ] **Step 4: Implement `createApp` and move listening into `index.ts`**

- `app.ts`: `express.json({ limit: '2mb' })`, `/health`, no `cors()`.
- `index.ts`: read `PORT` (default 4000) and `DATA_DIR` (default `path.resolve(__dirname, '../data')`, which works from both `src/` and `dist/`). Call `createApp(...).listen(PORT)`. Tests never import `index.ts`.
- `.gitignore`: add `backend/data/`.

- [ ] **Step 5: Run the tests and check the server listens**

Run: `cd backend && pnpm test`. Expected: PASS.
Run: `pnpm --filter backend build && (PORT=4100 node backend/dist/index.js & sleep 2; curl -s localhost:4100/health; kill %1)`. Expected: `{"status":"ok"}`.

---

### Task 2: Recipe types and ingredient line parsing

**Files:**
- Create: `backend/src/recipe/types.ts`, `backend/src/parse/quantity.ts`, `backend/src/parse/ingredient.ts`
- Test: `backend/src/__tests__/ingredient.test.ts`

**Interfaces:**
- Produces in `types.ts`: `Recipe`, `Ingredient`, `Technique`, and `ChangeLogEntry`, copied verbatim from the spec's Types section. Also:
  ```ts
  export type DraftIngredient = Omit<Ingredient, 'id'>;
  export type DraftTechnique = Omit<Technique, 'id'>;
  export type RecipeDraft = Omit<Recipe, 'id' | 'createdAt' | 'updatedAt' | 'ingredients' | 'techniques'> & {
    ingredients: DraftIngredient[];
    techniques: DraftTechnique[];
  };
  export interface ImportResult { draft: RecipeDraft; warnings: string[] }
  ```
  `types.ts` has no imports, so the frontend can import it type-only (Task 8).
- Produces: `parseQuantity(text: string): { value: number; length: number } | null` in `quantity.ts`. `length` is the number of characters consumed, including a range's second half.
- Produces: `parseIngredientLine(raw: string): DraftIngredient` in `ingredient.ts`. It never sets `group`.

- [ ] **Step 1: Write the failing tests**

```ts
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
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd backend && pnpm jest src/__tests__/ingredient.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `parseQuantity` and `parseIngredientLine`**

- Normalize non-breaking spaces to spaces before matching; return `raw` unchanged.
- Try quantity forms at the start in this order: hyphen mixed number `\d+-\d+/\d+`, space mixed number `\d+ \d+/\d+`, a whole number followed by a Unicode fraction (optionally space-separated), a lone Unicode fraction, `\d+/\d+`, then decimal or integer. After a quantity, an optional range tail (`-`, `–`, `—`, or `to`, followed by another quantity) is consumed and ignored, so the lower number is kept. Checking the hyphen mixed number first keeps `1-1/4` from being read as a range.
- Unit: an optional space, then a word from a canonical-name alias map, case-insensitive, with an optional trailing `.`, ending at a word boundary (so `garlic` is not `g`). Canonical units: cup, tablespoon, teaspoon, ounce, fluid ounce, pound, gram, kilogram, milliliter, liter, pinch, dash, clove, can, stick, package, quart, pint, gallon, slice, sprig, bunch, jar. Include plurals and common abbreviations (`c`, `tbsp`, `tbs`, `tsp`, `oz`, `fl oz`, `lb`, `lbs`, `g`, `kg`, `ml`, `l`, `pkg`, `qt`, `pt`, `gal`).
- Item: the rest, trimmed, with a leading `of ` dropped. Leave it undefined if empty.

- [ ] **Step 4: Run the tests and see them pass**

Run: `cd backend && pnpm jest src/__tests__/ingredient.test.ts`. Expected: PASS.

---

### Task 3: Validation, storage, and `POST /api/recipes`

**Files:**
- Create: `backend/src/recipe/schema.ts`, `backend/src/recipe/store.ts`, `backend/src/recipe/routes.ts`
- Modify: `backend/src/app.ts`, `backend/src/__tests__/helpers.ts`
- Test: `backend/src/__tests__/recipes.test.ts`

**Interfaces:**
- Consumes: `RecipeDraft` and `Recipe` (Task 2), `parseIngredientLine` (Task 2), `createApp` and `makeTestApp` (Task 1).
- Produces: `recipeDraftSchema: z.ZodType<RecipeDraft>` in `schema.ts`. The type annotation makes the compiler keep the schema and `types.ts` in sync.
- Produces: `createRecipeStore(dataDir: string): RecipeStore`, with `interface RecipeStore { save(draft: RecipeDraft): Promise<Recipe> }`, in `store.ts`.
- Produces: `recipesRouter(store: RecipeStore): Router`, mounted at `/api/recipes`.
- Produces: `makeDraft(overrides?: Partial<RecipeDraft>): RecipeDraft` in `helpers.ts`. It returns a valid draft with a title, two ingredients (one with `group: 'Filling'`), two steps, and one note.

- [ ] **Step 1: Write the failing tests**

```ts
const UUID = /^[0-9a-f-]{36}$/;

test('saves a draft with ids and timestamps, and writes it to disk', async () => {
  const { app, dataDir } = await makeTestApp();
  const { body } = await request(app).post('/api/recipes').send(makeDraft()).expect(201);
  const recipe = body.recipe;
  expect(recipe.id).toMatch(UUID);
  expect(recipe.ingredients.every((i: Ingredient) => UUID.test(i.id))).toBe(true);
  expect(recipe.techniques.every((t: Technique) => UUID.test(t.id))).toBe(true);
  expect(recipe.createdAt).toBe(recipe.updatedAt);
  const onDisk = JSON.parse(await readFile(join(dataDir, 'recipes', `${recipe.id}.json`), 'utf8'));
  expect(onDisk).toEqual(recipe);
  expect(await readdir(join(dataDir, 'recipes'))).toEqual([`${recipe.id}.json`]); // no temp files left
});

test('re-parses ingredient lines on save and keeps groups', async () => {
  const draft = makeDraft({ ingredients: [{ raw: '1-1/4 cups sugar', quantity: 99, unit: 'gallon', group: 'Filling' }] });
  const { body } = await request((await makeTestApp()).app).post('/api/recipes').send(draft).expect(201);
  expect(body.recipe.ingredients[0]).toMatchObject({ raw: '1-1/4 cups sugar', quantity: 1.25, unit: 'cup', item: 'sugar', group: 'Filling' });
});

test('normalizes tags to lowercase without duplicates or blanks', async () => {
  const draft = makeDraft({ tags: [' Christmas', 'christmas', 'Cookies', ''] });
  const { body } = await request((await makeTestApp()).app).post('/api/recipes').send(draft).expect(201);
  expect(body.recipe.tags).toEqual(['christmas', 'cookies']);
});

test('accepts a manual draft with only a title', async () => {
  const draft = { title: 'Toast', ingredients: [], techniques: [], tags: [], source: { type: 'manual' } };
  await request((await makeTestApp()).app).post('/api/recipes').send(draft).expect(201);
});

test('rejects a blank title with 400', async () => {
  const { body } = await request((await makeTestApp()).app).post('/api/recipes').send(makeDraft({ title: '  ' })).expect(400);
  expect(body.error).toMatch(/title/i);
});

test('rejects an unknown technique kind with 400', async () => {
  const draft = makeDraft({ techniques: [{ kind: 'tip' as 'step', text: 'x' }] });
  await request((await makeTestApp()).app).post('/api/recipes').send(draft).expect(400);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `cd backend && pnpm jest src/__tests__/recipes.test.ts`. Expected: FAIL, 404 from the missing route.

- [ ] **Step 3: Implement the schema, store, and router**

- Schema: title is trimmed and must be non-empty ("Title is required."). Ingredient `raw` and technique `text` are non-empty strings. `kind` is `'step' | 'note'`. `source.type` is one of the four values. Minutes are non-negative integers, `approximateCost` is a non-negative number, and optional fields may be absent. Unknown keys are stripped.
- Store: give the recipe and each ingredient and technique an id with `crypto.randomUUID()`. Replace each ingredient's parsed fields with `parseIngredientLine(raw)` and keep `group`. Trim, lowercase, deduplicate, and drop empty tags. Set `createdAt = updatedAt = new Date().toISOString()`. Create `<dataDir>/recipes`, write `<id>.json.tmp` with two-space indentation, then `rename` it to `<id>.json`.
- Router: on validation failure, return 400 with `{ error }` built from the first issue as `<path>: <message>`.

- [ ] **Step 4: Run all backend tests and see them pass**

Run: `cd backend && pnpm test`. Expected: PASS.

---

### Task 4: Text parsing and `POST /api/import/text`

**Files:**
- Create: `backend/src/parse/duration.ts`, `backend/src/parse/text.ts`, `backend/src/import/routes.ts`, `backend/src/__tests__/fixtures/blog-printout.txt`
- Modify: `backend/src/app.ts`
- Test: `backend/src/__tests__/text.test.ts`, `backend/src/__tests__/importText.test.ts`

**Interfaces:**
- Consumes: `parseIngredientLine`, `ImportResult`, `RecipeDraft` (Task 2), `makeTestApp` (Task 1).
- Produces: `parseTextDuration(text: string): number | undefined` (minutes) in `duration.ts`.
- Produces: `parseRecipeText(text: string, options: { source: RecipeDraft['source']; title?: string }): ImportResult` in `text.ts`. A given `title` replaces the first-line guess and suppresses the title warning.
- Produces: `importRouter(deps: AppDeps): Router`, mounted at `/api/import`. Tasks 5 and 6 add routes to it.
- Warning strings: `'No ingredients found.'`, `'No steps found.'`, `'Title was guessed from the first line.'`

- [ ] **Step 1: Write the fixture** `blog-printout.txt` exactly as below. `⇥` stands for a real tab character.

```
Raspberry Thumbprint Cookies
Raspberry Thumbprint Cookies | Example Kitchen
https://example.com/raspberry-thumbprint-cookies/
12/20/2020
These cookies take me right back to my childhood in the countryside.
Every winter my grandmother baked them by the dozen.
Grab These Ingredients
Ingredients
Butter: use real butter, never margarine.
Jam: any flavor works, but raspberry is classic.
1/20
Raspberry Thumbprint Cookies | Example Kitchen
https://example.com/raspberry-thumbprint-cookies/
Servings:
24 cookies
Prep Time:
20 minutes
Cook Time ⇥1 hour 5 minutes
Total Time ⇥1 hour 25 minutes
Ingredients ⇥US Customary – Metric
1 cup unsalted butter, softened
1/3 cup sugar
2 1/4 cups all purpose flour
1/2 teaspoon salt
For the filling:
1/3 cup raspberry jam -- I used seedless jam for this recipe
(105g)
Raspberry Thumbprint Cookies | Example Kitchen
2/20
Instructions
1. Beat the butter and sugar until creamy,
about 2 minutes.
2. Mix in the flour and salt.
3. Roll into balls, press a thumbprint into each, and fill with jam.
4. Bake for 11 minutes.
Notes
1 Make ahead: the dough keeps in the fridge for 3 days.
2 Freeze baked cookies for up to 3 months.
Nutrition Facts (per serving)
Calories: 180kcal
Leave a Comment
I made these for my childhood friend and she loved them!
```

- [ ] **Step 2: Write the failing parser tests** in `text.test.ts`

```ts
const text = readFileSync(join(__dirname, 'fixtures/blog-printout.txt'), 'utf8');
const { draft, warnings } = parseRecipeText(text, { source: { type: 'text' } });
const steps = draft.techniques.filter(t => t.kind === 'step').map(t => t.text);
const notes = draft.techniques.filter(t => t.kind === 'note').map(t => t.text);

test('picks the recipe-card ingredients, joins "(105g)", and sets the group', () => {
  expect(draft.ingredients.map(i => [i.raw, i.group])).toEqual([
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
  expect(notes).toEqual(['Make ahead: the dough keeps in the fridge for 3 days.', 'Freeze baked cookies for up to 3 months.']);
  expect(draft.techniques.findIndex(t => t.kind === 'note')).toBe(4);
});
test('reads servings and times', () => {
  expect(draft).toMatchObject({ servings: '24 cookies', prepMinutes: 20, cookMinutes: 65, totalMinutes: 85 });
});
test('guesses the title and says so', () => {
  expect(draft.title).toBe('Raspberry Thumbprint Cookies');
  expect(warnings).toEqual(['Title was guessed from the first line.']);
});
test('drops story, comments, nutrition, headers, URLs, dates, and page counters', () => {
  expect(JSON.stringify(draft)).not.toMatch(/childhood|margarine|Leave a Comment|example\.com|12\/20\/2020|Calories|Example Kitchen/);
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
  const r = parseRecipeText('Ingredients\n1 cup unsalted butter softened to room temperature, cut into\ncubes\n1 tsp vanilla\nsalt and pepper to taste\nInstructions\n1. Mix.', { source: { type: 'text' } });
  expect(r.draft.ingredients.map(i => i.raw)).toEqual([
    '1 cup unsalted butter softened to room temperature, cut into cubes', '1 tsp vanilla', 'salt and pepper to taste',
  ]);
});
test('a section with no numbered lines makes one item per line', () => {
  const r = parseRecipeText('Ingredients\n1 cup rice\nDirections\nRinse the rice.\nBoil it.', { source: { type: 'text' } });
  expect(r.draft.techniques).toEqual([{ kind: 'step', text: 'Rinse the rice.' }, { kind: 'step', text: 'Boil it.' }]);
});
test('warns when no steps are found', () => {
  expect(parseRecipeText('Ingredients\n1 cup rice', { source: { type: 'text' } }).warnings).toContain('No steps found.');
});
test.each([['20 minutes', 20], ['1 hour 5 minutes', 65], ['1 hr 30 mins', 90], ['2 hours', 120], ['45 min', 45], ['about an hour', undefined]])(
  'parseTextDuration(%s)', (input, minutes) => expect(parseTextDuration(input)).toBe(minutes));
```

- [ ] **Step 3: Write the failing endpoint tests** in `importText.test.ts`

```ts
test('returns a draft for pasted text', async () => {
  const { body } = await request((await makeTestApp()).app).post('/api/import/text').send({ text }).expect(200);
  expect(body.draft.source).toEqual({ type: 'text' });
  expect(body.draft.ingredients).toHaveLength(5);
});
test('accepts a 1.5 MB paste', async () => {
  const long = 'Once upon a time in the countryside.\n'.repeat(40_000) + text;
  await request((await makeTestApp()).app).post('/api/import/text').send({ text: long }).expect(200);
});
test('rejects blank text with 422', async () => {
  await request((await makeTestApp()).app).post('/api/import/text').send({ text: '  \n ' })
    .expect(422, { error: 'Paste some recipe text first.' });
});
test('rejects text with no ingredients or steps with 422', async () => {
  await request((await makeTestApp()).app).post('/api/import/text').send({ text: 'Just a story about my childhood.' })
    .expect(422, { error: "Couldn't find ingredients or steps in this text." });
});
```

- [ ] **Step 4: Run them and see them fail**

Run: `cd backend && pnpm jest src/__tests__/text.test.ts src/__tests__/importText.test.ts`. Expected: FAIL.

- [ ] **Step 5: Implement `parseTextDuration`, `parseRecipeText`, and the `/text` route**

The spec's Text rules apply. These are the decisions it leaves open:
1. Normalize `\r\n` to `\n` and non-breaking spaces to spaces. Trim each line. A line's **label** is its text before the first tab, trimmed and with any trailing `:` removed.
2. Drop a line if it is only a URL (`^https?://\S+$`), only a date (`^\d{1,2}/\d{1,2}/\d{2,4}`, with an optional time after it), or only a page counter (`^\d+\s*/\s*\d+$`). Also drop a non-heading line that appears three or more times. Drop blank lines.
3. A heading's label matches a known heading case-insensitively. A stop heading matches when the label *starts with* a stop phrase (this catches `Nutrition Facts (per serving)`).
4. Split the text into sections at headings. Choose the ingredient section with the most lines that start with a quantity (`parseQuantity`), and break ties toward the later one. Steps come from the first steps section after it. Notes come from every notes section after it, appended after the steps.
5. Ingredient lines: a line without a quantity that is 40 characters or less, and that ends with `:` or starts with `For the`, sets the group (with the trailing `:` removed). A line starting with `(` joins the line before it. A line starting with a lowercase letter joins only when the line before it is 50 or more characters long.
6. Steps and notes: an item starts at `^\d+[.)]\s+`, at `^step\s+\d+[:.]?\s*` (case-insensitive), or at `^\d+\s+(?=[A-Z])`, and the number prefix is stripped. A line that is only a number starts an item that uses the next line. Other lines join the current item with a space. If a section has no numbered lines, each line is its own item.
7. Servings and times: search the 40 cleaned lines before the chosen ingredient heading. Match the labels `Servings`, `Yield`, `Makes`, `Prep Time`, `Cook Time`, and `Total Time`. The value is the rest of the line after the label, tab, or colon, or the next line if that is empty.
8. Title: `options.title`, otherwise the first cleaned line that isn't a heading, plus the title warning.
9. Route: return 422 for blank text and when there are neither ingredients nor steps, using the messages in the tests.

- [ ] **Step 6: Run all backend tests and see them pass**

Run: `cd backend && pnpm test`. Expected: PASS.

---

### Task 5: URL import

**Files:**
- Create: `backend/src/parse/html.ts`, `backend/src/parse/jsonld.ts`, `backend/src/import/fromHtml.ts`, `backend/src/import/fetchPage.ts`, `backend/src/__tests__/fixtures/recipe-jsonld.html`, `backend/src/__tests__/fixtures/recipe-plain.html`
- Modify: `backend/src/parse/duration.ts`, `backend/src/import/routes.ts`, `backend/src/app.ts`, `backend/src/index.ts`, `backend/src/__tests__/helpers.ts`
- Test: `backend/src/__tests__/url.test.ts`, `backend/src/__tests__/fetchPage.test.ts`

**Interfaces:**
- Consumes: `parseRecipeText`, `parseIngredientLine`, `importRouter`.
- Produces: `parseIsoDuration(value: unknown): number | undefined` in `duration.ts`.
- Produces: `htmlToText(html: string): string` in `html.ts`. It reads only `<body>`, removes `script`, `style`, `noscript`, `template`, and `svg`, and turns `br` and the ends of block elements (`p`, `div`, `li`, `h1`–`h6`, `tr`, `section`, `article`) into line breaks.
- Produces: `importFromHtml(html: string, url: string): ImportResult` in `fromHtml.ts`.
- Produces: `type FetchPage = (url: string) => Promise<string>`, `fetchPage: FetchPage`, and `class FetchPageError extends Error` in `fetchPage.ts`. `AppDeps` gains `fetchPage: FetchPage`. `makeTestApp` defaults it to a function that rejects, and `index.ts` passes the real one.

- [ ] **Step 1: Write the fixtures**

`recipe-jsonld.html`:
```html
<!doctype html>
<html><head><title>Mom's Macarons</title>
<script type="application/ld+json">{ this is not json </script>
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","name":"Macarons page"},
 {"@type":["Recipe","NewsArticle"],"name":"Mom&#39;s Macarons","description":"<p>Crisp &amp; chewy.</p>",
  "recipeYield":["24","24 cookies"],"prepTime":"PT1H","cookTime":"PT15M","totalTime":"PT1H15M",
  "recipeCategory":"Dessert","recipeCuisine":["French"],"keywords":"Cookies, Gluten-Free, cookies",
  "recipeIngredient":["100 g almond flour","3 large egg whites"],
  "recipeInstructions":[
   {"@type":"HowToSection","name":"Shells","itemListElement":[
     {"@type":"HowToStep","text":"Sift the almond flour."},{"@type":"HowToStep","text":"Whip the egg whites."}]},
   {"@type":"HowToStep","text":"Bake for 15 minutes."},"Cool, then fill."]}]}
</script></head>
<body><p>My mom made these every Christmas when I was a child.</p>
<h2>Ingredients</h2><ul><li>100 g almond flour</li><li>3 large egg whites</li></ul>
<h2>Instructions</h2><ol><li>Sift the almond flour.</li></ol>
<h3>Notes</h3><ol><li>Age the egg whites overnight.</li></ol>
<h3>Nutrition</h3><p>Calories: 90</p></body></html>
```

`recipe-plain.html`:
```html
<html><body><h1>Weeknight Noodles</h1><p>Story about noodles.</p>
<h2>Ingredients</h2><ul><li>8 oz egg noodles</li><li>1 cup shredded cheddar</li></ul>
<h2>Directions</h2><ol><li>Boil the noodles.</li><li>Stir in the cheese.</li></ol></body></html>
```

- [ ] **Step 2: Write the failing tests** in `url.test.ts`

```ts
const URL_ = 'https://example.com/macarons';
test('maps JSON-LD, skips the broken block, and takes notes from the page', () => {
  const { draft, warnings } = importFromHtml(fixture('recipe-jsonld.html'), URL_);
  expect(draft).toMatchObject({
    title: "Mom's Macarons", description: 'Crisp & chewy.', servings: '24 cookies',
    prepMinutes: 60, cookMinutes: 15, totalMinutes: 75, category: 'Dessert', cuisine: 'French',
    tags: ['cookies', 'gluten-free'], source: { type: 'url', value: URL_ },
  });
  expect(draft.ingredients.map(i => i.raw)).toEqual(['100 g almond flour', '3 large egg whites']);
  expect(draft.ingredients.every(i => i.group === undefined)).toBe(true);
  expect(draft.techniques).toEqual([
    { kind: 'step', text: 'Sift the almond flour.' }, { kind: 'step', text: 'Whip the egg whites.' },
    { kind: 'step', text: 'Bake for 15 minutes.' }, { kind: 'step', text: 'Cool, then fill.' },
    { kind: 'note', text: 'Age the egg whites overnight.' },
  ]);
  expect(warnings).toEqual([]);
});
test('falls back to the text rules when there is no Recipe data', () => {
  const { draft, warnings } = importFromHtml(fixture('recipe-plain.html'), URL_);
  expect(draft.title).toBe('Weeknight Noodles');
  expect(draft.ingredients.map(i => i.raw)).toEqual(['8 oz egg noodles', '1 cup shredded cheddar']);
  expect(draft.techniques.map(t => t.text)).toEqual(['Boil the noodles.', 'Stir in the cheese.']);
  expect(draft.source).toEqual({ type: 'url', value: URL_ });
  expect(warnings).toContain('Title was guessed from the first line.');
});
test.each([['PT20M', 20], ['PT1H5M', 65], ['P0DT2H', 120], ['', undefined], ['soon', undefined], [undefined, undefined]])(
  'parseIsoDuration(%s)', (input, minutes) => expect(parseIsoDuration(input)).toBe(minutes));
test('htmlToText puts list items on their own lines and drops scripts', () => {
  expect(htmlToText('<body><script>x=1</script><ul><li>1 cup flour</li><li>2 eggs</li></ul></body>').split('\n').filter(Boolean))
    .toEqual(['1 cup flour', '2 eggs']);
});
test('POST /api/import/url returns the draft', async () => {
  const { app } = await makeTestApp({ fetchPage: async () => fixture('recipe-jsonld.html') });
  const { body } = await request(app).post('/api/import/url').send({ url: URL_ }).expect(200);
  expect(body.draft.title).toBe("Mom's Macarons");
});
test('fetch failure gives the spec message', async () => {
  const { app } = await makeTestApp({ fetchPage: async () => { throw new FetchPageError('404'); } });
  await request(app).post('/api/import/url').send({ url: URL_ })
    .expect(422, { error: "Couldn't load this page. Save it as a PDF or paste the recipe text instead." });
});
test.each(['ftp://example.com/x', 'not a url', ''])('rejects %p without fetching', async (url) => {
  const fetchPage = jest.fn();
  const { app } = await makeTestApp({ fetchPage });
  await request(app).post('/api/import/url').send({ url })
    .expect(422, { error: 'Enter a web address that starts with http:// or https://.' });
  expect(fetchPage).not.toHaveBeenCalled();
});
```

In `fetchPage.test.ts`, start a local `http.createServer` on port 0 with these routes: `/ok` (HTML), `/json` (`application/json`), `/big` (HTML, 5 MB + 1 byte), and `/missing` (404).
```ts
test('returns the HTML of a page', async () => expect(await fetchPage(`${base}/ok`)).toContain('<h1>'));
test.each(['/json', '/big', '/missing'])('rejects %s with FetchPageError', async (path) =>
  expect(fetchPage(`${base}${path}`)).rejects.toBeInstanceOf(FetchPageError));
```

- [ ] **Step 3: Run them and see them fail**

Run: `cd backend && pnpm jest src/__tests__/url.test.ts src/__tests__/fetchPage.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement the pieces in the order of the Interfaces block**

- JSON-LD: parse each block inside `try`/`catch` and skip blocks that fail. Walk arrays and `@graph`, and match `@type === 'Recipe'` or an array that includes it. When `recipeYield` is an array, use its longest string. Join an array `recipeCuisine` or `recipeCategory` with `, `. Split string `keywords` on commas, and lowercase, trim, and deduplicate them. A string `recipeInstructions` is split on newlines. Clean every string with `cheerio.load(s, null, false).text().trim()`.
- Notes: `parseRecipeText(htmlToText(html), { source })`, keeping only `note` techniques.
- Fallback: `parseRecipeText(htmlToText(html), { source: { type: 'url', value: url } })`.
- `fetchPage`: Node `fetch` with `AbortSignal.timeout(10_000)`, following redirects, with the header `user-agent: Mozilla/5.0 (compatible; RecipeOrganizer/1.0)`. Throw `FetchPageError` when the status isn't OK, when `content-type` doesn't include `html`, or when the streamed body passes 5 MB.
- Route `/url`: check that `new URL(url).protocol` is `http:` or `https:`, otherwise return 422. Then fetch, catch `FetchPageError` as 422 with the spec message, then `importFromHtml`. If the result has neither ingredients nor steps, return 422 "Couldn't find a recipe on this page. Save it as a PDF or paste the recipe text instead."

- [ ] **Step 5: Run all backend tests and see them pass**

Run: `cd backend && pnpm test`. Expected: PASS.

---

### Task 6: PDF import

**Files:**
- Create: `backend/src/parse/pdf.ts`, `backend/src/__tests__/pdfFixtures.ts`
- Modify: `backend/src/import/routes.ts`
- Test: `backend/src/__tests__/pdf.test.ts`

**Interfaces:**
- Consumes: `parseRecipeText`, `importRouter`.
- Produces: `extractPdfText(data: Buffer): Promise<{ text: string; title?: string }>` and `class PdfOpenError extends Error` in `pdf.ts`.
- Produces (tests only): `makeTextPdf(lines: string[], title?: string): Promise<Buffer>` draws one line of text per row with pdf-lib's `StandardFonts.Helvetica`. `makeShapesOnlyPdf(): Promise<Buffer>` draws only a rectangle, so it has no text, just like a scan.

- [ ] **Step 1: Write the failing tests**

```ts
const LINES = ['Sugar Cookies', 'https://example.com/sugar-cookies', 'Ingredients', '1 cup flour', '1/2 cup sugar',
  'Instructions', '1. Mix the flour and sugar together in a large bowl until combined.', '2. Bake for 10 minutes at 350 degrees.'];
const post = async (app: Express, buf: Buffer, name: string, type = 'application/pdf') =>
  request(app).post('/api/import/pdf').attach('file', buf, { filename: name, contentType: type });

test('extracts text and title', async () => {
  const { text, title } = await extractPdfText(await makeTextPdf(LINES, 'Sugar Cookies PDF'));
  expect(text).toContain('1/2 cup sugar');
  expect(title).toBe('Sugar Cookies PDF');
});
test('imports a PDF, using its metadata title and first URL', async () => {
  const { body } = await post((await makeTestApp()).app, await makeTextPdf(LINES, 'Sugar Cookies PDF'), 'cookies.pdf').expect(200);
  expect(body.draft).toMatchObject({ title: 'Sugar Cookies PDF', source: { type: 'pdf', value: 'https://example.com/sugar-cookies' } });
  expect(body.draft.ingredients).toHaveLength(2);
  expect(body.warnings).toEqual([]);
});
test('uses the file name as the source when there is no URL', async () => {
  const { body } = await post((await makeTestApp()).app, await makeTextPdf(LINES.filter(l => !l.startsWith('http'))), 'cookies.pdf').expect(200);
  expect(body.draft.source).toEqual({ type: 'pdf', value: 'cookies.pdf' });
});
test('rejects an image-only PDF', async () => {
  await post((await makeTestApp()).app, await makeShapesOnlyPdf(), 'scan.pdf')
    .expect(422, { error: 'This PDF has no text to read. It may be a scan or an image. Paste the recipe text instead.' });
});
test('rejects a PDF that cannot be opened', async () => {
  await post((await makeTestApp()).app, Buffer.from('not a pdf at all'), 'broken.pdf')
    .expect(422, { error: "This PDF couldn't be opened." });
});
test('rejects a non-PDF file', async () => {
  await post((await makeTestApp()).app, Buffer.from('hello'), 'notes.txt', 'text/plain')
    .expect(422, { error: 'Choose a PDF file.' });
});
test('rejects a PDF over 10 MB', async () => {
  await post((await makeTestApp()).app, Buffer.alloc(10 * 1024 * 1024 + 1), 'huge.pdf')
    .expect(422, { error: 'PDFs must be 10 MB or smaller.' });
});
test('rejects a request with no file', async () => {
  await request((await makeTestApp()).app).post('/api/import/pdf').expect(422, { error: 'Choose a PDF file.' });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `cd backend && pnpm jest src/__tests__/pdf.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement `extractPdfText` and the `/pdf` route**

- `extractPdfText`: `new PDFParse({ data })`, then `getText({ pageJoiner: '' })` (the default joiner adds `-- 1 of 3 --` lines that would count as words) and `getInfo()` for `info.Title`. Always call `destroy()`. Wrap any parse error in `PdfOpenError`.
- Route: multer `memoryStorage()` with `limits.fileSize` set to 10 MB. Accept a file whose mimetype is `application/pdf` or whose name ends in `.pdf`. Map `LIMIT_FILE_SIZE` and missing or rejected files to the 422 messages above. If there are fewer than 20 whitespace-separated words, return the image-only message. Find the first URL with `/https?:\/\/\S+/` in the raw text, then call `parseRecipeText(text, { source: { type: 'pdf', value: url ?? originalname }, title })`. If the result has neither ingredients nor steps, return 422 "Couldn't find ingredients or steps in this PDF."

- [ ] **Step 4: Run all backend tests and see them pass**

Run: `cd backend && pnpm test`. Expected: PASS.

- [ ] **Step 5: Check against real printouts** (local only; nothing from these files is committed)

Run a short script in the scratchpad that calls `extractPdfText` and `parseRecipeText` on `~/Documents/Recipes/Thumbprint Cookies - Sugar Spun Run.pdf` and `Christmas Cookie Sparkles - Sally's Baking.pdf`.
Expected: both have ingredients and steps, and nothing from the story or comments. Report the results; don't tune the parser to these files without asking.

---

### Task 7: Confirm form component

**Files:**
- Create: `frontend/src/lib/draft.ts`, `frontend/src/components/IngredientListEditor.tsx`, `frontend/src/components/TechniqueListEditor.tsx`, `frontend/src/components/RecipeConfirmForm.tsx`, `frontend/src/components/RecipeConfirmForm.stories.tsx`
- Modify: `frontend/tsconfig.json`

**Interfaces:**
- Consumes: the types from `backend/src/recipe/types.ts`, imported with `import type` through the tsconfig path `"@recipe/types": ["../backend/src/recipe/types.ts"]`.
- Produces: `blankDraft(): RecipeDraft` (empty title, lists, and tags, and `source: { type: 'manual' }`), and `techniqueLabels(techniques: Pick<Technique, 'kind'>[]): string[]`, which counts each kind separately (`['Step 1', 'Step 2', 'Note 1', 'Step 3']`), in `draft.ts`.
- Produces:
  ```ts
  interface RecipeConfirmFormProps {
    initialDraft: RecipeDraft;
    warnings: string[];
    saving: boolean;
    error?: string;
    onSave(draft: RecipeDraft): void;
    onCancel(): void;
  }
  ```

- [ ] **Step 1: Build the form to the spec's confirm-step layout**

- Warnings banner (Chakra `Alert`). Fields: title, description, servings, prep/cook/total minutes, category, cuisine, tags, approximate cost, and source (read-only).
- Tags are edited as one comma-separated string and split, trimmed, and stripped of empties on save. Number fields that are empty become `undefined`.
- Ingredients: each row has `raw` and `group` inputs and remove; add appends an empty row.
- Techniques: each row has its `techniqueLabels` label, a step/note toggle, a text area, move up, move down, and remove; add appends a step.
- Error `Alert` when `error` is set. **Save** is `isLoading` and disabled while `saving`. **Cancel**.
- Phone-first: single column at the base breakpoint and `maxW="container.md"` from `md` up; buttons `size="lg"`.

- [ ] **Step 2: Write the stories:** `Imported` (warnings, a group, steps and notes mixed), `Blank` (`blankDraft()`), `Saving` (`saving: true`), and `WithError` (`error: "Couldn't reach the server."`).

- [ ] **Step 3: Check that it builds**

Run: `pnpm --filter frontend build && pnpm --filter frontend build-storybook`. Expected: both exit 0 with no type errors.
Then run `pnpm storybook` and check each story at 390 px and 1280 px wide. In `Saving`, Save must be disabled. Labels must read Step 1, Step 2, Note 1 and so on, and they must update after a move or a toggle.

---

### Task 8: Import page, API proxy, and the full flow

**Files:**
- Create: `frontend/src/lib/api.ts`, `frontend/src/components/ImportInput.tsx`, `frontend/src/pages/import.tsx`
- Modify: `frontend/next.config.js`, `frontend/src/pages/index.tsx`
- Delete: `frontend/src/components/RecipeUploadHandler.tsx`. This file is untracked and can't be recovered, so confirm with Teresa first.

**Interfaces:**
- Consumes: `RecipeConfirmForm`, `blankDraft` (Task 7), and the backend endpoints (Tasks 3–6).
- Produces in `api.ts`: `class ApiError extends Error`, `importFromUrl(url: string): Promise<ImportResult>`, `importFromText(text: string): Promise<ImportResult>`, `importFromPdf(file: File): Promise<ImportResult>`, and `saveRecipe(draft: RecipeDraft): Promise<Recipe>`. A non-2xx response throws `ApiError(body.error ?? 'Something went wrong. Try again.')`. A network failure throws `ApiError("Couldn't reach the server.")`.
- Produces: `ImportInput` with props `{ onImported(result: ImportResult): void }`.

- [ ] **Step 1: Implement**

- `next.config.js`: `rewrites()` maps `/api/:path*` to `${process.env.BACKEND_URL || 'http://localhost:4000'}/api/:path*`.
- `ImportInput`: Chakra `Tabs` for URL (input), Text (textarea), and PDF (`accept="application/pdf"`), each with a submit button that shows loading while busy. **Start blank** calls `onImported({ draft: blankDraft(), warnings: [] })`. Show `ApiError` messages inline under the active tab.
- `import.tsx` state: `{ step: 'input' } | { step: 'confirm'; result: ImportResult } | { step: 'saved'; recipe: Recipe }`. On save, call `saveRecipe` and ignore further saves while one is running. **Cancel** returns to input. The saved step shows "Saved <title>." and an **Import another** button.
- `index.tsx`: add a link to `/import` under the existing header.

- [ ] **Step 2: Check that it builds**

Run: `pnpm --filter frontend build`. Expected: exit 0.

- [ ] **Step 3: Check the whole flow in a browser**

Run `pnpm dev` and open `http://localhost:3000/import` at 390 px wide.
- **PDF:** import `~/Documents/Recipes/Thumbprint Cookies - Sugar Spun Run.pdf`. The confirm step shows the ingredients and the steps. Edit one ingredient and save. A new file appears in `backend/data/recipes/`, and its edited line has re-parsed fields.
- **Image-only PDF:** import `~/Documents/Recipes/cinnamonrolls.pdf`. The spec's image-only message appears inline.
- **Text:** paste the Task 4 fixture text and check the confirm step.
- **Start blank:** enter a title only and save. It succeeds.
- **Double tap:** double-tap Save quickly. Only one new file appears.
- **URL:** ask Teresa for a recipe URL to try, since this makes a live request.

---

### Task 9: Docker

**Files:**
- Modify: `docker-compose.yml`, `Dockerfile.frontend`

- [ ] **Step 1: Implement**

- `docker-compose.yml`: give the backend `volumes: [recipe-data:/app/backend/data]` and declare a top-level `volumes: { recipe-data: {} }`. Give the frontend `build.args.BACKEND_URL: http://backend:4000` and `environment: BACKEND_URL=http://backend:4000`.
- `Dockerfile.frontend`: add `ARG BACKEND_URL=http://backend:4000` and `ENV BACKEND_URL=$BACKEND_URL` before the build. Add `COPY backend/src/recipe/types.ts ./backend/src/recipe/types.ts` so the type-only import resolves.

- [ ] **Step 2: Check it in Docker**

Run: `docker compose up --build -d`, then save a recipe through the frontend's proxy:
```bash
curl -s -X POST localhost:3000/api/recipes -H 'content-type: application/json' \
  -d '{"title":"Docker test","ingredients":[],"techniques":[],"tags":[],"source":{"type":"manual"}}'
```
Expected: JSON with `recipe.id`.
Run: `docker compose down && docker compose up -d && docker compose exec backend ls data/recipes`. Expected: the saved file is still there.
Run: `docker compose down`. Then ask Teresa to open `http://<this machine's LAN IP>:3000/import` on her phone.
