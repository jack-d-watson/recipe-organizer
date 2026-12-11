import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

/** A one-page PDF with one line of real text per entry in `lines`. */
export async function makeTextPdf(lines: string[], title?: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  lines.forEach((line, i) => page.drawText(line, { x: 40, y: 740 - i * 20, size: 11, font }));
  return Buffer.from(await doc.save());
}

/** A PDF with only a drawn rectangle and no text, like a scan. */
export async function makeShapesOnlyPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawRectangle({ x: 50, y: 50, width: 300, height: 400, color: rgb(0.8, 0.7, 0.6) });
  return Buffer.from(await doc.save());
}
