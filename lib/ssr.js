// Server-rendered body for /b/<id> and /vs/<a>/<b>: the conclusion, key numbers, AI-by-AI table and to-dos as plain
// HTML inside <main>, so a crawler that doesn't run JS still reads the report. Built only from data that is already
// cached (lib/og.js renderPage); the browser replaces it with the full app screen on load.
import {
  surfaceRows, verdict, neighbours, outOfTen, insteadOfUs, questionsFor, actions, sourceTable, vsRows, vsVerdict, vsOutOfTen, splitQuestions, splitSentence, pct, unitRate, josa,
} from '../public/insights.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => (n === null || n === undefined || Number.isNaN(+n) ? '–' : Number(n).toLocaleString('ko-KR'));
const stat = (label, value, note) => `<div class="stat"><div class="label">${esc(label)}</div><div class="value">${value}</div><div class="note">${esc(note)}</div></div>`;
const source = '<p class="hint">출처: <a href="https://www.genrank.com" rel="noopener">GenRank.com</a> · 비율·판정 문장·할 일은 이 앱이 GenRank.com 값으로 계산했어요.</p>';

export function reportBody(r, id) {
  const ov = r?.overview, ent = ov?.entity;
  if (!ent) return '';
  const name = ent.name, eid = ent.id || id;
  const focus = (ov.categories || []).find((c) => c.key === r.focus);
  const rows = surfaceRows(r.matrix, eid);
  const v = rows.length ? verdict(rows, name).text : focus ? `${josa(name, '은', '는')} ${focus.name_ko} ${focus.total}곳 중 ${focus.rank}위예요` : `${josa(name, '은', '는')} 아직 순위가 매겨진 업종이 없어요`;
  const week = r.rankings?.week_start || ov.runs?.[0]?.week_start || '';
  const summary = ent.score_summary || {};
  const nb = neighbours(r.rankings, eid);
  const ten = outOfTen(r.matrix, eid);
  const instead = insteadOfUs(r.matrix, eid);
  const qs = questionsFor(ov.questions, r.focus, ov.categories);
  const splits = rows.length ? splitQuestions(qs.kept, r.matrix?.surfaces) : [];
  const todo = actions({ name, rows, sources: sourceTable(r.citations, ov.sources, summary.mentions_4w), questions: qs.kept, site: ent.site, neighbour: nb, split: splits[0] });
  const cat = focus?.name_ko || '이 업종';
  return `<article class="ssr" aria-labelledby="verdict">
    <section class="r-head">
      <div class="eyebrow"><b>${esc(name)}</b>${focus ? `<span>${esc(focus.name_ko)}</span>` : ''}${week ? `<span>${esc(week)} 주간판</span>` : ''}</div>
      <h1 id="verdict">${esc(v)}</h1>
    </section>
    <section class="stats" aria-label="핵심 숫자">
      ${stat(`${cat} 순위`, focus ? `${focus.rank}<small>위 / ${fmt(focus.total)}곳</small>` : '–', nb.me?.previous_rank ? `지난주 ${nb.me.previous_rank}위` : 'GenRank.com 주간 순위')}
      ${stat('AI 답변 포함률 · 4주', pct(unitRate(summary.inclusion_rate_4w)), `측정된 모든 질문 ${fmt(summary.trials_4w)}번 중 ${fmt(summary.mentions_4w)}번 언급`)}
      ${stat('추천해 준 AI', rows.length ? `${rows.filter((x) => x.mentions > 0).length}<small>/${rows.length}곳</small>` : '–', '최근 4주 한 번 이상 이름을 말한 AI')}
      ${stat('GenRank.com 점수', nb.me ? `${fmt(nb.me.score)}<small>점</small>` : '–', nb.above ? `${nb.above.rank}위 ${nb.above.name}와 ${fmt(nb.gap)}점 차` : nb.me ? '업종 1위' : '순위표에 없음')}
    </section>
    ${ten ? `<section class="card"><h2>손님 10명이 AI에게 물으면</h2>
      <p>“${esc(cat)} 추천해 줘”라고 물은 손님 10명 중 <b>${ten.us.of10 ?? 0}명</b>이 AI 답변에서 ${esc(josa(name, '을', '를'))} 들어요${ten.top ? `. ${esc(josa(ten.top.name, '은', '는'))}${ten.top.rate > ten.us.rate ? '(가장 많이 들리는 곳)' : ''} ${ten.top.of10 ?? 0}명이에요` : ''}.</p>
      <p class="hint">최근 4주 AI ${ten.ais}곳 답변 ${fmt(ten.us.trials)}번 중 ${fmt(ten.us.mentions)}번(${pct(ten.us.rate)}), ${esc(cat)} 질문 기준 · 앱 계산</p></section>` : ''}
    ${splits.length ? `<section class="card"><h2>AI끼리 갈린 질문</h2><ol>${splits.map((x) => `<li>“${esc(x.text)}”: ${esc(splitSentence(x, name))} (${x.say.map((m) => `${esc(m.name)} ${m.mentions}/${m.trials}`).join(', ')})</li>`).join('')}</ol>
      <p class="hint">최근 4주 ${esc(cat)} 질문 · 앱 계산</p></section>` : ''}
    ${rows.length ? `<section class="card"><h2>AI가 ${esc(name)} 대신 꺼낸 이름</h2>
      ${instead.length ? `<ol>${instead.map((x) => `<li><a href="/b/${encodeURIComponent(x.id)}">${esc(x.name)}</a>${x.rank ? ` (${x.rank}위)` : ''}: AI ${x.of}곳 중 ${x.aheadOn}곳에서 앞섬, 더 언급된 횟수 +${x.extra}번${x.top ? ` · 차이가 가장 큰 곳: ${esc(x.top.name)} ${pct(x.top.them)} vs 우리 ${pct(x.top.us)}` : ''}</li>`).join('')}</ol>`
        : `<p>상위 브랜드 중 어느 AI에서도 ${esc(name)}보다 자주 언급된 곳이 없어요.</p>`}</section>
    <section class="card"><h2>AI별 성적</h2>
      <table><caption>최근 4주 ${esc(cat)} 질문에 AI마다 답한 횟수 중 ${esc(name)} 언급 횟수</caption>
        <thead><tr><th scope="col">AI</th><th scope="col">언급 / 답변</th><th scope="col">비율</th></tr></thead>
        <tbody>${rows.map((x) => `<tr><th scope="row">${esc(x.name)}</th><td class="num">${fmt(x.mentions)} / ${fmt(x.trials)}</td><td class="num">${pct(x.rate)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${todo.length ? `<section class="card"><h2>오늘 할 일</h2><ol>${todo.map((a) => `<li><b>${esc(a.title)}</b> — ${esc(a.why)}</li>`).join('')}</ol></section>` : ''}
    ${source}
  </article>`;
}

export function vsBody(r) {
  const A = r?.a?.entity, B = r?.b?.entity;
  if (!A || !B) return '';
  const rows = vsRows(r.matrix, A.id, B.id);
  const vv = vsVerdict(rows, A.name, B.name);
  const t = vsOutOfTen(r.matrix, A.id, B.id);
  const catOf = (side) => (side?.categories || []).find((c) => c.key === r.focus);
  const ca = catOf(r.a), cb = catOf(r.b), cat = ca?.name_ko || '이 업종';
  return `<article class="ssr" aria-labelledby="vs-verdict">
    <section class="r-head">
      <div class="eyebrow"><span>AI 추천 맞대결</span><span>${esc(cat)}</span><span>최근 4주</span></div>
      <h1 id="vs-verdict">${esc(vv.text)}</h1>
    </section>
    <section class="stats" aria-label="핵심 숫자">
      ${stat(A.name, `${vv.aw}<small> AI 우세</small>`, ca?.rank ? `${cat} ${ca.rank}위 / ${fmt(ca.total)}곳` : cat)}
      ${stat(B.name, `${vv.bw}<small> AI 우세</small>`, cb?.rank ? `${cat} ${cb.rank}위 / ${fmt(cb.total)}곳` : cat)}
    </section>
    ${t ? `<section class="card"><h2>손님 10명이 AI에게 물으면</h2><p>${esc(A.name)} <b>${t.a.of10}명</b>(${pct(t.a.rate)}) · ${esc(B.name)} <b>${t.b.of10}명</b>(${pct(t.b.rate)}) · ${esc(cat)} 질문 기준, 앱 계산</p></section>` : ''}
    ${rows.length ? `<section class="card"><h2>AI별 언급률</h2>
      <table><caption>최근 4주 ${esc(cat)} 질문에 AI마다 답한 횟수 중 언급 비율</caption>
        <thead><tr><th scope="col">AI</th><th scope="col">${esc(A.name)}</th><th scope="col">${esc(B.name)}</th></tr></thead>
        <tbody>${rows.map((x) => `<tr><th scope="row">${esc(x.name)}</th><td class="num">${pct(x.a)}</td><td class="num">${pct(x.b)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    <p><a href="/b/${encodeURIComponent(A.id)}">${esc(A.name)} 성적표</a> · <a href="/b/${encodeURIComponent(B.id)}">${esc(B.name)} 성적표</a></p>
    ${source}
  </article>`;
}

/** Put a server-rendered body inside <main> (replacing the generic intro). */
export function injectBody(html, body) {
  if (!body) return html;
  return html.replace(/(<main id="main" tabindex="-1">)[\s\S]*?(<\/main>)/, (m, open, close) => `${open}\n    ${body}\n  ${close}`);
}
