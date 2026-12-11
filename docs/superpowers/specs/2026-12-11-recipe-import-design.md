# Recipe import: design

Date: 2026-12-11

## Intent

Get recipes into the organizer from a web page, pasted text, or a PDF, without the blog filler around them. Import is the first feature in `docs/needed-features.md`. The list and display features build on the recipes it saves.

## Goals

- Import from a URL, pasted text, or a PDF that contains real text.
- Start a recipe by hand from a blank form.
- Review and edit every parsed field on a confirm step before anything is saved.
- Save each recipe as a typed JSON file on the backend, in a shape that moves cleanly into Postgres later.
- Define the change log shape that recipe editing will write to.

## Non-goals

- Image-only (scanned) PDFs and OCR. These are rejected with a clear message.
- Postgres. Recipes move into Postgres once the shape settles.
- Listing, displaying, or editing saved recipes; writing change log entries; scaling; nutrition; users; photos. These are later features.
- Placing ingredients next to the steps that use them. This is a later feature; ingredient groups are kept so it has something to build on.
- Logins and internet access. The app runs only on a home network.

## Anti-goals

- No AI anywhere: no Claude, no model APIs, no agentic parsing. Parsing is fixed, rule-based code.
- Nothing is saved without passing through the confirm step.

## Constraints

- The app runs on a home network and is never exposed to the internet. It is used mostly from a phone in the kitchen, sometimes from a computer or iPad, so every screen must work at phone, tablet, and desktop widths.
- Volume is tiny: about 30 recipes imported once, read about weekly. Simplicity wins over performance.
- Existing stack: pnpm monorepo; Next.js 14 (Pages Router) with Chakra UI v2; Express 4 with TypeScript compiled to CommonJS; Jest with ts-jest and Supertest.
- `backend/src/index.ts` exports the app but never calls `listen`. It must listen when run directly (`node dist/index.js`, `ts-node-dev src/index.ts`) and stay importable by tests without listening.
- New backend libraries must work under the CommonJS build and ts-jest.
- Browser "Save as PDF" printouts of recipe blogs contain page headers and footers (page title, URL, date, page counter) that repeat in the middle of sections, image captions, comment threads, and the word "ingredients" in story text.

## Approaches

**Where parsing runs**

1. **Backend parses everything (chosen).** The frontend sends a URL, text, or PDF to the backend, which fetches, extracts, parses, and returns a draft. One parser, tested with the Jest setup the backend already has. URL fetching has to run on the backend anyway, since browsers block most cross-site requests.
2. **Browser parses, backend only fetches and saves.** Keeps PDFs off the server, but splits parsing across two places, and the frontend has no test runner.
3. **Shared parser package.** A third workspace package used by both sides. Extra setup with no second user of the parser yet.

**Storage**

1. **Typed JSON files on disk (chosen).** No database, migrations, or test container, and the shape can change freely. Moving to Postgres later is one import script.
2. **Postgres with each recipe in a JSON column.** Sets up Docker and migrations now for little gain while the shape is still changing.
3. **Postgres with proper tables.** Locks in a schema before the shape settles.

**Change history**

1. **Change log (chosen).** One entry per change: what changed, before and after, why, and when. Enough to show struck-out originals on the recipe page.
2. **Full snapshots per version.** Stores whole copies of the recipe; more than is needed.
3. **Separate substitutions on top of the recipe.** The saved recipe would no longer be what gets cooked, so every later feature (scaling, shopping lists, nutrition, export) would have to merge substitutions in.

## Design

### Flow

1. The `/import` page offers URL, Text, and PDF inputs, plus **Start blank**.
2. The frontend sends the input to the backend, which returns a draft and a list of warnings.
3. The confirm step shows the draft as an editable form, with warnings at the top.
4. **Save** posts the draft. The backend validates it, assigns ids and timestamps, writes the file, and returns the saved recipe.
5. **Cancel** discards the draft and returns to the input step.

### Types

