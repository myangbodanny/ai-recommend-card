// Local server: static files from public/ + the same /api routes as on Vercel.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './lib/env.js';

loadEnv();
const { nodeHandler } = await import('./lib/handler.js');
const { mode } = await import('./lib/genrank.js');

const ROOT = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
// Same security headers as production (vercel.json), so CSP problems show up locally too.
const vercel = JSON.parse(await readFile(new URL('./vercel.json', import.meta.url), 'utf8'));
const HEADERS = (vercel.headers || []).filter((h) => h.source === '/(.*)').flatMap((h) => h.headers);
const routes = Object.fromEntries(['search', 'report', 'answers', 'featured', 'status', 'vs', 'weekly'].map((r) => [`/api/${r}`, nodeHandler(r)]));

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (routes[pathname]) return routes[pathname](req, res);
  // Same rewrites as vercel.json: app screens are served by index.html.
  const spa = pathname === '/' || /^\/(b|vs|weekly|search)(\/|$)/.test(pathname);
  const rel = normalize(decodeURIComponent(spa ? '/index.html' : pathname)).replace(/^([/\\])+/, '');
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    for (const h of HEADERS) res.setHeader(h.key, h.value);
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`AI 추천 성적표 → http://localhost:${port}  (data: ${mode()})`));
