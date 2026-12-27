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
  if (worst.rate >= 0.5) return { tone: 'good', text: `${valid.length}개 AI 모두 ${josa(name, '을', '를')} 절반 넘게 추천하고 있어요` };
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

/** Up to four concrete to-dos, each backed by a number from the data. */
export function actions({ name, rows, sources, questions, site, neighbour }) {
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
  if (weakQ && unitRate(weakQ.inclusion_rate_4w) < 0.5) {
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
export function shareText({ name, category, rank, total, verdictText, url, week }) {
  return [`[AI 추천 성적표] ${name}`, verdictText, rank ? `${category} ${total}곳 중 ${rank}위 (${week} 주간판)` : null, url, '출처: GenRank.com (Source: GenRank.com)'].filter(Boolean).join('\n');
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
