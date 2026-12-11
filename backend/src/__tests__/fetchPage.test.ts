import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { fetchPage, FetchPageError } from '../import/fetchPage';

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/ok') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<html><body><h1>Hi</h1></body></html>');
    } else if (req.url === '/json') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    } else if (req.url === '/forbidden') {
      res.writeHead(403, { 'content-type': 'text/html' }).end('<html><body>Are you a robot?</body></html>');
    } else if (req.url === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' }).end('x'.repeat(5 * 1024 * 1024 + 1));
    } else {
      res.writeHead(404, { 'content-type': 'text/html' }).end('missing');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('returns the HTML of a page', async () => {
  expect(await fetchPage(`${base}/ok`)).toContain('<h1>');
});

test.each(['/json', '/big', '/missing'])('rejects %s with FetchPageError', async (path) => {
  await expect(fetchPage(`${base}${path}`)).rejects.toBeInstanceOf(FetchPageError);
});

test('marks a 403 as blocked', async () => {
  await expect(fetchPage(`${base}/forbidden`)).rejects.toMatchObject({ blocked: true });
});

test('a 404 is not marked as blocked', async () => {
  await expect(fetchPage(`${base}/missing`)).rejects.toMatchObject({ blocked: false });
});
