import { PDFParse } from 'pdf-parse';

export class PdfOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfOpenError';
  }
}

/** Text and title metadata of a PDF. Throws PdfOpenError when the file can't be read as a PDF. */
export async function extractPdfText(data: Buffer): Promise<{ text: string; title?: string }> {
  const parser = new PDFParse({ data });
  try {
    // The default page joiner inserts "-- 1 of 3 --" lines, which would count as words.
    const { text } = await parser.getText({ pageJoiner: '' });
    const info = await parser.getInfo();
    const rawTitle: unknown = info.info?.Title;
    const title = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : undefined;
    return { text, title };
  } catch (error) {
    throw new PdfOpenError((error as Error).message);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
