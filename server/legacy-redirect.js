import { createServer } from 'node:http';

export function createLegacyServer(origin) {
  return createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true }));
    }
    const destination = new URL(origin);
    destination.pathname = url.pathname;
    destination.search = url.search;
    res.writeHead(302, { Location: destination.href, 'Cache-Control': 'no-store' });
    res.end();
  });
}
