import * as cheerio from 'cheerio';
import { htmlToText } from '../parse/html';
import { findJsonLdRecipe, mapJsonLdRecipe } from '../parse/jsonld';
import { parseRecipeText } from '../parse/text';
import type { ImportResult, RecipeDraft } from '../recipe/types';

/** Imports a page: schema.org Recipe data when present (plus notes from the page text), else the text rules. */
export function importFromHtml(html: string, url: string): ImportResult {
  const source: RecipeDraft['source'] = { type: 'url', value: url };
  const pageText = htmlToText(html);
  const recipe = findJsonLdRecipe(html);
  if (!recipe) return parseRecipeText(pageText, { source });

  const pageTitle = cheerio.load(html)('title').first().text().trim();
  const result = mapJsonLdRecipe(recipe, source, pageTitle);
  // Recipe data has no notes, so take them from the page's own Notes section.
  const notes = parseRecipeText(pageText, { source }).draft.techniques.filter((t) => t.kind === 'note');
  return { ...result, draft: { ...result.draft, techniques: [...result.draft.techniques, ...notes] } };
}
