import * as cheerio from 'cheerio';

const REMOVED = 'script, style, noscript, template, svg';
const BLOCKS = [
  'p, div, li, ul, ol, dl, dt, dd, h1, h2, h3, h4, h5, h6, tr, td, th',
  'section, article, header, footer, aside, figure, figcaption, blockquote',
].join(', ');

/** Visible text of a page's <body>, one block element per line. */
export function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  const body = $('body');
  body.find(REMOVED).remove();

  // Collapse source formatting first, so only block boundaries become line breaks.
  body
    .find('*')
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type === 'text') node.data = node.data.replace(/\s+/g, ' ');
    });
  body.find('br').replaceWith('\n');
  // Break before and after blocks, so inline text next to a heading stays on its own line.
  body.find(BLOCKS).before('\n').append('\n');

  return body
    .text()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/** Plain text of an HTML snippet, with tags stripped and entities decoded. */
export function htmlSnippetToText(snippet: string): string {
  return cheerio.load(snippet, null, false).text().replace(/\s+/g, ' ').trim();
}