```ts
interface Recipe {
  id: string;               // UUID
  title: string;
  description?: string;
  servings?: string;        // free text, e.g. "2 dozen cookies"
  prepMinutes?: number;
  cookMinutes?: number;
  totalMinutes?: number;
  ingredients: Ingredient[];  // in display order
  techniques: Technique[];    // in display order
  category?: string;        // free text, e.g. "Dessert"
  cuisine?: string;         // free text, e.g. "American"
  tags: string[];           // lowercase, no duplicates
  approximateCost?: number; // USD, entered by hand
  source: { type: 'url' | 'text' | 'pdf' | 'manual'; value?: string }; // URL or file name
  createdAt: string;        // ISO 8601
  updatedAt: string;        // ISO 8601
}

interface Ingredient {
  id: string;        // UUID, stable across edits
  raw: string;       // the line as written; always kept
  quantity?: number; // best-effort parse of raw
  unit?: string;     // canonical singular name, e.g. "cup", "tablespoon"
  item?: string;
  group?: string;    // e.g. "Frosting"
}

interface Technique {
  id: string;        // UUID, stable across edits
  kind: 'step' | 'note';
  text: string;
}

interface ChangeLogEntry {
  id: string;        // UUID
  editId: string;    // UUID shared by every entry from one save
  recipeId: string;
  changedAt: string; // ISO 8601
  reason: string;    // e.g. "High elevation"
  target: 'ingredient' | 'technique' | 'field';
  targetId: string;  // ingredient or technique id, or a Recipe field name such as "cookMinutes"
  before?: string;   // absent when a line was added
  after?: string;    // absent when a line was removed
}
```

- A draft is a `Recipe` without `id`, `createdAt`, and `updatedAt`, whose ingredients and techniques have no ids.
- Steps and notes share one ordered list. Each kind is numbered separately from its order (Step 3, Note 2), so a step's "see note 2" still points at the right note. Numbers are not stored.
- Category and cuisine are free text; fixed lists can come with search.
- Types and runtime validation come from one schema definition, so the save endpoint rejects data that doesn't match the types.
- The frontend uses the same types. How they are shared is the builder's call, without adding a workspace package.

### Storage

- Each recipe is a pretty-printed file at `<DATA_DIR>/recipes/<id>.json`.
- The change log is `<DATA_DIR>/change-log.jsonl`, one `ChangeLogEntry` per line, append-only.
- Import writes no entries. Every saved edit does, whether it changes one line or the whole page: the save compares the new recipe with the stored one and writes one entry per added, removed, or changed ingredient, technique, or field. Entries from one save share its `editId`, `changedAt`, and the one reason entered when saving. Reordering alone is not logged. The edit feature builds this; this work only defines the shape.
- `DATA_DIR` defaults to `backend/data`, is created if missing, and is gitignored.
- Recipe writes go to a temporary file and are then renamed, so a crash can't leave a half-written recipe.
- `docker-compose.yml` mounts a volume at the data folder so saved recipes survive rebuilds.

### API

| Endpoint | Body | Success | Failure |
|---|---|---|---|
| `POST /api/import/url` | `{ url }` | `200 { draft, warnings }` | `422 { error }` |
| `POST /api/import/text` | `{ text }` | `200 { draft, warnings }` | `422 { error }` |
| `POST /api/import/pdf` | multipart, field `file`, PDF only, 10 MB max | `200 { draft, warnings }` | `422 { error }` |
| `POST /api/recipes` | draft | `201 { recipe }` | `400 { error }` |

- Import returns 422 when neither ingredients nor steps are found, and for the URL and PDF errors below.
- Save requires a non-empty title. Everything else may be empty, so partial manual entries are fine.
- Save re-parses each ingredient's `raw` line into `quantity`, `unit`, and `item`, so edits on the confirm step stay consistent.

### Parsing rules

**URL**

- Accept only `http` and `https` URLs. Fetch the page on the backend with a timeout and a 5 MB response cap.
- Look through every `<script type="application/ld+json">` block for a node whose `@type` is or includes `Recipe`, including inside `@graph` and top-level arrays.
- Map `name` to title, `description`, `recipeYield` to servings, `prepTime`/`cookTime`/`totalTime` (ISO 8601 durations such as `PT1H5M`) to minutes, `recipeIngredient` to ingredients, `recipeInstructions` to step techniques (plain strings, `HowToStep`, and `HowToSection` with nested steps), `recipeCategory` to category, `recipeCuisine` to cuisine, and `keywords` to tags. Strip HTML tags and decode entities in all strings.
- Recipe data has no notes, so also run the text rules on the page's visible text and take only its Notes section. Ingredient groups are not set for URL imports that have Recipe data; they can be added on the confirm step.
- If the page has no Recipe data, run the text rules on the page's visible text for everything.
- Fetch failure: 422, "Couldn't load this page. Save it as a PDF or paste the recipe text instead."

**Text** (also used for PDF text and the URL fallback)

