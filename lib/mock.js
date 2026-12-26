// Sample data shaped like GenRank.com API v2 responses (docs v2.13.1).
// Every brand here is fictional. Used when GENRANK_API_KEY is not set, so the
// app can be built, tested and demoed without a key. The UI labels it "샘플 데이터".

const WEEKS = ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'];
const METHOD = '7.1';

export const SURFACES = [
  { model_id: 'sample/google-ai-overviews', name: 'Google AI 개요', provider: 'Google', weight: 0.24, web_search: true, collection: 'serp' },
  { model_id: 'sample/chatgpt', name: 'ChatGPT', provider: 'OpenAI', weight: 0.22, web_search: true, collection: 'api' },
  { model_id: 'sample/naver-ai-briefing', name: '네이버 AI 브리핑', provider: 'NAVER', weight: 0.18, web_search: true, collection: 'serp' },
  { model_id: 'sample/gemini', name: 'Gemini', provider: 'Google', weight: 0.14, web_search: true, collection: 'api' },
  { model_id: 'sample/google-ai-mode', name: 'Google AI 모드', provider: 'Google', weight: 0.12, web_search: true, collection: 'serp' },
  { model_id: 'sample/claude', name: 'Claude', provider: 'Anthropic', weight: 0.10, web_search: true, collection: 'api' },
];
const S = Object.fromEntries(SURFACES.map((s, i) => [s.model_id.split('/')[1], i]));

