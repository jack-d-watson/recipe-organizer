import { Router } from 'express';
import multer from 'multer';
import type { AppDeps } from '../app';
import { extractPdfText, PdfOpenError } from '../parse/pdf';
import { hasRecipeContent, parseRecipeText } from '../parse/text';
import { FetchPageError } from './fetchPage';
import { importFromHtml } from './fromHtml';

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MIN_PDF_WORDS = 20;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
  fileFilter: (_req, file, accept) =>
    accept(null, file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname)),
});

export function importRouter(deps: AppDeps): Router {
  const router = Router();

  router.post('/text', (req, res) => {
    const text: unknown = req.body?.text;
    if (typeof text !== 'string' || !text.trim()) {
      res.status(422).json({ error: 'Paste some recipe text first.' });
      return;
    }
    const result = parseRecipeText(text, { source: { type: 'text' } });
    if (!hasRecipeContent(result)) {
      res.status(422).json({ error: "Couldn't find ingredients or steps in this text." });
      return;
    }
    res.json(result);
  });

  router.post('/url', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      res.status(422).json({ error: 'Enter a web address that starts with http:// or https://.' });
      return;
    }

    let html: string;
    try {
      html = await deps.fetchPage(parsed.href);
    } catch (error) {
      const blocked = error instanceof FetchPageError && error.blocked;
      res.status(422).json({
        error: blocked
          ? 'This site blocked the import. Save the page as a PDF or paste the recipe text instead.'
          : "Couldn't load this page. Save it as a PDF or paste the recipe text instead.",
      });
      return;
    }

    const result = importFromHtml(html, url);
    if (!hasRecipeContent(result)) {
      res.status(422).json({
        error: "Couldn't find a recipe on this page. Save it as a PDF or paste the recipe text instead.",
      });
      return;
    }
    res.json(result);
  });

  router.post('/pdf', (req, res, next) => {
    upload.single('file')(req, res, async (uploadError: unknown) => {
      if (uploadError instanceof multer.MulterError && uploadError.code === 'LIMIT_FILE_SIZE') {
        res.status(422).json({ error: 'PDFs must be 10 MB or smaller.' });
        return;
      }
      if (uploadError || !req.file) {
        res.status(422).json({ error: 'Choose a PDF file.' });
        return;
      }

      let extracted: { text: string; title?: string };
      try {
        extracted = await extractPdfText(req.file.buffer);
      } catch (error) {
        if (error instanceof PdfOpenError) {
          res.status(422).json({ error: "This PDF couldn't be opened." });
        } else {
          next(error);
        }
        return;
      }

      if (extracted.text.split(/\s+/).filter(Boolean).length < MIN_PDF_WORDS) {
        res.status(422).json({
          error: 'This PDF has no text to read. It may be a scan or an image. Paste the recipe text instead.',
        });
        return;
      }

      // Browser printouts include the page's address; prefer it over the file name.
      const url = /https?:\/\/\S+/.exec(extracted.text)?.[0].replace(/[).,;]+$/, '');
      const result = parseRecipeText(extracted.text, {
        source: { type: 'pdf', value: url ?? req.file.originalname },
        title: extracted.title,
      });
      if (!hasRecipeContent(result)) {
        res.status(422).json({ error: "Couldn't find ingredients or steps in this PDF." });
        return;
      }
      res.json(result);
    });
  });

  return router;
}
