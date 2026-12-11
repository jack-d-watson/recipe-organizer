import request from 'supertest';
import type { Express } from 'express';
import { extractPdfText } from '../parse/pdf';
import { makeTestApp } from './helpers';
import { makeShapesOnlyPdf, makeTextPdf } from './pdfFixtures';

const LINES = [
  'Sugar Cookies',
  'https://example.com/sugar-cookies',
  'Ingredients',
  '1 cup flour',
  '1/2 cup sugar',
  'Instructions',
  '1. Mix the flour and sugar together in a large bowl until combined.',
  '2. Bake for 10 minutes at 350 degrees.',
];

const post = (app: Express, buf: Buffer, name: string, type = 'application/pdf') =>
  request(app).post('/api/import/pdf').attach('file', buf, { filename: name, contentType: type });

test('extracts text and title', async () => {
  const { text, title } = await extractPdfText(await makeTextPdf(LINES, 'Sugar Cookies PDF'));
  expect(text).toContain('1/2 cup sugar');
  expect(title).toBe('Sugar Cookies PDF');
});

test('imports a PDF, using its metadata title and first URL', async () => {
  const { body } = await post((await makeTestApp()).app, await makeTextPdf(LINES, 'Sugar Cookies PDF'), 'cookies.pdf').expect(200);
  expect(body.draft).toMatchObject({
    title: 'Sugar Cookies PDF',
    source: { type: 'pdf', value: 'https://example.com/sugar-cookies' },
  });
  expect(body.draft.ingredients).toHaveLength(2);
  expect(body.warnings).toEqual([]);
});

test('uses the file name as the source when there is no URL', async () => {
  const pdf = await makeTextPdf(LINES.filter((l) => !l.startsWith('http')));
  const { body } = await post((await makeTestApp()).app, pdf, 'cookies.pdf').expect(200);
  expect(body.draft.source).toEqual({ type: 'pdf', value: 'cookies.pdf' });
});

test('rejects an image-only PDF', async () => {
  await post((await makeTestApp()).app, await makeShapesOnlyPdf(), 'scan.pdf').expect(422, {
    error: 'This PDF has no text to read. It may be a scan or an image. Paste the recipe text instead.',
  });
});

test('rejects a PDF that cannot be opened', async () => {
  await post((await makeTestApp()).app, Buffer.from('not a pdf at all'), 'broken.pdf').expect(422, {
    error: "This PDF couldn't be opened.",
  });
});

test('rejects a non-PDF file', async () => {
  await post((await makeTestApp()).app, Buffer.from('hello'), 'notes.txt', 'text/plain').expect(422, {
    error: 'Choose a PDF file.',
  });
});

test('rejects a PDF over 10 MB', async () => {
  await post((await makeTestApp()).app, Buffer.alloc(10 * 1024 * 1024 + 1), 'huge.pdf').expect(422, {
    error: 'PDFs must be 10 MB or smaller.',
  });
});

test('rejects a request with no file', async () => {
  await request((await makeTestApp()).app).post('/api/import/pdf').expect(422, { error: 'Choose a PDF file.' });
});