// mult: per-surface multiplier, order = SURFACES
const CATEGORIES = {
  'services-health-dental': {
    name_ko: '치과', name_en: 'Dental clinics', parent: { key: 'services-health', name_ko: '건강·의료', name_en: 'Health' },
    brands: [
      { slug: 'miso-plus-dental', name: '미소플러스치과', aliases: ['미소플러스'], site: 'misoplus-dental.example', p: 0.62, mult: [1.1, 1.0, 1.2, 1.0, 1.0, 0.9], tag: '전국 지점이 많고 야간 진료를 해요' },
      { slug: 'hayan-i-dental', name: '하얀이치과', aliases: ['하얀이'], site: 'hayani.example', p: 0.55, mult: [1.0, 1.2, 0.8, 1.1, 1.0, 1.2], tag: '임플란트 비용을 홈페이지에 공개해요' },
      { slug: 'teunteun-dental-network', name: '튼튼치과네트워크', aliases: ['튼튼치과'], site: 'teunteun.example', p: 0.48, mult: [0.9, 1.0, 1.3, 0.9, 0.9, 0.8], tag: '교정 상담 후기가 많아요' },
      { slug: 'saebom-dental', name: '새봄치과', aliases: ['새봄'], site: 'saebom-dental.example', p: 0.42, mult: [1.5, 1.3, 0.0, 1.2, 1.3, 0.0], tag: '디지털 임플란트 장비를 갖췄어요', absent: ['place.map.naver.com', 'kin.naver.com'] },
      { slug: 'bareun-i-dental', name: '바른이치과', aliases: [], site: 'bareuni.example', p: 0.33, mult: [0.8, 0.9, 1.4, 0.7, 0.8, 0.9], tag: '어린이 진료실을 따로 운영해요' },
      { slug: 'onnuri-smile-dental', name: '온누리스마일치과', aliases: ['온누리치과'], site: null, p: 0.27, mult: [0.6, 1.1, 1.0, 1.0, 0.5, 1.3], tag: '주말 진료를 해요' },
      { slug: 'deo-balgeun-dental', name: '더밝은치과', aliases: [], site: 'deobalgeun.example', p: 0.2, mult: [1.0, 0.7, 1.2, 0.8, 1.0, 0.6], tag: '미백 시술 패키지가 있어요' },
      { slug: 'hanbit-dental', name: '한빛치과', aliases: [], site: null, p: 0.12, mult: [0.5, 1.0, 1.4, 0.6, 0.4, 0.8], tag: '동네 단골이 많아요' },
      { slug: 'seoul-gyeol-dental', name: '서울결치과', aliases: ['결치과'], site: 'gyeol.example', p: 0.08, mult: [1.4, 0.5, 0.5, 1.0, 1.2, 0.0], tag: '치주 치료를 전문으로 해요' },
    ],
    questions: [
      { slug: 'dental-implant-cost-reasonable', text: '임플란트 가격이 합리적인 치과 추천해줘', intent: 'best', topic: '임플란트', aff: { 'hayan-i-dental': 1.4, 'saebom-dental': 1.3 } },
      { slug: 'dental-night-clinic', text: '퇴근 후에 갈 수 있는 야간 진료 치과 어디야?', intent: 'best', topic: '진료 시간', aff: { 'miso-plus-dental': 1.5, 'onnuri-smile-dental': 1.3 } },
      { slug: 'dental-orthodontics-adult', text: '성인 치아 교정 잘하는 치과 알려줘', intent: 'best', topic: '교정', aff: { 'teunteun-dental-network': 1.6 } },
      { slug: 'dental-kids-friendly', text: '아이 데려가기 좋은 어린이 친화 치과', intent: 'best', topic: '소아', aff: { 'bareun-i-dental': 2.0, 'saebom-dental': 0.4 } },
      { slug: 'dental-network-compare', text: '네트워크 치과들 비교해줘, 어디가 나아?', intent: 'compare', topic: '비교', aff: { 'miso-plus-dental': 1.3, 'teunteun-dental-network': 1.3 } },
      { slug: 'dental-whitening', text: '치아 미백 잘하는 곳 추천', intent: 'best', topic: '미백', aff: { 'deo-balgeun-dental': 2.2 } },
      { slug: 'dental-scaling-weekend', text: '주말에 스케일링 받을 수 있는 치과', intent: 'transactional', topic: '진료 시간', aff: { 'onnuri-smile-dental': 1.8 } },
      { slug: 'dental-gum-treatment', text: '잇몸 치료 전문 치과 어디가 좋아?', intent: 'choose', topic: '치주', aff: { 'seoul-gyeol-dental': 3.0, 'saebom-dental': 1.2 } },
    ],
    domains: [
      ['blog.naver.com', 'portal', 5], ['place.map.naver.com', 'directory', 3], ['kin.naver.com', 'community', 2], ['youtube.com', 'social', 2],
      ['namu.wiki', 'reference', 1.5], ['cafe.naver.com', 'community', 1.5], ['hira.or.kr', 'public', 1], ['news.naver.com', 'media', 1], ['instagram.com', 'social', 0.8],
    ],
    closing: '정확한 비용과 진료 시간은 방문 전에 전화로 확인해 보세요.',
  },
  'food-cafe': {
    name_ko: '카페', name_en: 'Cafes', parent: { key: 'food', name_ko: '음식', name_en: 'Food' },
    brands: [
      { slug: 'dalbit-coffee', name: '달빛커피', aliases: ['Dalbit Coffee'], site: 'dalbitcoffee.example', p: 0.66, mult: [1.0, 1.1, 1.1, 1.0, 1.0, 1.0], tag: '매장이 넓고 늦게까지 열어요' },
      { slug: 'motungi-roasters', name: '모퉁이로스터스', aliases: ['모퉁이'], site: 'motungi.example', p: 0.5, mult: [1.2, 1.2, 0.7, 1.3, 1.1, 1.3], tag: '원두를 직접 볶아요' },
      { slug: 'cafe-owol', name: '카페 오월', aliases: ['오월'], site: null, p: 0.44, mult: [0.7, 0.6, 1.6, 0.6, 0.7, 0.5], tag: '디저트 사진 맛집으로 유명해요', absent: ['youtube.com'] },
      { slug: 'brewing-house', name: '브루잉하우스', aliases: [], site: 'brewinghouse.example', p: 0.36, mult: [1.1, 1.3, 0.9, 1.0, 1.2, 1.4], tag: '핸드드립 메뉴가 다양해요' },
      { slug: 'kong-bokneun-jip', name: '콩볶는집', aliases: [], site: null, p: 0.25, mult: [0.8, 0.5, 1.5, 0.6, 0.7, 0.3], tag: '가성비 좋은 아메리카노' },
      { slug: 'haneul-terrace', name: '하늘테라스', aliases: [], site: 'haneulterrace.example', p: 0.18, mult: [1.3, 0.9, 0.8, 1.2, 1.2, 0.9], tag: '루프톱 좌석이 있어요' },
      { slug: 'sup-sok-cafe', name: '숲속카페', aliases: [], site: null, p: 0.1, mult: [0.6, 0.8, 1.2, 0.9, 0.5, 0.7], tag: '반려견 동반이 돼요' },
    ],
    questions: [
      { slug: 'cafe-study-friendly', text: '오래 앉아 공부하기 좋은 카페 추천해줘', intent: 'best', topic: '공부', aff: { 'dalbit-coffee': 1.4, 'brewing-house': 1.2 } },
      { slug: 'cafe-specialty-beans', text: '원두 맛있는 스페셜티 커피 브랜드 어디야?', intent: 'best', topic: '원두', aff: { 'motungi-roasters': 1.8, 'brewing-house': 1.4 } },
      { slug: 'cafe-dessert', text: '디저트 맛있는 카페 알려줘', intent: 'best', topic: '디저트', aff: { 'cafe-owol': 1.8 } },
      { slug: 'cafe-cheap-americano', text: '아메리카노 싼 카페 비교', intent: 'compare', topic: '가격', aff: { 'kong-bokneun-jip': 2.0 } },
      { slug: 'cafe-pet-friendly', text: '강아지랑 같이 갈 수 있는 카페', intent: 'best', topic: '반려동물', aff: { 'sup-sok-cafe': 3.5 } },
      { slug: 'cafe-date-view', text: '데이트하기 좋은 뷰 맛집 카페', intent: 'best', topic: '분위기', aff: { 'haneul-terrace': 2.2, 'cafe-owol': 1.2 } },
    ],
    domains: [
      ['instagram.com', 'social', 4], ['blog.naver.com', 'portal', 4], ['place.map.naver.com', 'directory', 2.5], ['youtube.com', 'social', 1.5],
      ['tistory.com', 'social', 1.2], ['namu.wiki', 'reference', 1], ['news.naver.com', 'media', 0.8],
    ],
    closing: '영업시간은 매장마다 다르니 지도 앱에서 확인해 보세요.',
  },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const idOf = (slug) => `sample-${slug}`;
const clamp = (x) => Math.max(0, Math.min(0.95, x));

// Simulate every (question, surface, week) answer once, deterministically.
const SIM = {};
for (const [key, cat] of Object.entries(CATEGORIES)) {
  const r = rng(key.length * 7919 + 17);
  const events = [];
  cat.questions.forEach((q, qi) => {
    SURFACES.forEach((s, si) => {
      WEEKS.forEach((w, wi) => {
        const empty = s.collection === 'serp' && r() < 0.06;
        if (empty) { events.push({ q: qi, s: si, w: wi, ents: [], cites: [], status: 'empty' }); return; }
        const drift = 1 + (wi - 4) * 0.03; // slow change across weeks
        const named = [];
        for (const b of cat.brands) {
          const pr = clamp(b.p * b.mult[si] * (q.aff[b.slug] ?? 1) * (b.slug === 'saebom-dental' ? drift * 1.05 : drift));
          if (r() < pr) named.push({ b, key: pr * (0.6 + r() * 0.8) });
        }
        named.sort((x, y) => y.key - x.key);
        const ents = named.slice(0, 6).map((n) => n.b.slug);
        const cites = [];
        const nCites = Math.floor(r() * 4);
        const isNaver = s.provider === 'NAVER';
        const dw = (d) => d[2] * (d[0].includes('naver.com') ? (isNaver ? 3 : 0.35) : (isNaver ? 0.1 : 1));
        const totalW = cat.domains.reduce((t, d) => t + dw(d), 0);
        for (let c = 0; c < nCites; c++) {
          let x = r() * totalW;
          for (const d of cat.domains) { x -= dw(d); if (x <= 0) { if (!cites.includes(d[0])) cites.push(d[0]); break; } }
        }
        for (const slug of ents) {
          const b = cat.brands.find((bb) => bb.slug === slug);
          for (const d of b.absent || []) { const k = cites.indexOf(d); if (k >= 0) cites.splice(k, 1); }
          if (b.site && r() < 0.22 * b.p + 0.03) cites.push(b.site);
        }
        events.push({ q: qi, s: si, w: wi, ents, cites, status: 'ok' });
      });
    });
  });
  SIM[key] = { cat, events };
}

function windowStats(key, toWeek) {
  const { cat, events } = SIM[key];
  const from = toWeek - 3;
  const ev = events.filter((e) => e.w >= from && e.w <= toWeek);
  const trials = Array(SURFACES.length).fill(0);
  for (const e of ev) trials[e.s] += 1;
  const stats = cat.brands.map((b) => {
    const mentions = Array(SURFACES.length).fill(0);
    let score = 0;
    for (const e of ev) {
      const i = e.ents.indexOf(b.slug);
      if (i >= 0) { mentions[e.s] += 1; score += SURFACES[e.s].weight / (1 + i * 0.25); }
    }
    return { b, mentions, score: +(score / (trials[0] / 1) * 100).toFixed(2) };
  });
  stats.sort((x, y) => y.score - x.score);
  stats.forEach((s, i) => { s.rank = s.score > 0 ? i + 1 : null; });
  return { trials, stats: stats.filter((s) => s.rank), ev };
}

const latest = WEEKS.length - 1;
const catNode = (key) => {
  const c = CATEGORIES[key];
  return { key, name_ko: c.name_ko, name_en: c.name_en, name_ja: null, level: 2, geo_mode: 'country', parent_key: c.parent.key };
};
const parentNode = (key) => {
  const p = CATEGORIES[key].parent;
  return { key: p.key, name_ko: p.name_ko, name_en: p.name_en, name_ja: null, level: 1, geo_mode: 'country', parent_key: null };
};
const meta = () => ({ generated_at: '2026-12-21T06:00:00.000Z', language: 'ko', methodology_version: METHOD, sample: true });

function findBrand(idOrSlug) {
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    const b = cat.brands.find((x) => idOf(x.slug) === idOrSlug || x.slug === idOrSlug);
    if (b) return { key, b };
  }
  return null;
}

