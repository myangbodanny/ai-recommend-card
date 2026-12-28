// Server-side GenRank.com API client.
// Data source (GENRANK_MODE):
//   sample   (default) built-in fictional sample data, no network
//   fixtures recorded real responses from fixtures/ (record them with GENRANK_RECORD=1 in live mode)
//   live     the real API; needs GENRANK_API_KEY. Only this mode ever calls the network.
// Live calls go through: cache (memory + disk) → budget check → rate limiter → fetch (+retry/backoff).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { mockFetch, SAMPLE_FEATURED, SAMPLE_WEEKLY } from './mock.js';
import { Limiter, Budget, BusyError, isKstSunday } from './limits.js';

const BASE = 'https://www.genrank.com/api/v2';
const ROOT = new URL('..', import.meta.url).pathname;

export class ApiError extends Error {
  constructor(status, code, message, retryAfter) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}

export function mode() {
  const m = (process.env.GENRANK_MODE || 'sample').toLowerCase();
  if (m === 'live') return process.env.GENRANK_API_KEY ? 'live' : 'sample';
  return m === 'fixtures' ? 'fixtures' : 'sample';
}

const cacheDir = () => process.env.GENRANK_CACHE_DIR || (process.env.VERCEL ? '/tmp/genrank-cache' : join(ROOT, '.cache/genrank'));
const fixtureDir = () => process.env.GENRANK_FIXTURES_DIR || join(ROOT, 'fixtures');

/**
 * Freshness. The Korean index publishes one edition a week (week starts Sunday 00:00 KST; the run
 * completes during Sunday) and numbers do not change in between. So a read stays fresh for 12 hours,
 * 2 hours on Sundays and Mondays (KST) so a new edition shows up the same day. Older copies are
 * still served when the API cannot be called (budget, 429, 5xx), up to 30 days.
 */
export const ttlMs = (t = Date.now()) => {
  const dow = new Date(t + 9 * 3600e3).getUTCDay();
  return (dow === 0 || dow === 1 ? 2 : 12) * 3600e3;
};
const STALE_MAX = 30 * 24 * 3600e3;

let limiter = new Limiter();
let budget = new Budget({ file: join(cacheDir(), 'usage.json') });
const memory = new Map();
const stats = { upstream: 0, cacheHits: 0, staleServed: 0 };

/** For tests: swap the guards and clear caches. */
export function _reset({ limiter: l, budget: b } = {}) {
  limiter = l || new Limiter();
  budget = b || new Budget({ file: null });
  memory.clear();
  Object.assign(stats, { upstream: 0, cacheHits: 0, staleServed: 0 });
}
export const usage = () => ({ ...budget.snapshot(), ...stats, mode: mode(), sunday: isKstSunday(Date.now()) });

export function keyOf(path, params) {
  const sorted = Object.keys(params).sort().map((k) => [k, [].concat(params[k]).map(String)]);
  return `${path}?${JSON.stringify(sorted)}`;
}
const fileOf = (dir, key, path) => join(dir, `${path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 60)}__${createHash('sha1').update(key).digest('hex').slice(0, 10)}.json`);

function readJson(file) { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } }
function writeJson(file, data) { try { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, JSON.stringify(data)); } catch { /* read-only fs */ } }

function cacheGet(key, path) {
  let e = memory.get(key);
  if (!e) { e = readJson(fileOf(cacheDir(), key, path)); if (e) memory.set(key, e); }
  return e;
}
function cachePut(key, path, entry) {
  memory.set(key, entry);
  if (memory.size > 3000) memory.delete(memory.keys().next().value);
  writeJson(fileOf(cacheDir(), key, path), entry);
}

function buildUrl(path, params) {
  const sp = new URLSearchParams({ language: 'ko' });
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    for (const x of [].concat(v)) sp.append(k, String(x));
  }
  return `${BASE}${path}?${sp}`;
}

const BUDGET_MSG = {
  daily: '오늘 실데이터 조회 한도에 가까워져 새 조회를 멈췄어요. 이미 조회된 브랜드와 예시는 볼 수 있고, 새 진단은 내일(자정 KST 이후) 가능해요.',
  quota: '오늘 실데이터 조회 한도를 다 썼어요. 새 진단은 내일(자정 KST 이후) 가능해요.',
  monthly: '이번 달 실데이터 조회 한도에 가까워져 새 조회를 멈췄어요. 이미 조회된 결과만 볼 수 있어요.',
  visitor: '오늘 이 기기에서 새 조회를 많이 하셨어요. 이미 조회된 결과는 계속 볼 수 있고, 새 진단은 내일 가능해요.',
  busy: '지금 조회가 몰려 있어요. 10초쯤 뒤에 다시 시도해 주세요.',
  crawler: '검색 로봇에게는 이미 조회된 결과만 보여 드려요.',
};