- Clean first: drop lines that are only a URL, a date, or a page counter (`3/20`), and drop lines that appear three or more times (print headers and footers).
- A heading is a line that is only a known heading word or phrase, ignoring case and a trailing colon. "Grab These Ingredients" is not a heading.
  - Ingredients: `Ingredients`
  - Steps: `Instructions`, `Directions`, `Method`, `Steps`, `Preparation`
  - Notes: `Notes`, `Recipe Notes`, `Tips`
  - Stop (ends the current section): `Nutrition`, `Nutrition Facts`, `Comments`, `Leave a Comment`, `Reviews`
- If there are several ingredient sections, use the one where the most lines start with a quantity. Ties go to the later one, since recipe cards usually follow the story.
- In an ingredient section, a short line without a quantity that ends in a colon or starts with "For the" sets the `group` for the lines after it. A line that starts with `(` or a lowercase letter continues the line before it.
- In a steps or notes section, a line starting with a number (`1.`, `1)`, `Step 1`) starts a new item. Other lines continue the current item.
- Steps become `step` techniques and notes become `note` techniques placed after the steps. They can be moved on the confirm step.
- Servings come from `Servings`, `Yield`, or `Makes`, with the value on the same line or the next. Times come from `Prep Time`, `Cook Time`, and `Total Time` in forms like "1 hour 5 minutes".
- Title: the first non-empty line of pasted text. For PDFs, the PDF's title metadata if present, otherwise the first non-empty line.
- Everything outside the recognized sections and fields is dropped.
- Warnings: no ingredients found, no steps found, title guessed.

**Ingredient lines**

- Quantity: integers, decimals, fractions (`1/2`), mixed numbers written with a space or a hyphen (`2 1/4`, `1-1/4`), and Unicode fractions (`½`, `2½`).
- A whole number joined to a fraction by a hyphen is a mixed number, not a range: `1-1/4` is 1.25.
- Ranges (`1-2`, `1–2`, `1 to 2`, `1/2-3/4`) are stored as the lower number.
- Unit: a fixed list with abbreviations and plurals (cup, tablespoon, teaspoon, ounce, pound, gram, kilogram, milliliter, liter, pinch, dash, clove, can, stick, package, and similar), stored by canonical singular name.
- Item: the rest of the line.
- If parsing fails, keep `raw` and leave the other fields empty.

**PDF**

- Extract text with a pdf.js-based library that works under CommonJS.
- Fewer than 20 words of text: 422, "This PDF has no text to read. It may be a scan or an image. Paste the recipe text instead."
- PDF that can't be opened: 422, "This PDF couldn't be opened."
- Source value: the first URL in the text, since printouts include it; otherwise the file name.
- Uploaded files are processed in memory and not kept.

### Frontend

- The home page gets a link to `/import`.
- `/import` has two steps on one route. The draft lives in React state.
- **Input step:** Chakra tabs for URL, Text, and PDF, plus a **Start blank** button. Errors from the backend show inline.
- **Confirm step:**
  - Warnings banner at the top.
  - Fields: title, description, servings, the three times, category, cuisine, tags (comma-separated), approximate cost, and source (read-only).
  - Ingredients: editable lines with an editable group, with add and remove.
  - Techniques: one list of text areas, each with a step/note toggle and its number, with add, remove, and move up and down.
  - **Save** and **Cancel**.
- After saving: a confirmation with the recipe title and a button to import another.
- Both steps are laid out for phone width first and widen on tablet and desktop. Inputs and buttons are large enough to use by touch.
- The browser talks only to the frontend. Next.js rewrites pass `/api/*` to the backend at `BACKEND_URL` (default `http://localhost:4000`; `http://backend:4000` in Docker), so a phone on the home network needs no backend address. With no cross-origin calls left, the backend's open `cors()` middleware is removed.
- The PDF input replaces the untracked stub `frontend/src/components/RecipeUploadHandler.tsx`, which parses uploaded JSON.

### Testing

- Backend unit tests cover ingredient lines, durations, JSON-LD mapping, the text rules, and validation. Supertest covers every endpoint. URL fetching is mocked; tests make no network calls. Storage tests write to a temporary folder.
- Fixtures are hand-written samples that mimic real pages and print-to-PDF output (repeated headers, URL lines, captions, story text, comment threads). They are not copies of real recipe pages.
- PDF fixtures: one small PDF with text and one image-only PDF.
- Frontend: Storybook stories for the confirm form. No frontend test runner in this work.

## Left to the builder

- Libraries for HTML parsing, PDF text, multipart upload, and schema validation, within the constraints above.
- How the frontend shares the backend's types.
- Exact patterns, the full unit list, and line-joining details, driven by fixtures.
- Component breakdown and styling within Chakra UI.
- Fetch timeout and the wording of messages not given above.