function entityBase(key, b) {
  const { trials, stats } = windowStats(key, latest);
  const st = stats.find((s) => s.b === b);
  const m = st ? st.mentions.reduce((a, c) => a + c, 0) : 0;
  const t = trials.reduce((a, c) => a + c, 0) * 1;
  const qs = new Set(SIM[key].events.filter((e) => e.w >= latest - 3 && e.ents.includes(b.slug)).map((e) => e.q));
  return {
    id: idOf(b.slug), slug: b.slug, name: b.name, type: 'brand', aliases: b.aliases, website: b.site ? `https://${b.site}` : null,
    region_id: null, parent_entity_id: null, categories: [catNode(key), parentNode(key)],
    score_summary: { inclusion_rate_4w: t ? +(m / t).toFixed(4) : 0, trials_4w: t, mentions_4w: m, questions: qs.size },
  };
}

function search(params) {
  const q = (params.q || '').trim().toLowerCase().replace(/\s+/g, '');
  const domain = (params.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  const out = [];
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    for (const b of cat.brands) {
      let match = null;
      if (domain && b.site === domain) match = { kind: 'domain', score: 1 };
      else if (q) {
        const names = [b.name, ...b.aliases].map((n) => n.toLowerCase().replace(/\s+/g, ''));
        if (names[0] === q) match = { kind: 'exact', score: 1 };
        else if (names.some((n) => n.includes(q) || (q.length >= 2 && q.includes(n)))) match = { kind: 'name', score: 0.8 };
      }
      if (match) out.push({ ...entityBase(key, b), match });
    }
  }
  out.sort((a, b) => b.match.score - a.match.score);
  return { meta: meta(), entities: out.slice(0, Number(params.limit) || 10) };
}

