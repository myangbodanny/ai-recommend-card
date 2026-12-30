// Pure functions that turn GenRank.com API responses into a diagnosis.
// Shared by the browser (app.js) and the tests (node --test).
// Counts, ranks and scores are GenRank.com's; rates, verdicts and to-dos are computed here.

export const rate = (m, t) => (t ? m / t : null);
export const pct = (x) => (x === null || x === undefined || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);
/** inclusion_rate_4w as 0–1 (accepts a 0–100 value defensively). */
export const unitRate = (x) => (x === null || x === undefined ? null : x > 1 ? x / 100 : x);

function hasBatchim(word) {
  const ch = String(word).trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch);
  return /[lmnr]$/i.test(ch);
}
/** Korean particle: josa('새봄치과', '은', '는') → '새봄치과는'. */
export const josa = (word, withB, withoutB) => `${word}${hasBatchim(word) ? withB : withoutB}`;

/** Service names people know, from the provider's model id; falls back to the API's own name. */
const SERVICE = [
  [/naver-ai-overview|naver-ai-briefing/, '네이버 AI 브리핑'], [/naver-ai-mode|naver-ai-tab/, '네이버 AI 탭'],
  [/google-ai-overview/, 'Google AI 개요'], [/google-ai-mode/, 'Google AI 모드'], [/bing-copilot|copilot/, 'Copilot'],
  [/^openai\//, 'ChatGPT'], [/^anthropic\//, 'Claude'], [/^google\/gemini/, 'Gemini'], [/^perplexity\//, 'Perplexity'],
];
export function serviceName(modelId = '', name = '') {
  const hit = SERVICE.find(([re]) => re.test(modelId));
  return hit ? hit[1] : name || modelId.split('/').pop();
}
/** Weight as 0–1 (the API sends 0–100; sample data 0–1). */
export const unitWeight = (w) => (w === null || w === undefined ? null : w > 1 ? w / 100 : w);

/** Per-surface comparison of the brand against the category leader (or runner-up when the brand leads). */
export function surfaceRows(matrix, entityId) {
  if (!matrix?.rows?.length || !matrix.surfaces?.length) return [];
  const me = matrix.rows.find((r) => r.id === entityId) || matrix.rows.find((r) => r.pinned);
  if (!me) return [];
  const ranked = matrix.rows.filter((r) => r.rank).sort((a, b) => a.rank - b.rank);
  const rival = ranked.find((r) => r.id !== me.id) || null;
  return matrix.surfaces.map((s, i) => {
    const cell = me.cells.find((c) => c.model_id === s.model_id) || me.cells[i] || { trials: 0, mentions: 0 };
    const rc = rival ? rival.cells.find((c) => c.model_id === s.model_id) || rival.cells[i] : null;
    const avgM = ranked.reduce((a, r) => a + ((r.cells.find((c) => c.model_id === s.model_id) || {}).mentions || 0), 0) / (ranked.length || 1);
    return {
      model_id: s.model_id, name: serviceName(s.model_id, s.name), model: s.name, weight: unitWeight(s.weight), role: s.role,
      trials: cell.trials, mentions: cell.mentions, rate: rate(cell.mentions, cell.trials),
      rival: rc ? { name: rival.name, rank: rival.rank, mentions: rc.mentions, rate: rate(rc.mentions, rc.trials) } : null,
      avgRate: rate(avgM, cell.trials),
    };
  });
}

const joinNames = (names) => (names.length <= 2 ? names.join('·') : `${names.slice(0, 2).join('·')} 외 ${names.length - 2}곳`);

/** One-sentence conclusion for the top of the report. */
export function verdict(rows, name) {
  const valid = rows.filter((r) => r.trials > 0);
  if (!valid.length) return { tone: 'info', text: `${josa(name, '은', '는')} 아직 이 업종 AI 답변 데이터가 충분하지 않아요` };
  const zero = valid.filter((r) => r.mentions === 0);
  const strong = valid.filter((r) => r.rate >= 0.5).sort((a, b) => b.rate - a.rate);
  if (zero.length === valid.length) return { tone: 'crit', text: `${valid.length}개 AI 모두 최근 4주간 ${josa(name, '을', '를')} 한 번도 추천하지 않았어요` };
  if (zero.length) {
    const good = (strong.length ? strong : [...valid].sort((a, b) => b.rate - a.rate).slice(0, 1)).map((r) => r.name);
    const goodLabel = good.length > 2 ? `${good.length}개 AI` : joinNames(good);
    return { tone: 'warn', text: `${josa(goodLabel, '은', '는')} ${josa(name, '을', '를')} 추천하지만, ${josa(joinNames(zero.map((r) => r.name)), '은', '는')} 한 번도 언급하지 않았어요` };
  }
  const sorted = [...valid].sort((a, b) => b.rate - a.rate);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  if (worst.rate < best.rate / 2) return { tone: 'warn', text: `${best.name}에선 ${pct(best.rate)} 추천받지만 ${worst.name}에선 ${pct(worst.rate)}에 그쳐요` };
  if (worst.rate >= 0.5) return { tone: 'good', text: `${valid.length}개 AI 모두 ${josa(name, '을', '를')} 절반 이상 추천하고 있어요` };
  return { tone: 'info', text: `${valid.length}개 AI가 고르게 언급하지만, 아직 답변 절반 이상에 들지는 못해요` };
}

/** The ranking neighbourhood: the entity row, the one above and the gap to it. */
export function neighbours(rankings, entityId) {
  const rows = rankings?.rankings || [];
  const i = rows.findIndex((r) => r.id === entityId);
  if (i < 0) return { me: null, above: null, gap: null };
  const me = rows[i];
  const above = i > 0 ? rows[i - 1] : null;
  return { me, above, gap: above ? +(above.score - me.score).toFixed(2) : null };
}

export const rankChange = (r) => {
  if (r.previous_rank === null || r.previous_rank === undefined) return { label: '신규', dir: 'new' };
  const d = r.previous_rank - r.rank;
  if (d > 0) return { label: `▲${d}`, dir: 'up' };
  if (d < 0) return { label: `▼${-d}`, dir: 'down' };
  return { label: '—', dir: 'same' };
};

/**
 * Domains the category's answers cite, with the share of answers citing each:
 * category-wide (latest week) vs answers that named the brand (4-week window).
 * Shares are computed here from GenRank.com counts, so the two windows compare fairly.
 */
export function sourceTable(citations, ourSources, ourAnswers) {
  const ours = new Map((ourSources || []).map((s) => [s.domain, s]));
  const catAnswers = (citations?.answers || []).reduce((a, x) => a + (x.answers || 0), 0);
  return (citations?.domains || []).map((d) => {
    const o = ours.get(d.domain)?.answers || 0;
    const catShare = rate(d.responses, catAnswers);
    const ourShare = rate(o, ourAnswers);
    const status = d.type === 'other' ? 'info' : o === 0 ? 'none' : catShare !== null && ourShare !== null && ourShare < catShare / 2 ? 'low' : 'ok';
    return { domain: d.domain, type: d.type, responses: d.responses, models: d.models, byModel: d.by_model || [], urls: d.urls || [], ours: o, catShare, ourShare, status };
  });
}

/** Top domains a given surface cites in this category's answers. */
export function topDomainsFor(citations, modelId, n = 3) {
  return (citations?.domains || [])
    .map((d) => ({ domain: d.domain, type: d.type, responses: (d.by_model || []).find((b) => b.model_id === modelId)?.responses || 0 }))
    .filter((d) => d.responses > 0 && d.type !== 'other')
    .sort((a, b) => b.responses - a.responses)
    .slice(0, n);
}

export const TYPE_KO = { portal: '포털', social: '소셜', community: '커뮤니티', directory: '지도·목록', shopping: '쇼핑', media: '언론', reference: '백과', public: '공공', other: '기타' };

/**
 * Category a question belongs to, read from its slug. GenRank.com slugs start with the category key minus its
 * top level (products-food-coffee → "food-coffee-…" or "coffee-…", places-cafes → "cafes-…"). The longest match
 * among the brand's categories and their parents wins; null when nothing matches.
 */
export function questionCategory(slug, keys) {
  const cands = new Set();
  for (const k of keys || []) { const seg = String(k).split('-'); for (let n = seg.length; n >= 2; n--) cands.add(seg.slice(0, n).join('-')); }
  let best = null, bestLen = 0;
  for (const k of cands) {
    const seg = k.split('-');
    for (let i = 1; i < seg.length; i++) {
      const suf = seg.slice(i).join('-');
      if (String(slug || '').startsWith(`${suf}-`) && suf.length > bestLen) { best = k; bestLen = suf.length; }
    }
  }
  return best;
}
const related = (a, b) => a === b || b.startsWith(`${a}-`) || a.startsWith(`${b}-`);

/**
 * Questions that fit the category on screen (same category, a parent or a child). A coffee brand also measured
 * in "이동통신" keeps its coffee questions and drops "통신사 멤버십…". No focus → nothing is dropped.
 */
export function questionsFor(questions, focusKey, categories) {
  const all = (questions || []).filter((q) => q.status !== 'retired');
  if (!focusKey) return { kept: all, dropped: [], otherCats: [] };
  const keys = [focusKey, ...(categories || []).map((c) => c.key)];
  const kept = [], dropped = [];
  for (const q of all) { const k = questionCategory(q.slug, keys); if (k && related(k, focusKey)) kept.push(q); else dropped.push({ ...q, category: k }); }
  // the other categories those questions belong to, most questions first (for "다른 업종(…) 질문 n개")
  const count = new Map();
  for (const q of dropped) if (q.category) count.set(q.category, (count.get(q.category) || 0) + 1);
  const otherCats = [...count].sort((x, y) => y[1] - x[1]).map(([key]) => (categories || []).find((c) => c.key === key)).filter(Boolean);
  return { kept, dropped, otherCats };
}

/** Up to four concrete to-dos, each backed by a number from the data. */
export function actions({ name, rows, sources, questions, site, neighbour, split }) {
  const out = [];
  const valid = rows.filter((r) => r.trials > 0);
  const weakest = [...valid].sort((a, b) => (a.rate - (a.rival?.rate ?? 0)) - (b.rate - (b.rival?.rate ?? 0)))[0];
  if (weakest && (weakest.rate < 0.5 || weakest.mentions === 0)) {
    out.push({
      kind: 'surface',
      title: `${weakest.name}에서 존재감 만들기`,
      why: `최근 4주 ${weakest.trials}번의 답변 중 ${weakest.mentions}번 언급${weakest.rival ? ` (${weakest.rival.rank}위 ${josa(weakest.rival.name, "은", "는")} ${weakest.rival.mentions}번)` : ''}`,
      model_id: weakest.model_id,
    });
  }
  const gaps = sources.filter((s) => (s.status === 'none' || s.status === 'low') && s.catShare >= 0.05).sort((a, b) => (b.catShare - (b.ourShare ?? 0)) - (a.catShare - (a.ourShare ?? 0)));
  if (gaps[0]) {
    const g = gaps[0];
    out.push({
      kind: 'source',
      title: `${g.domain}에 ${name} 정보 늘리기`,
      why: `이 업종 AI 답변의 ${pct(g.catShare)}가 이 사이트를 인용하는데, ${josa(name, '이', '가')} 나온 답변에선 ${g.ours === 0 ? '한 번도 인용되지 않았어요' : `${pct(g.ourShare)}에 그쳐요`}`,
      domain: g.domain,
    });
  }
  const weakQ = [...(questions || [])].filter((q) => q.status !== 'retired').sort((a, b) => unitRate(a.inclusion_rate_4w) - unitRate(b.inclusion_rate_4w))[0];
  if (split) {
    // a question one AI already answers with us: worth looking at first (not a forecast)
    out.push({
      kind: 'question',
      title: `“${split.text}”에서 ${aiNames(split.silent)} 잡기`,
      why: `같은 질문에 ${josa(split.say[0].name, '은', '는')} ${split.say[0].trials}번 중 ${split.say[0].mentions}번 ${josa(name, '을', '를')} 말했는데, ${josa(aiNames(split.silent), '은', '는')} 0번이에요. 말한 AI의 답변 근거를 다른 AI도 보는 곳에 올리세요`,
      slug: split.slug,
    });
  } else if (weakQ && unitRate(weakQ.inclusion_rate_4w) < 0.5) {
    out.push({
      kind: 'question',
      title: `“${weakQ.text}” 질문 공략하기`,
      why: `이 질문의 AI 답변 중 ${pct(unitRate(weakQ.inclusion_rate_4w))}에만 등장해요. AI가 대신 누구를 추천했는지 확인하세요`,
      slug: weakQ.slug,
    });
  }
  if (site && site.cited_answers === 0) {
    out.push({ kind: 'site', title: `공식 사이트(${site.host})가 인용되도록 만들기`, why: `${josa(name, "이", "가")} 나온 최근 4주 답변에서 공식 사이트(${site.host})는 한 번도 출처로 쓰이지 않았어요` });
  } else if (!site && neighbour?.me) {
    out.push({ kind: 'site', title: '공식 웹사이트 연결하기', why: 'GenRank.com 인덱스에 이 브랜드의 웹사이트가 등록돼 있지 않아요. AI가 인용할 공식 출처가 없는 상태예요' });
  }
  if (out.length < 4 && neighbour?.above && neighbour.gap !== null) {
    out.push({ kind: 'rival', title: `${neighbour.above.rank}위 ${neighbour.above.name} 따라잡기`, why: `GenRank.com 점수 차이 ${neighbour.gap}점. 위 할 일로 언급이 늘면 좁힐 수 있어요` });
  }
  return out.slice(0, 4);
}

/** Escape text, then mark brand names and bold **…** in an AI answer. */
export function highlightAnswer(text, names) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let html = esc(text || '');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const uniq = [...new Set((names || []).filter((n) => n && n.length >= 2))].sort((a, b) => b.length - a.length);
  if (uniq.length) {
    const re = new RegExp(`(${uniq.map((n) => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
    html = html.replace(re, '<mark>$1</mark>');
  }
  return html;
}

/** Plain-text summary for sharing. */
export function shareText({ name, category, rank, total, verdictText, url, week, invite }) {
  return [`[AI 추천 성적표] ${name}`, verdictText, rank ? `${category} ${total}곳 중 ${rank}위 (${week} 주간판)` : null, url, invite ? `우리 브랜드도 무료로 진단해 보기 → ${invite}` : null, '출처: GenRank.com (Source: GenRank.com)'].filter(Boolean).join('\n');
}

/** A vs B per surface from a matrix with both pinned. */
export function vsRows(matrix, aId, bId) {
  if (!matrix?.rows?.length) return [];
  const A = matrix.rows.find((r) => r.id === aId), B = matrix.rows.find((r) => r.id === bId);
  if (!A || !B) return [];
  return (matrix.surfaces || []).map((s, i) => {
    const ca = A.cells.find((c) => c.model_id === s.model_id) || A.cells[i];
    const cb = B.cells.find((c) => c.model_id === s.model_id) || B.cells[i];
    return { model_id: s.model_id, name: serviceName(s.model_id, s.name), trials: ca?.trials || 0,
      am: ca?.mentions || 0, bm: cb?.mentions || 0, a: rate(ca?.mentions || 0, ca?.trials || 0), b: rate(cb?.mentions || 0, cb?.trials || 0) };
  });
}

/** Headline for a head-to-head. */
export function vsVerdict(rows, aName, bName) {
  const valid = rows.filter((r) => r.trials > 0);
  if (!valid.length) return { text: `${aName}와 ${bName}를 비교할 AI 데이터가 아직 없어요`, aw: 0, bw: 0, tie: 0 };
  const aw = valid.filter((r) => r.a > r.b).length, bw = valid.filter((r) => r.b > r.a).length, tie = valid.length - aw - bw;
  const lead = aw === bw ? null : aw > bw ? aName : bName;
  const text = lead
    ? `AI ${valid.length}곳 중 ${Math.max(aw, bw)}곳이 ${josa(lead, '을', '를')} 더 자주 추천해요`
    : `AI ${valid.length}곳이 ${aName}와 ${bName}를 비슷하게 추천해요`;
  return { text, aw, bw, tie };
}

/** Rank change over the history window: first and last measured rank. */
export function rankJourney(points) {
  const v = (points || []).filter((p) => p.rank != null);
  if (v.length < 2) return null;
  const first = v[0], last = v[v.length - 1];
  return { from: first.rank, to: last.rank, fromWeek: first.week, toWeek: last.week, weeks: v.length, best: Math.min(...v.map((p) => p.rank)) };
}

/** Climbers, fallers and new entries across ranking boards. */
export function movers(boards, n = 6) {
  const all = [];
  for (const b of boards || []) {
    if (!b?.rankings) continue;
    for (const r of b.rankings) all.push({ ...r, category: b.category, delta: r.previous_rank == null ? null : r.previous_rank - r.rank });
  }
  return {
    up: all.filter((x) => x.delta > 0).sort((a, b) => b.delta - a.delta || a.rank - b.rank).slice(0, n),
    down: all.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta || a.rank - b.rank).slice(0, n),
    fresh: all.filter((x) => x.delta === null).sort((a, b) => a.rank - b.rank).slice(0, n),
  };
}

/**
 * Brands the AIs named instead of us: for each other brand in the matrix, per AI, how many more
 * times it was mentioned than we were (scaled to our trial count), summed. Top n by that total.
 */
export function insteadOfUs(matrix, entityId, n = 3) {
  if (!matrix?.rows?.length || !matrix.surfaces?.length) return [];
  const me = matrix.rows.find((r) => r.id === entityId) || matrix.rows.find((r) => r.pinned);
  if (!me) return [];
  const cellOf = (row, s, i) => row.cells.find((c) => c.model_id === s.model_id) || row.cells[i] || { trials: 0, mentions: 0 };
  return matrix.rows.filter((r) => r.id !== me.id).map((r) => {
    const per = matrix.surfaces.map((s, i) => {
      const a = cellOf(me, s, i), b = cellOf(r, s, i);
      const ra = rate(a.mentions, a.trials) ?? 0, rb = rate(b.mentions, b.trials);
      const extra = rb === null ? 0 : Math.max(0, Math.round((rb - ra) * (a.trials || b.trials)));
      return { model_id: s.model_id, name: serviceName(s.model_id, s.name), us: ra, them: rb, extra };
    });
    const ahead = per.filter((p) => p.extra > 0);
    const top = ahead.slice().sort((x, y) => y.them - y.us - (x.them - x.us))[0] || null;
    return { id: r.id, name: r.name, rank: r.rank, extra: ahead.reduce((t, p) => t + p.extra, 0), aheadOn: ahead.length, of: per.length, top };
  }).filter((x) => x.extra > 0).sort((a, b) => b.extra - a.extra || (a.rank || 1e9) - (b.rank || 1e9)).slice(0, n);
}

/** Page title/description for a report — shared by the browser (setMeta) and the server (link previews). */
export function reportMeta(r, id) {
  const ov = r?.overview, ent = ov?.entity;
  if (!ent) return null;
  const name = ent.name, focus = (ov.categories || []).find((c) => c.key === r.focus);
  const rows = surfaceRows(r.matrix, ent.id || id);
  const v = rows.length ? verdict(rows, name).text : focus ? `${josa(name, '은', '는')} ${focus.name_ko} ${focus.total}곳 중 ${focus.rank}위예요` : `${josa(name, '은', '는')} 아직 순위가 매겨진 업종이 없어요`;
  return { title: `${name} AI 추천 성적`, desc: `${name}${focus ? ` · ${focus.name_ko} ${focus.rank}위` : ''}: ${v}. ChatGPT·Gemini·Claude·네이버 AI별 추천 비율과 할 일. 출처: GenRank.com` };
}

export function vsMeta(r) {
  const A = r?.a?.entity, B = r?.b?.entity;
  if (!A || !B) return null;
  const vv = vsVerdict(vsRows(r.matrix, A.id, B.id), A.name, B.name);
  return { title: `${A.name} vs ${B.name} AI 추천 맞대결`, desc: `${vv.text}. AI별·질문별·인용 출처별 비교. 출처: GenRank.com` };
}

/** "If 10 customers asked an AI": overall mention rate (all AIs pooled) for us and the most-named other brand, as people out of 10. */
export function outOfTen(matrix, entityId) {
  if (!matrix?.rows?.length || !matrix.surfaces?.length) return null;
  const me = matrix.rows.find((r) => r.id === entityId) || matrix.rows.find((r) => r.pinned);
  if (!me) return null;
  const pooled = (row) => {
    const t = row.cells.reduce((a, c) => a + (c.trials || 0), 0), m = row.cells.reduce((a, c) => a + (c.mentions || 0), 0);
    const r = rate(m, t);
    return { id: row.id, name: row.name, rank: row.rank, trials: t, mentions: m, rate: r, of10: r === null ? null : Math.round(r * 10) };
  };
  const us = pooled(me);
  if (!us.trials) return null;
  const top = matrix.rows.filter((r) => r.id !== me.id).map(pooled).filter((x) => x.rate !== null)
    .sort((a, b) => b.rate - a.rate || (a.rank || 1e9) - (b.rank || 1e9))[0] || null;
  return { us, top, ais: matrix.surfaces.length };
}

/** Head-to-head version of outOfTen: both brands' pooled mention rate as people out of 10. Null unless both were measured. */
export function vsOutOfTen(matrix, aId, bId) {
  const rows = vsRows(matrix, aId, bId);
  if (!rows.length) return null;
  const side = (k) => {
    const t = rows.reduce((s, r) => s + r.trials, 0), m = rows.reduce((s, r) => s + r[k], 0), r = rate(m, t);
    return r === null ? null : { rate: r, of10: Math.round(r * 10) };
  };
  const a = side('am'), b = side('bm');
  return a && b ? { a, b } : null;
}

/** Basis line under the 10-customers card: the pooled count it was rounded from. */
export const tenBasis = (t) => `최근 4주 AI ${t.ais}곳 답변 ${t.us.trials.toLocaleString('ko-KR')}번 중 ${t.us.mentions.toLocaleString('ko-KR')}번(${pct(t.us.rate)}) → 10명 중 ${t.us.of10 ?? 0}명(반올림) · 앱 계산`;

/** Weekly board subtitle: say when only the top few of a longer ranking are listed. */
export const boardCount = (total, shown) => (total > shown ? `${total.toLocaleString('ko-KR')}곳 중 상위 ${shown}곳` : `${(total ?? shown).toLocaleString('ko-KR')}곳`);

/** App screens; anything else is the not-found screen. */
export const knownRoute = (parts) => !parts.length || ['search', 'b', 'vs', 'weekly'].includes(parts[0]);

/** "다른 업종(카페 및 베이커리·이동통신 등) 질문 5개" — names the categories instead of calling the questions unrelated. */
export function droppedLabel(qs) {
  const names = qs.otherCats.slice(0, 2).map((c) => c.name_ko);
  return `다른 업종${names.length ? `(${names.join('·')}${qs.otherCats.length > 2 ? ' 등' : ''})` : ''} 질문 ${qs.dropped.length}개`;
}

/**
 * Questions the AIs disagree on: at least one AI names us in half or more of its answers to the question, another
 * never does (each AI asked at least twice). Worth a look first — one AI already names us there (small samples, about 4 per AI, so
 * not a forecast) — and GenRank.com shows the numbers only question by question, not as "who says us and who doesn't".
 * Order: most silent AIs, then the strongest "says us" rate, then more AIs saying us, then the given order.
 */
export function splitQuestions(questions, surfaces, n = 3) {
  const names = new Map((surfaces || []).map((s) => [s.model_id, serviceName(s.model_id, s.name)]));
  const known = (id) => (names.size ? names.has(id) : true);
  const order = (id) => { const i = (surfaces || []).findIndex((s) => s.model_id === id); return i < 0 ? 1e9 : i; };
  return (questions || []).filter((q) => q.status !== 'retired').map((q, i) => {
    const ms = (q.models || []).filter((m) => known(m.model_id) && m.trials >= 2)
      .map((m) => ({ model_id: m.model_id, name: names.get(m.model_id) || serviceName(m.model_id), mentions: m.mentions, trials: m.trials, rate: m.mentions / m.trials }));
    const say = ms.filter((m) => m.rate >= 0.5).sort((a, b) => b.rate - a.rate || order(a.model_id) - order(b.model_id));
    const silent = ms.filter((m) => m.mentions === 0).sort((a, b) => order(a.model_id) - order(b.model_id));
    return { slug: q.slug, text: q.text, say, silent, i };
  }).filter((x) => x.say.length && x.silent.length)
    .sort((a, b) => b.silent.length - a.silent.length || b.say[0].rate - a.say[0].rate || b.say.length - a.say.length || a.i - b.i)
    .slice(0, n);
}

/** "Claude·Gemini" / "Claude·Gemini 외 2곳" */
export const aiNames = (list, max = 2) => `${list.slice(0, max).map((m) => m.name).join('·')}${list.length > max ? ` 외 ${list.length - max}곳` : ''}`;

/** One sentence for a split question: "Claude·Gemini는 스타벅스를 말하는데 ChatGPT 외 2곳은 한 번도 말하지 않았어요" */
export function splitSentence(x, brand) {
  const s = aiNames(x.say), z = aiNames(x.silent);
  return `${josa(s, '은', '는')} ${josa(brand, '을', '를')} 말하는데 ${josa(z, '은', '는')} 한 번도 말하지 않았어요`;
}