/**
 * GET a GenRank API path. Returns { body, source } where source is sample|fixture|cache|stale|live.
 * ctx.visitor identifies the visitor for the per-visitor daily cap.
 */
export async function grx(path, params = {}, ctx = {}) {
  const m = ctx.forceSample ? 'sample' : mode();
  if (m === 'sample') {
    const { status, body } = mockFetch(path, params);
    if (status !== 200) throw new ApiError(status, body.code, body.error);
    return { body, source: 'sample' };
  }
  const key = keyOf(path, params);
  if (m === 'fixtures') {
    const f = readJson(fileOf(fixtureDir(), key, path));
    if (!f) throw new ApiError(404, 'NO_FIXTURE', `No recorded response for ${path}. Record one with GENRANK_MODE=live GENRANK_RECORD=1.`);
    if (f.status !== 200) throw new ApiError(f.status, f.body?.code, f.body?.error);
    return { body: f.body, source: 'fixture' };
  }

  const hit = cacheGet(key, path);
  const now = Date.now();
  if (hit && now - hit.at < ttlMs(now)) { stats.cacheHits++; return { body: hit.body, source: 'cache' }; }
  const stale = hit && now - hit.at < STALE_MAX ? hit : null;
  const fallback = (code, status = 503, retryAfter) => {
    if (stale) { stats.staleServed++; return { body: stale.body, source: 'stale' }; }
    throw new ApiError(status, code, BUDGET_MSG[code] || BUDGET_MSG.busy, retryAfter);
  };

  // Search/social crawlers render the app too; they only ever get cached answers, never a new GenRank.com call.
  if (ctx.cacheOnly) return fallback('crawler');
  const visitor = ctx.visitor || 'anon';
  const allowed = budget.check(visitor);
  if (!allowed.ok) return fallback(allowed.reason);

  const url = buildUrl(path, params);
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await limiter.run(async () => {
        budget.record(visitor);
        stats.upstream++;
        return fetch(url, {
          headers: { Authorization: `Bearer ${process.env.GENRANK_API_KEY}`, Accept: 'application/json', ...(hit?.etag ? { 'If-None-Match': hit.etag } : {}) },
          signal: AbortSignal.timeout(15000),
        });
      });
    } catch (e) {
      if (e instanceof BusyError) return fallback('busy', 503, Math.ceil(e.waitMs / 1000));
      if (attempt < 1) { await sleep(1000); continue; }
      return fallback('busy');
    }
    limiter.observe(res.headers);
    budget.observe(res.headers);

    if (res.status === 304 && hit) { const e = { ...hit, at: Date.now() }; cachePut(key, path, e); return { body: hit.body, source: 'cache' }; }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }

    if (res.ok) {
      cachePut(key, path, { at: Date.now(), etag: res.headers.get('etag'), body });
      if (process.env.GENRANK_RECORD === '1') writeJson(fileOf(fixtureDir(), key, path), { path, params, recorded_at: new Date().toISOString(), status: 200, body });
      return { body, source: 'live' };
    }
    const retryAfter = Number(res.headers.get('retry-after')) || Number(body?.retry_after_seconds) || 0;
    if (res.status === 301 && body?.redirected_to?.id) {
      return grx(path.replace(/\/entities\/[^/]+/, `/entities/${encodeURIComponent(body.redirected_to.id)}`), params, ctx);
    }
    if (res.status === 429) {
      if (body?.code === 'QUOTA_EXCEEDED') { budget.block(retryAfter); return fallback('quota', 429, retryAfter); }
      limiter.pause((retryAfter || 30) * 1000 + 250);
      if (attempt < 1 && retryAfter > 0 && retryAfter <= 10) { await sleep(retryAfter * 1000 + 250); continue; }
      return fallback('busy', 429, retryAfter || 30);
    }
    if (res.status >= 500) {
      if (attempt < 2 && !stale) { await sleep(1000 * 2 ** attempt); continue; }
      return fallback('busy', res.status, retryAfter);
    }
    if (process.env.GENRANK_RECORD === '1' && res.status === 404) writeJson(fileOf(fixtureDir(), key, path), { path, params, recorded_at: new Date().toISOString(), status: 404, body });
    throw new ApiError(res.status, body?.code || `HTTP_${res.status}`, body?.error || res.statusText, retryAfter);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Body-only helper. */
