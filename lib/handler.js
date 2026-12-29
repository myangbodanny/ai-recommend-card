// HTTP layer shared by the local server (server.js) and Vercel functions (api/*.js).
import * as g from './genrank.js';

const hits = new Map(); // ip -> [timestamps]
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 40; // per visitor per minute; protects the shared API key quota
}

// Search, SEO and social crawlers (and AI training crawlers). User-triggered AI fetchers (ChatGPT-User, Claude-User,
// Perplexity-User) and plain/headless browsers are NOT listed, so a judge's browser or agent still sees live data.
const CRAWLER = /googlebot|google-inspectiontool|storebot-google|googleother|adsbot|mediapartners-google|bingbot|bingpreview|msnbot|yeti|daum|duckduckbot|baiduspider|yandex|applebot|slurp|petalbot|seznambot|ahrefsbot|semrushbot|mj12bot|dotbot|rogerbot|screaming frog|facebookexternalhit|facebot|twitterbot|slackbot|discordbot|telegrambot|linkedinbot|kakaotalk-scrap|whatsapp|pinterestbot|gptbot|claudebot|ccbot|bytespider|amazonbot|perplexitybot|meta-externalagent|oai-searchbot|og-preview/i;
export const isCrawler = (ua = '') => CRAWLER.test(ua) && !/-user\b/i.test(ua);

const ID = /^[A-Za-z0-9._~-]{1,80}$/;
const SLUG = /^[A-Za-z0-9._~-]{1,160}$/;

export function validate(route, p) {
  switch (route) {
    case 'search': {
      const q = (p.get('q') || '').trim();
      const domain = (p.get('domain') || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
      if (domain) { if (!/^[a-z0-9.-]{3,100}$/.test(domain) || !domain.includes('.')) return { error: '웹사이트 주소를 확인해 주세요. 예: example.com' }; return { args: { domain } }; }
      if (q.length < 2 || q.length > 100) return { error: '브랜드 이름을 2글자 이상 입력해 주세요.' };
      // A bare host typed into the box is treated as a website search.
      if (/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/i.test(q)) return validate('search', new URLSearchParams({ domain: q }));
      return { args: { q } };
    }
    case 'report': {
      const id = p.get('id') || '';
      const category = p.get('category') || '';
      if (!ID.test(id)) return { error: '잘못된 브랜드 id예요.' };
      if (category && !SLUG.test(category)) return { error: '잘못된 카테고리예요.' };
      return { args: { id, category: category || undefined } };
    }
    case 'answers': {
      const slug = p.get('slug') || '';
      if (!SLUG.test(slug)) return { error: '잘못된 질문이에요.' };
      return { args: { slug } };
    }
    case 'vs': {
      const a = p.get('a') || '', b = p.get('b') || '', category = p.get('category') || '';
      if (!ID.test(a) || !ID.test(b)) return { error: '잘못된 브랜드 id예요.' };
      if (a === b) return { error: '서로 다른 두 브랜드를 골라 주세요.' };
      if (category && !SLUG.test(category)) return { error: '잘못된 카테고리예요.' };
      return { args: { a, b, category: category || undefined } };
    }
    case 'weekly': {
      const category = p.get('category') || '';
      if (category && !SLUG.test(category)) return { error: '잘못된 카테고리예요.' };
      return { args: { category: category || undefined } };
    }
    case 'featured':
    case 'status':
      return { args: {} };
    default:
      return null;
  }
}

const MESSAGES = {
  404: '찾는 항목이 GenRank.com 인덱스에 없어요.',
  410: '이 브랜드는 인덱스에서 빠졌어요.',
  429: '지금 조회가 몰려 있어요. 잠시 후 다시 시도해 주세요.',
  401: '서버의 API 키 설정을 확인해야 해요(운영자 문의).',
  403: '서버의 API 키 설정을 확인해야 해요(운영자 문의).',
};

export async function handle(route, url, ip = 'local', ua = '') {
  const v = validate(route, url.searchParams);
  if (!v) return { status: 404, body: { error: 'Not found' } };
  if (v.error) return { status: 400, body: { error: v.error } };
  if (route === 'status') return { status: 200, body: { mode: g.mode(), usage: g.usage() } };
  if (limited(ip)) return { status: 429, body: { error: '요청이 너무 잦아요. 1분 뒤에 다시 시도해 주세요.' } };
  const ctx = { visitor: ip, forceSample: url.searchParams.get('sample') === '1', cacheOnly: isCrawler(ua) };
  try {
    const fn = { search: g.search, report: g.report, answers: g.answers, featured: g.featured, vs: g.vs, weekly: g.weekly }[route];
    return { status: 200, body: await fn(v.args, ctx) };
  } catch (e) {
    if (e instanceof g.ApiError) {
      const guarded = ['daily', 'quota', 'monthly', 'visitor', 'busy', 'crawler'].includes(e.code);
      const msg = guarded ? e.message : MESSAGES[e.status] || '데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      return { status: e.status >= 400 && e.status < 600 ? e.status : 502, body: { error: msg, code: e.code, retry_after: e.retryAfter, offer_sample: guarded && e.code !== 'busy' } };
    }
    console.error(e);
    return { status: 500, body: { error: '서버 오류가 났어요. 잠시 후 다시 시도해 주세요.' } };
  }
}

/**
 * CDN caching (Vercel edge caches by full URL): a live answer is cached at the edge as long as the
 * server cache keeps it fresh, so repeat views of the same brand never reach the function or the API.
 */
export function cacheControl(route, status, body) {
  if (status !== 200 || route === 'status') return 'no-store';
  if (body?.stale || body?.degraded) return 'public, max-age=60, s-maxage=300';
  const sec = Math.floor(g.ttlMs() / 1000);
  return `public, max-age=300, s-maxage=${sec}, stale-while-revalidate=86400`;
}

/** Node (req, res) adapter used by Vercel functions and server.js. */
export function nodeHandler(route) {
  return async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
    const { status, body } = await handle(route, url, ip, req.headers['user-agent'] || '');
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cacheControl(route, status, body));
    res.end(JSON.stringify(body));
  };
}
