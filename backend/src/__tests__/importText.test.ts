import request from 'supertest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { makeTestApp } from './helpers';

const text = readFileSync(join(__dirname, 'fixtures/blog-printout.txt'), 'utf8');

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
  await request((await makeTestApp()).app)
    .post('/api/import/text')
    .send({ text: '  \n ' })
    .expect(422, { error: 'Paste some recipe text first.' });
});

test('rejects text with no ingredients or steps with 422', async () => {
  await request((await makeTestApp()).app)
    .post('/api/import/text')
    .send({ text: 'Just a story about my childhood.' })
    .expect(422, { error: "Couldn't find ingredients or steps in this text." });
});
