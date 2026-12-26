// Server-side GenRank.com API client: key stays here, responses are cached,
// and without GENRANK_API_KEY every call is answered from sample data.
import { mockFetch, SAMPLE_FEATURED } from './mock.js';

const BASE = 'https://www.genrank.com/api/v2';
const TTL_MS = 6 * 60 * 60 * 1000; // an edition changes weekly; 6h keeps us fresh after a run completes
const cache = new Map(); // url -> { at, status, body }
let lastQuota = null; // { day, month, at }

export const mode = () => (process.env.GENRANK_API_KEY ? 'live' : 'sample');

export class ApiError extends Error {
  constructor(status, code, message, retryAfter) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}

function buildQuery(params) {
  const sp = new URLSearchParams({ language: 'ko' });
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    for (const x of [].concat(v)) sp.append(k, String(x));
  }
  return sp.toString();
}

/** GET a GenRank API path. Returns the parsed body or throws ApiError. */
export async function gr(path, params = {}) {
  if (mode() === 'sample') {
    const { status, body } = mockFetch(path, params);
    if (status !== 200) throw new ApiError(status, body.code, body.error);
    return body;
  }
  const url = `${BASE}${path}?${buildQuery(params)}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.body;
  // Keep a margin of the daily quota so the demo never locks itself out.
  if (lastQuota && lastQuota.day !== null && lastQuota.day < 5 && Date.now() - lastQuota.at < 60 * 60 * 1000) {
    if (hit) return hit.body;
    throw new ApiError(429, 'QUOTA_GUARD', '오늘 조회 한도를 거의 다 썼어요. 내일 다시 시도해 주세요.');
  }
  let res;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.GENRANK_API_KEY}`, Accept: 'application/json', ...(hit?.etag ? { 'If-None-Match': hit.etag } : {}) },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    if (hit) return hit.body;
    throw new ApiError(503, 'NETWORK', 'GenRank.com에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const day = res.headers.get('x-quota-remaining');
  if (day !== null) lastQuota = { day: Number(day), month: Number(res.headers.get('x-quota-month-remaining')), at: Date.now() };
  if (res.status === 304 && hit) { hit.at = Date.now(); return hit.body; }
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON */ }
  if (res.ok) {
    cache.set(url, { at: Date.now(), body, etag: res.headers.get('etag') });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return body;
  }
  if (res.status === 301 && body?.redirected_to?.id) {
    return gr(path.replace(/\/entities\/[^/]+/, `/entities/${encodeURIComponent(body.redirected_to.id)}`), params);
  }
  if (hit && (res.status === 429 || res.status >= 500)) return hit.body; // serve the last good answer
  throw new ApiError(res.status, body?.code || 'HTTP_' + res.status, body?.error || res.statusText, Number(res.headers.get('retry-after')) || undefined);
}

export const quota = () => lastQuota;

/** Pick the category a report should focus on: the most specific one the brand is ranked in. */
export function pickCategory(categories, wanted) {
  const ranked = (categories || []).filter((c) => c.rank);
  if (wanted) { const w = ranked.find((c) => c.key === wanted); if (w) return w; }
  return [...ranked].sort((a, b) => (b.level - a.level) || ((b.mentions_4w ?? 0) - (a.mentions_4w ?? 0)) || (a.rank - b.rank))[0] || null;
}

export async function search({ q, domain }) {
  const body = await gr('/entities/search', domain ? { domain, limit: 8 } : { q, limit: 8 });
  return { mode: mode(), entities: body.entities || [] };
}

/** One report = overview + (matrix, rankings, citations) of the focus category. */
export async function report({ id, category }) {
  const overview = await gr(`/entities/${encodeURIComponent(id)}/overview`);
  const focus = pickCategory(overview.categories, category);
  let matrix = null, rankings = null, citations = null;
  const partial = [...(overview.partial || [])];
  if (focus) {
    const key = encodeURIComponent(focus.key);
    const settled = await Promise.allSettled([
      gr(`/categories/${key}/matrix`, { limit: 10, pin: overview.entity.id }),
      gr(`/categories/${key}/rankings`, { limit: 10 }),
      gr(`/categories/${key}/citations`, { limit: 12, urls: 2 }),
    ]);
    [matrix, rankings, citations] = settled.map((s, i) => {
      if (s.status === 'fulfilled') return s.value;
      partial.push(['matrix', 'rankings', 'citations'][i]);
      return null;
    });
  }
  return { mode: mode(), focus: focus?.key || null, overview, matrix, rankings, citations, partial };
}

export async function answers({ slug }) {
  const body = await gr(`/questions/${encodeURIComponent(slug)}/results`);
  return { mode: mode(), ...body };
}

/** Brands to try on the landing page. Live: leaders of the biggest categories (1 call, cached). */
export async function featured() {
  if (mode() === 'sample') return { mode: 'sample', items: SAMPLE_FEATURED };
  const body = await gr('/categories', { limit: 1000 });
  const cats = (body.categories || []).filter((c) => c.level >= 2 && c.leaders?.length >= 2).sort((a, b) => (b.brands || 0) - (a.brands || 0));
  const items = [];
  for (const c of cats) {
    // second place makes a more interesting first report than the leader
    const pick = c.leaders[1];
    if (pick && !items.some((x) => x.id === pick.id)) items.push({ id: pick.id, name: pick.name, category: c.name_ko });
    if (items.length >= 4) break;
  }
  return { mode: 'live', items };
}
