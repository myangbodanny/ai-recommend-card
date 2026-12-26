// Small, dependency-free SVG charts. Colors come from CSS variables so light/dark both work.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const md = (w) => (w ? `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}` : '');

/**
 * Rank over time (1 at the top). series: [{ name, color, points: [{ week, rank }], strong }].
 * Strong series get a coloured line and an end label; others are drawn faint for context.
 */
export function rankLines({ weeks, series, height = 280, width = 760, label = '순위 추이' }) {
  const W = width, H = height, L = 40, R = width < 600 ? 110 : 150, T = 16, B = 28;
  const all = series.flatMap((s) => s.points.map((p) => p.rank)).filter((r) => r != null);
  if (!weeks.length || !all.length) return '<p class="empty">추이 데이터가 아직 없어요.</p>';
  // Scale to the highlighted brands (at least the top 10); faint context lines leave the chart below that.
  const strongRanks = series.filter((s) => s.strong).flatMap((s) => s.points.map((p) => p.rank)).filter((r) => r != null);
  const maxRank = Math.min(Math.max(10, ...(strongRanks.length ? strongRanks : all)) + 1, 120);
  const x = (i) => L + (weeks.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (weeks.length - 1));
  const y = (r) => T + ((Math.min(r, maxRank) - 1) * (H - T - B)) / (maxRank - 1);
  const ticks = [1, ...[5, 10, 20, 30, 50, 80, 100].filter((t) => t <= maxRank)];
  const grid = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}위</text>`).join('');
  // Keep x labels at least ~44px apart; the last week always gets a label, so drop the one before it if they would touch.
  const gap = weeks.length > 1 ? (W - L - R) / (weeks.length - 1) : W;
  const every = Math.max(1, Math.ceil(44 / gap), weeks.length > 8 ? 2 : 1);
  const last = weeks.length - 1;
  const xl = weeks.map((w, i) => ((i % every === 0 && (i === last || (last - i) * gap >= 44)) || i === last ? `<text x="${x(i)}" y="${H - 6}" class="tick" text-anchor="middle">${md(w)}</text>` : '')).join('');
  const path = (s) => {
    let d = '', pen = false;
    weeks.forEach((w, i) => {
      const p = s.points.find((q) => q.week === w);
      if (!p || p.rank == null || p.rank > maxRank) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const faint = series.filter((s) => !s.strong);
  const strong = series.filter((s) => s.strong);
  // end labels, nudged apart
  const ends = strong.map((s) => {
    const idx = weeks.map((w) => s.points.find((p) => p.week === w && p.rank != null)).reduce((a, p, i) => (p ? i : a), -1);
    return idx < 0 ? null : { s, i: idx, rank: s.points.find((p) => p.week === weeks[idx]).rank, ty: y(s.points.find((p) => p.week === weeks[idx]).rank) };
  }).filter(Boolean).sort((a, b) => a.ty - b.ty);
  for (let k = 1; k < ends.length; k++) if (ends[k].ty - ends[k - 1].ty < 16) ends[k].ty = ends[k - 1].ty + 16;
  const body = [
    ...faint.map((s) => `<path d="${path(s)}" class="line faint"><title>${esc(s.name)}</title></path>`),
    ...strong.map((s) => `<path d="${path(s)}" class="line" style="stroke:${s.color}"/>` +
      weeks.map((w, i) => { const p = s.points.find((q) => q.week === w); return p && p.rank != null ? `<circle cx="${x(i)}" cy="${y(p.rank)}" r="3.5" style="fill:${s.color}"><title>${esc(s.name)} ${md(w)} ${p.rank}위</title></circle>` : ''; }).join('')),
    ...ends.map((e) => `<text x="${x(e.i) + 10}" y="${e.ty + 4}" class="end" style="fill:${e.s.color}">${esc(e.s.name.length > (W < 600 ? 6 : 9) ? `${e.s.name.slice(0, W < 600 ? 6 : 9)}…` : e.s.name)} ${e.rank}위</text>`),
  ].join('');
  const summary = ends.map((e) => `${e.s.name} ${e.rank}위`).join(', ');
  return `<div class="chart-wrap"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}: 최근 ${esc(summary)}">${grid}${xl}${body}</svg></div>`;
}

/** Two brands per row on a 0–100% track (dumbbell). rows: [{ name, a, b }] with a/b as 0–1 or null. */
export function dumbbell({ rows, aName, bName }) {
  const pc = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
  return `<div class="dumbbell" role="table" aria-label="${esc(aName)}와 ${esc(bName)}의 AI별 언급률">
    ${rows.map((r) => {
      const lo = Math.min(r.a ?? 0, r.b ?? 0) * 100, hi = Math.max(r.a ?? 0, r.b ?? 0) * 100;
      const win = r.a == null || r.b == null || r.a === r.b ? '' : r.a > r.b ? 'a' : 'b';
      return `<div class="db-row" role="row">
        <div class="db-name" role="cell">${esc(r.name)}</div>
        <div class="db-track" role="cell" aria-label="${esc(aName)} ${pc(r.a)}, ${esc(bName)} ${pc(r.b)}">
          <span class="db-span" style="left:${lo}%;width:${hi - lo}%"></span>
          ${r.a != null ? `<span class="db-dot a" style="left:${r.a * 100}%"></span>` : ''}
          ${r.b != null ? `<span class="db-dot b" style="left:${r.b * 100}%"></span>` : ''}
        </div>
        <div class="db-val" role="cell"><b class="${win === 'a' ? 'win-a' : ''}">${pc(r.a)}</b> · <b class="${win === 'b' ? 'win-b' : ''}">${pc(r.b)}</b></div>
      </div>`;
    }).join('')}
  </div>`;
}

/** Tiny sparkline of ranks (inverted). */
export function spark(ranks, { w = 96, h = 28 } = {}) {
  const v = ranks.filter((r) => r != null);
  if (v.length < 2) return '';
  const max = Math.max(...v), min = Math.min(...v);
  const x = (i) => 2 + (i * (w - 4)) / (ranks.length - 1);
  const y = (r) => (max === min ? h / 2 : 3 + ((r - min) * (h - 6)) / (max - min));
  let d = '', pen = false;
  ranks.forEach((r, i) => { if (r == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(r).toFixed(1)}`; pen = true; });
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${d}"/></svg>`;
}

/** History response → { weeks, byEntity: Map(id → [{week, rank, score}]) } */
export function historySeries(history) {
  const weeks = (history?.weeks || []).map((w) => w.week_start);
  const byEntity = new Map();
  for (const p of history?.points || []) {
    if (!byEntity.has(p.entity_id)) byEntity.set(p.entity_id, []);
    byEntity.get(p.entity_id).push({ week: p.week_start, rank: p.rank, score: p.score });
  }
  return { weeks, byEntity };
}