function questionModels(key, qi, slug, toWeek) {
  const ev = SIM[key].events.filter((e) => e.q === qi && e.w >= toWeek - 3 && e.w <= toWeek);
  return SURFACES.map((s, si) => {
    const es = ev.filter((e) => e.s === si);
    const hits = es.filter((e) => e.ents.includes(slug));
    const ranks = hits.map((e) => e.ents.indexOf(slug) + 1);
    const site = findBrand(slug)?.b.site;
    return {
      model_id: s.model_id, trials: es.length, mentions: hits.length,
      mean_rank: ranks.length ? +(ranks.reduce((a, c) => a + c, 0) / ranks.length).toFixed(2) : null,
      cited: site ? hits.filter((e) => e.cites.includes(site)).length : 0,
    };
  });
}

function overview(id) {
  const f = findBrand(id);
  if (!f) return null;
  const { key, b } = f;
  const cat = CATEGORIES[key];
  const { stats } = windowStats(key, latest);
  const st = stats.find((s) => s.b === b);
  const base = entityBase(key, b);
  const ev = SIM[key].events.filter((e) => e.w >= latest - 3 && e.ents.includes(b.slug));
  const questions = cat.questions.map((q, qi) => {
    const models = questionModels(key, qi, b.slug, latest);
    const t = models.reduce((a, m) => a + m.trials, 0);
    const m = models.reduce((a, x) => a + x.mentions, 0);
    const ranks = models.filter((x) => x.mean_rank).map((x) => x.mean_rank);
    return { slug: q.slug, text: q.text, status: 'active', from_week: WEEKS[0], to_week: WEEKS[latest], inclusion_rate_4w: t ? +(m / t).toFixed(4) : 0,
      mean_rank: ranks.length ? +(ranks.reduce((a, c) => a + c, 0) / ranks.length).toFixed(2) : null, models };
  }).sort((x, y) => y.inclusion_rate_4w - x.inclusion_rate_4w).slice(0, 10);
  const co = {};
  const src = {};
  for (const e of ev) {
    for (const o of e.ents) if (o !== b.slug) { co[o] ??= { a: 0, q: new Set(), s: new Set() }; co[o].a++; co[o].q.add(e.q); co[o].s.add(e.s); }
    for (const d of e.cites) { src[d] ??= { a: 0, q: new Set(), s: new Set() }; src[d].a++; src[d].q.add(e.q); src[d].s.add(e.s); }
  }
  const brandBySlug = (s) => cat.brands.find((x) => x.slug === s);
  const typeOf = (d) => cat.domains.find((x) => x[0] === d)?.[1] ?? 'other';
  const trend = [{ category: catNode(key), points: [latest - 3, latest - 2, latest - 1, latest].map((w) => {
    const ws = windowStats(key, w);
    const s = ws.stats.find((x) => x.b === b);
    return { week_start: WEEKS[w], methodology_version: METHOD, rank: s ? s.rank : null, total: ws.stats.length };
  }) }];
  const citedAnswers = b.site ? ev.filter((e) => e.cites.includes(b.site)).length : 0;
  const catEntry = (node) => ({ ...node, rank: st?.rank ?? null, total: stats.length, score: st?.score ?? 0, mentions_4w: base.score_summary.mentions_4w, questions: base.score_summary.questions });
  return {
    meta: meta(),
    entity: { ...base, description: `${b.name}: ${b.tag}. (가상의 샘플 브랜드)`, region: null, parent: null,
      site: b.site ? { host: b.site, cited_answers: citedAnswers, reading: null, links: null, cited_pages: null } : null },
    categories: [catEntry(catNode(key)), catEntry(parentNode(key))],
    questions,
    co_mentions: Object.entries(co).map(([s, v]) => ({ id: idOf(s), slug: s, name: brandBySlug(s).name, answers: v.a, questions: v.q.size, surfaces: v.s.size }))
      .sort((x, y) => y.answers - x.answers),
    sources: Object.entries(src).map(([d, v]) => ({ domain: d, type: d === b.site ? 'other' : typeOf(d), answers: v.a, questions: v.q.size, surfaces: v.s.size }))
      .sort((x, y) => y.answers - x.answers),
    regions: [],
    trend,
    runs: [{ id: 'sample-run-2026-12-20', week_start: WEEKS[latest], scope: 'national', language: 'ko', trigger_type: 'schedule', status: 'completed',
      questions_total: 6530, questions_completed: 6530, started_at: '2026-12-20T00:00:00.000Z', completed_at: '2026-12-20T09:12:00.000Z', routes: { batch: 0, direct: 0, openrouter: 0 } }],
    partial: [],
  };
}

