// Link previews for /b and /vs: brand meta only from cache, never a GenRank.com call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.GENRANK_MODE = 'live';
process.env.GENRANK_API_KEY = 'test-key-not-real';
process.env.GENRANK_CACHE_DIR = mkdtempSync(join(tmpdir(), 'grk-og-'));
const g = await import('../lib/genrank.js');
const { Limiter, Budget } = await import('../lib/limits.js');
const { routeOf, injectMeta, renderPage, pageHandler, noindex, PREVIEW_UA } = await import('../lib/og.js');
const { isCrawler } = await import('../lib/handler.js');
const INDEX = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const SURF = [{ model_id: 'openai/gpt', name: 'ChatGPT', weight: 0.5 }, { model_id: 'naver/briefing', name: '네이버 AI 브리핑', weight: 0.5 }];
const api = (url) => {
  const u = String(url);
  if (u.includes('/overview')) return json({ entity: { id: 'brand-1', name: '아주긴이름<브랜드>"커피"', slug: 'x' }, categories: [{ key: 'coffee', name_ko: '커피', rank: 3, total: 518 }] });
  if (u.includes('/matrix')) return json({ surfaces: SURF, rows: [
    { id: 'brand-1', name: 'B', rank: 3, pinned: true, cells: [{ model_id: 'openai/gpt', trials: 10, mentions: 5 }, { model_id: 'naver/briefing', trials: 10, mentions: 0 }] },
    { id: 'lead', name: 'L', rank: 1, cells: [{ model_id: 'openai/gpt', trials: 10, mentions: 8 }, { model_id: 'naver/briefing', trials: 10, mentions: 9 }] }] });
  return json({});
};

test('routeOf accepts only brand and match-up paths', () => {
  assert.deepEqual(routeOf('/b/abc-1'), { kind: 'b', id: 'abc-1', path: '/b/abc-1' });
  assert.equal(routeOf('/vs/a/b').kind, 'vs');
  for (const p of ['/', '/b', '/b/', '/vs/a', '/vs/a/a', '/weekly', '/b/a/b', '/b/%3Cscript%3E', `/b/${'x'.repeat(81)}`]) assert.equal(routeOf(p), null, p);
});

test('injectMeta writes escaped title, description, canonical and Open Graph tags', () => {
  const out = injectMeta(INDEX, { title: 'A<b> "q"', desc: '설명. 출처: GenRank.com', path: '/b/x', image: 'og/b-x.png' });
  assert.match(out, /<title>A&lt;b&gt; &quot;q&quot;<\/title>/);
  assert.match(out, /<meta property="og:title" content="A&lt;b&gt; &quot;q&quot;">/);
  assert.match(out, /<meta name="description" content="설명. 출처: GenRank.com">/);
  assert.match(out, /<link rel="canonical" href="https:\/\/ai-recommend-card.vercel.app\/b\/x">/);
  assert.match(out, /og:image" content="https:\/\/ai-recommend-card.vercel.app\/og\/b-x.png"/);
  assert.match(out, /twitter:title/);
  assert.match(out, /출처: <a href="https:\/\/www.genrank.com"/); // footer source line untouched
  assert.match(injectMeta(INDEX, { title: 't', desc: 'd', path: '/b/x' }), /og:image" content="https:\/\/ai-recommend-card.vercel.app\/og.png"/);
});

test('a cache miss keeps the default preview and calls nobody', async () => {
  g._reset({ limiter: new Limiter({ maxWaitMs: 500 }), budget: new Budget({ file: null }) });
  let upstream = 0, self = 0;
  globalThis.fetch = async () => { upstream++; return json({}); };
  const selfFetch = async (url, init) => { self++; assert.equal(init.headers['user-agent'], PREVIEW_UA); return new Response('{}', { status: 503 }); };
  const r = await renderPage('/b/brand-1', INDEX, { selfBase: 'https://example.test', fetchImpl: selfFetch });
  assert.equal(r.branded, false);
  assert.equal(r.pending, true);
  assert.equal(r.html, noindex(INDEX));  // default preview, but kept out of search results until data is cached
  assert.match(r.html, /<meta name="robots" content="noindex">/);
  assert.match(r.html, /<title>AI 추천 성적표/);
  assert.equal(upstream, 0);
  assert.equal(self, 1);                // asked our own API, which is cache-only for this UA
  assert.ok(isCrawler(PREVIEW_UA));
});

test('a cached brand gets its own title and verdict, still without a new call', async () => {
  g._reset({ limiter: new Limiter({ maxWaitMs: 500 }), budget: new Budget({ file: null }) });
  let upstream = 0;
  globalThis.fetch = async (url) => { upstream++; return api(url); };
  await g.report({ id: 'brand-1' }, { visitor: 'person' });   // a person's visit fills the cache
  const filled = upstream;
  const r = await renderPage('/b/brand-1', INDEX);
  assert.equal(upstream, filled);
  assert.equal(r.branded, true);
  assert.match(r.html, /<title>아주긴이름&lt;브랜드&gt;&quot;커피&quot; AI 추천 성적 · AI 추천 성적표<\/title>/);
  assert.match(r.html, /og:description" content="[^"]*커피 3위: [^"]*네이버 AI 브리핑[^"]*출처: GenRank.com"/);
  assert.match(r.html, /og:url" content="https:\/\/ai-recommend-card.vercel.app\/b\/brand-1"/);
  assert.match(r.html, /<meta name="robots" content="index, follow">/);
  // the report itself is in the HTML for crawlers that don't run JS, built from the same cache (no extra call)
  assert.match(r.html, /<main id="main" tabindex="-1">\s*<article class="ssr"/);
  assert.match(r.html, /<h1 id="verdict">[^<]*네이버 AI 브리핑[^<]*<\/h1>/);
  assert.match(r.html, /<th scope="row">ChatGPT<\/th><td class="num">5 \/ 10<\/td>/);
});

test('the page handler sends X-Robots-Tag noindex only while a brand page has nothing cached', async () => {
  g._reset({ limiter: new Limiter({ maxWaitMs: 500 }), budget: new Budget({ file: null }) });
  let upstream = 0;
  globalThis.fetch = async () => { upstream++; return json({}); };
  const run = async (path) => {
    const headers = {}; let body = '';
    const res = { setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, end: (b) => { body = b; }, statusCode: 0 };
    await pageHandler(() => INDEX)({ url: path }, res, path);
    return { status: res.statusCode, headers, body };
  };
  const miss = await run('/b/never-cached');
  assert.equal(miss.status, 200);
  assert.equal(miss.headers['x-robots-tag'], 'noindex');
  assert.match(miss.body, /content="noindex"/);
  assert.match(miss.body, /출처: <a href="https:\/\/www.genrank.com"/);
  assert.doesNotMatch(miss.body, /class="ssr"/);   // nothing cached → no body, still the noindex default
  const other = await run('/weekly');
  assert.equal(other.headers['x-robots-tag'], undefined);
  assert.match(other.body, /content="index, follow"/);
  assert.equal(upstream, 0);
});