export const gr = async (path, params, ctx) => (await grx(path, params, ctx)).body;

/** Pick the category a report should focus on: the most specific one the brand is ranked in. */
export function pickCategory(categories, wanted) {
  const ranked = (categories || []).filter((c) => c.rank);
  if (wanted) { const w = ranked.find((c) => c.key === wanted); if (w) return w; }
  return [...ranked].sort((a, b) => (b.level - a.level) || ((b.mentions_4w ?? 0) - (a.mentions_4w ?? 0)) || (a.rank - b.rank))[0] || null;
}

const modeOf = (ctx, sources) => (ctx.forceSample || mode() === 'sample' ? 'sample' : mode() === 'fixtures' ? 'fixtures' : 'live');
const staleOf = (sources) => sources.includes('stale');

export async function search({ q, domain }, ctx = {}) {
  const r = await grx('/entities/search', domain ? { domain, limit: 8 } : { q, limit: 8 }, ctx);
  return { mode: modeOf(ctx), stale: r.source === 'stale', entities: r.body.entities || [] };
}

/** One report = overview + (matrix, rankings, citations) of the focus category: 4 calls when cold. */
export async function report({ id, category }, ctx = {}) {
  const ovr = await grx(`/entities/${encodeURIComponent(id)}/overview`, {}, ctx);
  const overview = ovr.body;
  const focus = pickCategory(overview.categories, category);
  let matrix = null, rankings = null, citations = null, history = null;
  const partial = [...(overview.partial || [])];
  const sources = [ovr.source];
  if (focus) {
    const key = encodeURIComponent(focus.key);
    const settled = await Promise.allSettled([
      grx(`/categories/${key}/matrix`, { limit: 10, pin: overview.entity.id }, ctx),
      grx(`/categories/${key}/rankings`, { limit: 10 }, ctx),
      grx(`/categories/${key}/citations`, { limit: 12, urls: 2 }, ctx),
      grx(`/categories/${key}/history`, { weeks: 12, top: 10, entity: overview.entity.id }, ctx),
    ]);
    [matrix, rankings, citations, history] = settled.map((s, i) => {
      if (s.status === 'fulfilled') { sources.push(s.value.source); return s.value.body; }
      partial.push(['matrix', 'rankings', 'citations', 'history'][i]);
      return null;
    });
  }
  return { mode: modeOf(ctx), stale: staleOf(sources), focus: focus?.key || null, overview, matrix, rankings, citations, history, partial };
}

export async function answers({ slug }, ctx = {}) {
  const r = await grx(`/questions/${encodeURIComponent(slug)}/results`, {}, ctx);
  return { mode: modeOf(ctx), stale: r.source === 'stale', ...r.body };
}

/**
 * Brands to try on the landing page, the brand shown as a live example (preview) and an example match-up.
 * Live: curated example + second place of the biggest categories (1 call, cached).
 */
