export type FetchPage = (url: string) => Promise<string>;

export class FetchPageError extends Error {
  /** True when the site refused the request (for example bot protection), not when the page is missing or broken. */
  readonly blocked: boolean;

  constructor(message: string, options: { blocked?: boolean } = {}) {
    super(message);
    this.name = 'FetchPageError';
    this.blocked = options.blocked ?? false;
  }
}

const BLOCKED_STATUSES = new Set([401, 403, 429]);

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** Fetches an HTML page; any failure (network, status, type, size) is a FetchPageError. */
export const fetchPage: FetchPage = async (url) => {
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; RecipeOrganizer/1.0)', accept: 'text/html' },
    });
  } catch (error) {
    throw new FetchPageError(`Request failed: ${(error as Error).message}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.includes('html') || !response.body) {
    await response.body?.cancel();
    throw new FetchPageError(`Unusable response: ${response.status} ${contentType}`, {
      blocked: BLOCKED_STATUSES.has(response.status),
    });
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new FetchPageError('Page is larger than 5 MB.');
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof FetchPageError) throw error;
    throw new FetchPageError(`Reading the page failed: ${(error as Error).message}`);
  }
  return Buffer.concat(chunks).toString('utf8');
};