function rankings(key, params) {
  const cur = windowStats(key, latest);
  const prev = windowStats(key, latest - 1);
  const limit = Math.min(Number(params.limit) || 50, 100);
  const offset = Number(params.offset) || 0;
  return {
    meta: meta(), category: catNode(key), week_start: WEEKS[latest], previous_week: WEEKS[latest - 1], methodology_version: METHOD,
    total: cur.stats.length, offset,
    rankings: cur.stats.slice(offset, offset + limit).map((s) => ({ id: idOf(s.b.slug), slug: s.b.slug, name: s.b.name, rank: s.rank, score: s.score,
      previous_rank: prev.stats.find((p) => p.b === s.b)?.rank ?? null })),
  };
}

function matrix(key, params) {
  const { trials, stats } = windowStats(key, latest);
  const limit = Math.min(Number(params.limit) || 15, 50);
  const pins = [].concat(params.pin || []).flatMap((p) => String(p).split(',')).filter(Boolean);
  const row = (s, pinned) => ({ id: idOf(s.b.slug), slug: s.b.slug, name: s.b.name, rank: s.rank, pinned,
    cells: SURFACES.map((sf, i) => ({ model_id: sf.model_id, trials: trials[i], mentions: s.mentions[i] })),
    total: { trials: trials.reduce((a, c) => a + c, 0), mentions: s.mentions.reduce((a, c) => a + c, 0) } });
  const rows = stats.slice(0, limit).map((s) => row(s, pins.some((p) => p === s.b.slug || p === idOf(s.b.slug))));
  for (const p of pins) {
    if (rows.some((r) => r.slug === p || r.id === p)) continue;
    const s = stats.find((x) => x.b.slug === p || idOf(x.b.slug) === p);
    if (s) rows.push(row(s, true));
  }
  return { meta: meta(), category: catNode(key), window: { from_week: WEEKS[latest - 3], to_week: WEEKS[latest] },
    surfaces: SURFACES.map((s) => ({ model_id: s.model_id, name: s.name, role: 'scored', weight: s.weight })), rows };
}

