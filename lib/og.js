// Link previews for /b/<id> and /vs/<a>/<b>: messengers (KakaoTalk, Slack, …) read the HTML <head> without
// running JS, so the server writes the brand's title/description into index.html, and the report itself into <main>
// (lib/ssr.js) for crawlers that don't run JS. Cache only: a page never costs a GenRank.com call. Nothing cached →
// the default preview, served noindex.
import * as g from './genrank.js';
import { reportMeta, vsMeta } from '../public/insights.js';
import { OG_IMAGES } from './og-images.js';
import { reportBody, vsBody, injectBody } from './ssr.js';

const SITE = 'https://ai-recommend-card.vercel.app';
const ID = /^[A-Za-z0-9._~-]{1,80}$/;
export const PREVIEW_UA = 'AIRecommendCard-og-preview (crawler; cache only)';

/** /b/<id> or /vs/<a>/<b> → what to preview; anything else → null. */
export function routeOf(pathname) {
  const p = String(pathname).split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return ''; } });
  if (p[0] === 'b' && p.length === 2 && ID.test(p[1])) return { kind: 'b', id: p[1], path: `/b/${encodeURIComponent(p[1])}` };
  if (p[0] === 'vs' && p.length === 3 && ID.test(p[1]) && ID.test(p[2]) && p[1] !== p[2]) return { kind: 'vs', a: p[1], b: p[2], path: `/vs/${encodeURIComponent(p[1])}/${encodeURIComponent(p[2])}` };
  return null;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Replace title, description, canonical and Open Graph/Twitter tags in index.html. */
export function injectMeta(html, { title, desc, path, image }) {
  const url = `${SITE}${path}`, t = esc(clip(title, 90)), d = esc(clip(desc, 200));
  const set = (re, val) => { html = html.replace(re, (m, a, b) => `${a}${val}${b}`); };
  set(/(<title>)[^<]*(<\/title>)/, t);
  set(/(<meta name="description" content=")[^"]*(")/, d);
  set(/(<link rel="canonical" href=")[^"]*(")/, url);
  set(/(<meta property="og:url" content=")[^"]*(")/, url);
  set(/(<meta property="og:type" content=")[^"]*(")/, 'article');
  set(/(<meta property="og:title" content=")[^"]*(")/, t);
  set(/(<meta property="og:description" content=")[^"]*(")/, d);
  if (image) set(/(<meta property="og:image" content=")[^"]*(")/, `${SITE}/${image}`);
  return html.replace('<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:card" content="summary_large_image">\n  <meta name="twitter:title" content="${t}">\n  <meta name="twitter:description" content="${d}">`);
}

/** Cached report/vs data: this instance's cache, then (on Vercel) our own API as a crawler, which is cache-only too. */
async function cached(route, args, { selfBase, fetchImpl = globalThis.fetch } = {}) {
  try { return await g[route](args, { cacheOnly: true, visitor: 'og-preview' }); } catch { /* not in this instance */ }
  if (!selfBase) return null;
  try {
    const res = await fetchImpl(`${selfBase}/api/${route}?${new URLSearchParams(args)}`, { headers: { 'user-agent': PREVIEW_UA }, signal: AbortSignal.timeout(1500) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

/** Mark a page noindex (used while a brand page has nothing cached: crawlers would only see a "being refreshed" screen). */
export const noindex = (html) => html.replace(/(<meta name="robots" content=")[^"]*(")/, '$1noindex$2');

/** → { html, branded, pending } — pending: a brand page with nothing cached yet (served noindex). */
export async function renderPage(pathname, html, opts = {}) {
  const r = routeOf(pathname);
  if (!r) return { html, branded: false };
  const data = r.kind === 'b' ? await cached('report', { id: r.id }, opts) : await cached('vs', { a: r.a, b: r.b }, opts);
  if (!data) return { html: noindex(html), branded: false, pending: true };
  if (data.mode === 'sample') return { html, branded: false };
  let meta = null;
  try { meta = r.kind === 'b' ? reportMeta(data, r.id) : vsMeta(data); } catch { /* malformed */ }
  if (!meta) return { html, branded: false };
  const key = r.kind === 'b' ? `b/${r.id}` : `vs/${r.a}/${r.b}`;
  let body = '';
  try { body = r.kind === 'b' ? reportBody(data, r.id) : vsBody(data); } catch { /* head only */ }
  return { html: injectBody(injectMeta(html, { title: `${meta.title} · AI 추천 성적표`, desc: meta.desc, path: r.path, image: OG_IMAGES[key] }), body), branded: true };
}

/** Node (req, res) handler: Vercel rewrites /b/:id → /api/page?path=/b/:id; server.js passes the path itself. */
export function pageHandler(readIndex, opts = {}) {
  return async (req, res, pathname) => {
    const url = new URL(req.url, 'http://localhost');
    const path = pathname || url.searchParams.get('path') || url.pathname;
    let out = { html: readIndex(), branded: false };
    try { out = await renderPage(path, out.html, opts); } catch { /* default preview */ }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // Branded pages can be kept longer; default ones are re-checked soon so a later cache fill shows up.
    if (out.pending) res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', out.branded ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' : 'public, max-age=0, s-maxage=300');
    res.end(out.html);
  };
}
