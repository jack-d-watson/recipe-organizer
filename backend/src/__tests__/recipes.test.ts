import request from 'supertest';
import { readFile, readdir } from 'fs/promises';
import { join } from 'path';
import type { Ingredient, Technique } from '../recipe/types';
import { makeDraft, makeTestApp } from './helpers';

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
  expect(body.recipe.ingredients[0]).toMatchObject({
    raw: '1-1/4 cups sugar', quantity: 1.25, unit: 'cup', item: 'sugar', group: 'Filling',
  });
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