function citations(key, params) {
  const { cat, events } = SIM[key];
  const ev = events.filter((e) => e.w === latest);
  const limit = Math.min(Number(params.limit) || 20, 50);
  const answersBy = SURFACES.map((s, si) => {
    const es = ev.filter((e) => e.s === si);
    return { model_id: s.model_id, asked: es.length, answers: es.filter((e) => e.status === 'ok').length, cited_answers: es.filter((e) => e.cites.length).length };
  });
  const allDomains = {};
  for (const e of ev) for (const d of e.cites) (allDomains[d] ??= []).push(e);
  const typeOf = (d) => cat.domains.find((x) => x[0] === d)?.[1] ?? 'other';
  const byModel = (es) => SURFACES.map((s, si) => {
    const x = es.filter((e) => e.s === si);
    return { model_id: s.model_id, responses: x.length, questions: new Set(x.map((e) => e.q)).size, answers: answersBy[si].answers };
  });
  const domains = Object.entries(allDomains).map(([d, es]) => ({ domain: d, type: typeOf(d), responses: es.length,
    questions: new Set(es.map((e) => e.q)).size, models: new Set(es.map((e) => e.s)).size, by_model: byModel(es), urls: [] }))
    .sort((a, b) => b.responses - a.responses);
  const types = ['portal', 'social', 'community', 'directory', 'shopping', 'media', 'reference', 'public', 'other'].map((t) => ({
    type: t, by_model: byModel(ev.filter((e) => e.cites.some((d) => typeOf(d) === t))),
  }));
  return { meta: meta(), category: catNode(key), week_start: WEEKS[latest], weeks: [...WEEKS].reverse(), answers: answersBy, types, domains: domains.slice(0, limit) };
}

