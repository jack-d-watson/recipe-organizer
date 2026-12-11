import type { ImportResult, Recipe, RecipeDraft } from '@recipe/types';

export class ApiError extends Error {}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("Couldn't reach the server.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body?.error ?? 'Something went wrong. Try again.');
  return body as T;
}

const postJson = (data: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
});

export function importFromUrl(url: string): Promise<ImportResult> {
  return call('/api/import/url', postJson({ url }));
}

export function importFromText(text: string): Promise<ImportResult> {
  return call('/api/import/text', postJson({ text }));
}

export function importFromPdf(file: File): Promise<ImportResult> {
  const form = new FormData();
  form.append('file', file);
  return call('/api/import/pdf', { method: 'POST', body: form });
}

export async function saveRecipe(draft: RecipeDraft): Promise<Recipe> {
  const { recipe } = await call<{ recipe: Recipe }>('/api/recipes', postJson(draft));
  return recipe;
}