const EXAMPLE = { id: process.env.GENRANK_EXAMPLE_ID || '0dcec988-af33-4d25-aca3-f1f2023c14c5', name: '스타벅스', category: '커피' };
const EXAMPLE_RIVAL = { id: process.env.GENRANK_EXAMPLE_RIVAL_ID || 'b557293f-367b-434c-88a3-cf06f963bd3d', name: '메가커피' };
export async function featured(_args, ctx = {}) {
  if (ctx.forceSample || mode() === 'sample') {
    const c = mockFetch('/categories').body.categories;
    return { mode: 'sample', items: SAMPLE_FEATURED, preview: SAMPLE_FEATURED[0].id, vsExample: [SAMPLE_FEATURED[0], SAMPLE_FEATURED[2]],
      stats: { surfaces: 6, questions: c.reduce((t, x) => t + (x.questions || 0), 0), categories: c.length, week: c.length ? '2026-12-20' : null } };
  }
  let r;
  try { r = await grx('/categories', { limit: 1000 }, ctx); } catch (e) {
    if (e instanceof ApiError && e.status >= 429) return { mode: 'sample', degraded: e.code, items: SAMPLE_FEATURED, preview: SAMPLE_FEATURED[0].id };
    throw e;
  }
  const cats = (r.body.categories || []).filter((c) => c.level >= 2 && c.leaders?.length >= 2).sort((a, b) => (b.brands || 0) - (a.brands || 0));
  const items = [EXAMPLE];
  for (const c of cats) {
    const pick = c.leaders[1];
    if (pick && !items.some((x) => x.id === pick.id)) items.push({ id: pick.id, name: pick.name, category: c.name_ko });
    if (items.length >= 5) break;
  }
  const all = r.body.categories || [];
  // Questions are counted once per top-level category; a question filed under two of them is counted twice, so this is an upper bound shown rounded.
  const q = all.filter((c) => c.level === 1).reduce((t, c) => t + (c.questions || 0), 0);
  const stats = { surfaces: 6, questions: q >= 1000 ? Math.round(q / 100) * 100 : q, approx: q >= 1000, categories: all.length, week: null };
  return { mode: modeOf(ctx), stale: r.source === 'stale', items, preview: EXAMPLE.id, vsExample: [EXAMPLE, EXAMPLE_RIVAL], stats };
}

/**
 * Head-to-head: two brands in a category both are ranked in.
 * Cold cost: 2 overviews + matrix (both pinned) + category history (+1 entity history when b is outside the top 10).
 */
export async function vs({ a, b, category }, ctx = {}) {
  const [ra, rb] = await Promise.all([grx(`/entities/${encodeURIComponent(a)}/overview`, {}, ctx), grx(`/entities/${encodeURIComponent(b)}/overview`, {}, ctx)]);
  const A = ra.body, B = rb.body;
  const bKeys = new Set((B.categories || []).filter((c) => c.rank).map((c) => c.key));
  const shared = (A.categories || []).filter((c) => c.rank && bKeys.has(c.key));
  const focus = pickCategory(shared, category);
  const sources = [ra.source, rb.source];
  let matrix = null, history = null, historyB = null;
  const partial = [];
  if (focus) {
    const key = encodeURIComponent(focus.key);
    const settled = await Promise.allSettled([
      grx(`/categories/${key}/matrix`, { limit: 10, pin: [A.entity.id, B.entity.id] }, ctx),
      grx(`/categories/${key}/history`, { weeks: 12, top: 10, entity: A.entity.id }, ctx),
    ]);
    [matrix, history] = settled.map((s, i) => { if (s.status === 'fulfilled') { sources.push(s.value.source); return s.value.body; } partial.push(['matrix', 'history'][i]); return null; });
    if (history && !history.entities?.some((e) => e.id === B.entity.id)) {
      try { const h = await grx(`/entities/${encodeURIComponent(B.entity.id)}/history`, { weeks: 12, categories: 8 }, ctx); historyB = h.body; } catch { partial.push('historyB'); }
    }
  }
  return { mode: modeOf(ctx), stale: staleOf(sources), focus: focus?.key || null, shared: shared.map((c) => ({ key: c.key, name_ko: c.name_ko })), a: A, b: B, matrix, history, historyB, partial };
}

/** Weekly movers: rankings (with previous rank) of a fixed set of categories, plus one category's 12-week history. */
export const WEEKLY_CATEGORIES = ['places-cafes', 'products-food-snacks', 'products-fashion-shoes', 'places-accommodations', 'products-beauty-fragrance'];
export async function weekly({ category }, ctx = {}) {
  const sources = [];
  const cats = ctx.forceSample || mode() === 'sample' ? SAMPLE_WEEKLY : WEEKLY_CATEGORIES;
  const settled = await Promise.allSettled(cats.map((k) => grx(`/categories/${k}/rankings`, { limit: 20 }, ctx)));
  const boards = settled.map((s, i) => { if (s.status === 'fulfilled') { sources.push(s.value.source); return s.value.body; } return { category: { key: cats[i] }, error: true }; });
  const focus = category && cats.includes(category) ? category : cats.includes('products-food-snacks') ? 'products-food-snacks' : cats[0];
  let history = null;
  try { const h = await grx(`/categories/${focus}/history`, { weeks: 12, top: 10 }, ctx); history = h.body; sources.push(h.source); } catch { /* optional */ }
  return { mode: modeOf(ctx), stale: staleOf(sources), focus, boards, history };
}