function answerText(cat, q, ents) {
  if (!ents.length) return `"${q.text}"라는 질문에 특정 업체를 꼽기는 어렵습니다. 후기와 위치, 가격을 비교해 직접 골라 보시는 것을 권합니다.`;
  const lines = ents.map((slug, i) => { const b = cat.brands.find((x) => x.slug === slug); return `${i + 1}. ${b.name}: ${b.tag}.`; });
  return `"${q.text}"에 맞는 곳을 정리했어요.\n\n${lines.join('\n')}\n\n${cat.closing}`;
}

function questionResults(slug) {
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    const qi = cat.questions.findIndex((q) => q.slug === slug);
    if (qi < 0) continue;
    const q = cat.questions[qi];
    const ev = SIM[key].events.filter((e) => e.q === qi && e.w === latest);
    const named = new Set(ev.flatMap((e) => e.ents));
    return {
      question: { id: `sample-q-${slug}`, slug, text: q.text, status: 'active', replaced_by: null, region_id: null, intent: q.intent, topic: q.topic, categories: [key] },
      week_start: WEEKS[latest], methodology_version: METHOD, models: SURFACES,
      responses: ev.map((e) => ({
        model_id: SURFACES[e.s].model_id, measured_at: '2026-12-20T03:00:00.000Z', week_start: WEEKS[latest], route: 'direct', search_location: null,
        response_text: e.status === 'ok' ? answerText(cat, q, e.ents) : '', status: e.status,
        entities: e.ents.map((s, i) => ({ id: idOf(s), slug: s, name: cat.brands.find((b) => b.slug === s).name, rank: i + 1, role: 'answer' })),
        citations: e.cites.map((d) => ({ url: `https://${d}/`, domain: d, title: d, type: cat.domains.find((x) => x[0] === d)?.[1] ?? 'other' })),
      })),
      cells_4w: { from_week: WEEKS[latest - 3], to_week: WEEKS[latest], cells: [...named].flatMap((s) => questionModels(key, qi, s, latest).map((m) => ({ ...m, entity_id: idOf(s) }))) },
      entities: [...named].map((s) => ({ id: idOf(s), slug: s, name: cat.brands.find((b) => b.slug === s).name })),
      meta: meta(),
    };
  }
  return null;
}

function categories() {
  const list = [];
  for (const key of Object.keys(CATEGORIES)) {
    const r = rankings(key, { limit: 3 });
    const c = CATEGORIES[key];
    list.push({ ...catNode(key), questions: c.questions.length, regional_questions: 0, brands: r.total,
      leaders: r.rankings.map((x) => ({ id: x.id, slug: x.slug, name: x.name, score: x.score })) });
  }
  return { meta: meta(), total: list.length, categories: list };
}

function categoryHistory(key, params) {
  const top = Math.min(Number(params.top) || 10, 20);
  const per = WEEKS.map((w, wi) => windowStats(key, wi));
  const cur = per[latest].stats;
  const want = new Set(cur.slice(0, top).map((s) => s.b.slug));
  const pin = params.entity && findBrand(params.entity);
  if (pin && pin.key === key) want.add(pin.b.slug);
  const brands = CATEGORIES[key].brands.filter((b) => want.has(b.slug));
  return {
    meta: { ...meta(), week_start: WEEKS[latest] }, category: catNode(key),
    weeks: WEEKS.map((w) => ({ week_start: w, methodology_version: METHOD })),
    entities: brands.map((b) => ({ id: idOf(b.slug), slug: b.slug, name: b.name, current_rank: cur.find((s) => s.b === b)?.rank ?? null })),
    points: per.flatMap((p, wi) => p.stats.filter((s) => want.has(s.b.slug)).map((s) => ({ week_start: WEEKS[wi], entity_id: idOf(s.b.slug), rank: s.rank, score: s.score }))),
  };
}

function entityHistory(id) {
  const f = findBrand(id);
  if (!f) return null;
  const pts = WEEKS.map((w, wi) => { const p = windowStats(f.key, wi); const s = p.stats.find((x) => x.b === f.b); return { week_start: w, methodology_version: METHOD, rank: s?.rank ?? null, total: p.stats.length }; });
  return { meta: { ...meta(), week_start: WEEKS[latest] }, entity: { id: idOf(f.b.slug), slug: f.b.slug, name: f.b.name }, categories: [{ category: catNode(f.key), points: pts }] };
}

export const SAMPLE_WEEKLY = Object.keys(CATEGORIES);

const notFound = (what) => ({ status: 404, body: { error: `No such ${what} in the sample data.`, code: 'NOT_FOUND' } });

/** Answer a GenRank API path with sample data: { status, body }. */
export function mockFetch(path, params = {}) {
  let m;
  if (path === '/entities/search') {
    if (!params.q && !params.domain) return { status: 400, body: { error: 'q or domain is required', code: 'VALIDATION_ERROR' } };
    return { status: 200, body: search(params) };
  }
  if ((m = path.match(/^\/entities\/([^/]+)\/overview$/))) { const o = overview(decodeURIComponent(m[1])); return o ? { status: 200, body: o } : notFound('entity'); }
  if ((m = path.match(/^\/entities\/([^/]+)\/history$/))) { const h = entityHistory(decodeURIComponent(m[1])); return h ? { status: 200, body: h } : notFound('entity'); }
  if (path === '/categories') return { status: 200, body: categories() };
  if ((m = path.match(/^\/categories\/([^/]+)\/(rankings|matrix|citations|history)$/))) {
    const key = decodeURIComponent(m[1]);
    const leaf = CATEGORIES[key] ? key : Object.keys(CATEGORIES).find((k) => CATEGORIES[k].parent.key === key);
    if (!leaf) return notFound('category');
    const fn = { rankings, matrix, citations, history: categoryHistory }[m[2]];
    const body = fn(leaf, params);
    if (leaf !== key) body.category = parentNode(leaf);
    return { status: 200, body };
  }
  if ((m = path.match(/^\/questions\/([^/]+)\/results$/))) { const r = questionResults(decodeURIComponent(m[1])); return r ? { status: 200, body: r } : notFound('question'); }
  return notFound('route');
}

export const SAMPLE_FEATURED = [
  { id: idOf('saebom-dental'), name: '새봄치과', category: '치과' },
  { id: idOf('cafe-owol'), name: '카페 오월', category: '카페' },
  { id: idOf('hayan-i-dental'), name: '하얀이치과', category: '치과' },
];
