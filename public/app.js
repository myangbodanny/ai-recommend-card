import {
  surfaceRows, verdict, neighbours, rankChange, sourceTable, topDomainsFor, actions, highlightAnswer,
  shareText, pct, unitRate, josa, TYPE_KO, serviceName,
} from './insights.js';

const $main = document.getElementById('main');
const $banner = document.getElementById('mode-banner');
const $topSearch = document.querySelector('[data-search]');
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('ko-KR') : '–');
const shortDate = (d) => (d ? d.slice(5).replace('-', '/') : '');
const TONE_ICON = { good: '✓', warn: '!', crit: '✕', info: 'ⓘ' };

// ---------- theme ----------
const root = document.documentElement;
const savedTheme = localStorage.getItem('theme');
root.dataset.theme = savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!localStorage.getItem('theme')) root.dataset.theme = e.matches ? 'dark' : 'light';
});
document.getElementById('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
});

// ---------- api ----------
const memo = new Map();
const forceSample = () => sessionStorage.getItem('sample') === '1';
async function api(route, params = {}) {
  const qs = new URLSearchParams(forceSample() ? { ...params, sample: '1' } : params).toString();
  const key = `${route}?${qs}`;
  if (memo.has(key)) return memo.get(key);
  const p = fetch(`/api/${route}?${qs}`).then(async (r) => {
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error || '데이터를 불러오지 못했어요.'), { status: r.status, offerSample: body.offer_sample });
    return body;
  });
  memo.set(key, p);
  p.catch(() => memo.delete(key));
  return p;
}

let MODE = null;
function showMode(mode, stale) {
  const key = `${mode}:${forceSample()}:${!!stale}`;
  if (MODE === key) return;
  MODE = key;
  if (mode === 'sample') {
    $banner.hidden = false;
    $banner.innerHTML = forceSample()
      ? '샘플 데이터로 보는 중이에요(가상의 브랜드, 실제 수치 아님). <button class="linkish" type="button" id="leave-sample">실데이터로 돌아가기</button>'
      : '샘플 데이터로 보는 중이에요. 등장하는 브랜드는 모두 가상이며, 실제 GenRank.com 수치가 아닙니다.';
    document.getElementById('leave-sample')?.addEventListener('click', () => { sessionStorage.removeItem('sample'); memo.clear(); MODE = null; location.hash = '#/'; route(); });
  } else if (stale) {
    $banner.hidden = false;
    $banner.textContent = '지금은 새로 조회하지 못해 이전에 저장된 결과를 보여 드려요.';
  } else {
    $banner.hidden = true;
  }
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('복사했어요'); } catch { prompt('복사해서 쓰세요', text); }
}

// ---------- router ----------
function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(query) };
}
async function route() {
  const { parts, q } = parseHash();
  $topSearch.hidden = parts.length === 0;
  window.scrollTo(0, 0);
  if (parts[0] === 'search') return renderSearch(q.get('q') || '');
  if (parts[0] === 'b' && parts[1]) return renderReport(parts[1], q.get('c') || '');
  return renderHome();
}
addEventListener('hashchange', route);

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-search]');
  if (!form) return;
  e.preventDefault();
  const q = new FormData(form).get('q')?.toString().trim();
  if (!q) return;
  form.querySelector('input').blur();
  location.hash = `#/search?q=${encodeURIComponent(q)}`;
});

// ---------- home ----------
async function renderHome() {
  document.title = 'AI 추천 성적표 · ChatGPT·Gemini·네이버 AI는 우리를 추천할까?';
  $main.innerHTML = `
    <section class="hero">
      <h1>AI는 우리 가게를<br>추천하고 있을까?</h1>
      <p class="lead">ChatGPT, Gemini, Claude, Google AI, 네이버 AI에 사람들이 실제로 묻는 질문을 매주 측정한 GenRank.com 데이터로, 우리 브랜드가 얼마나 추천받는지와 다음에 할 일을 알려 드려요.</p>
      <form class="big-search" role="search" data-search>
        <label class="sr-only" for="home-q">브랜드 이름 또는 웹사이트</label>
        <input id="home-q" name="q" type="search" placeholder="브랜드 이름 또는 웹사이트 (예: example.com)" autocomplete="off" maxlength="100" required minlength="2">
        <button class="btn" type="submit">진단하기</button>
      </form>
      <p class="hint">회원가입 없이 바로 볼 수 있어요. 아래 브랜드를 눌러 예시부터 보셔도 돼요.</p>
      <div class="chips" id="featured"><span class="chip skeleton" style="width:120px">&nbsp;</span><span class="chip skeleton" style="width:100px">&nbsp;</span></div>
    </section>
    <section class="steps" aria-label="이렇게 진단해요">
      <div class="step"><b>1. AI별 성적</b><span>최근 4주 동안 AI 서비스마다 몇 번 물었고 몇 번 우리 이름을 말했는지</span></div>
      <div class="step"><b>2. 경쟁 구도</b><span>업종 순위, 바로 위 경쟁자와의 점수 차, 함께 언급되는 브랜드</span></div>
      <div class="step"><b>3. 오늘 할 일</b><span>AI가 실제로 인용한 사이트와 답변 원문을 근거로 한 구체적인 다음 단계</span></div>
    </section>`;
  document.getElementById('home-q').focus({ preventScroll: true });
  try {
    const f = await api('featured');
    showMode(f.mode, f.stale);
    document.getElementById('featured').innerHTML = f.items.length
      ? `<span class="hint" style="width:100%;margin:0">예시로 보기</span>${f.items.map((x) => `<a class="chip" href="#/b/${encodeURIComponent(x.id)}">${h(x.name)} <small>${h(x.category)}</small></a>`).join('')}`
      : '';
  } catch {
    document.getElementById('featured').innerHTML = '';
  }
}

// ---------- search ----------
async function renderSearch(q) {
  document.title = `"${q}" 검색 · AI 추천 성적표`;
  document.getElementById('top-q').value = q;
  $main.innerHTML = `<p class="loading" role="status">"${h(q)}" 찾는 중…</p>`;
  let res;
  try { res = await api('search', { q }); } catch (e) { return showError(e, () => renderSearch(q)); }
  showMode(res.mode, res.stale);
  const list = res.entities || [];
  if (list.length === 1) { location.replace(`#/b/${encodeURIComponent(list[0].id)}`); return; }
  if (!list.length) {
    $main.innerHTML = `<div class="empty"><h1 style="font-size:22px;color:var(--ink)">"${h(q)}"${hasFinal(q) ? '은' : '는'} 아직 GenRank.com 인덱스에 없어요</h1>
      <p>정식 이름이나 웹사이트 주소(예: example.com)로 다시 찾아보세요. 인덱스에 없다는 것 자체가, AI 추천 질문들에서 아직 이름이 나오지 않았다는 뜻일 수 있어요.</p>
      <p><a class="btn ghost" href="#/">처음으로</a></p></div>`;
    return;
  }
  $main.innerHTML = `<h1 style="font-size:22px;margin:0">"${h(q)}" 검색 결과 ${list.length}개</h1><p class="hint">진단할 브랜드를 고르세요.</p>
    <div class="list">${list.map((e) => `
      <a class="result" href="#/b/${encodeURIComponent(e.id)}">
        <div><b>${h(e.name)}</b>${e.region_id ? ' <span class="pill info">지역</span>' : ''}<div class="sub">${h((e.categories || []).map((c) => c.name_ko).slice(0, 3).join(' · ') || '카테고리 없음')}${e.website ? ` · ${h(e.website.replace(/^https?:\/\//, ''))}` : ''}</div></div>
        <div class="sub" style="text-align:right">AI 답변 포함률<br><b style="color:var(--ink)">${pct(unitRate(e.score_summary?.inclusion_rate_4w))}</b></div>
      </a>`).join('')}</div>`;
}
const hasFinal = (w) => josa(w, '은', '는').endsWith('은');

function showError(e, retry) {
  $main.innerHTML = `<div class="error" role="alert"><p>${h(e.message)}</p><p><button class="btn ghost" type="button" id="retry">다시 시도</button> <a class="btn ghost" href="#/">처음으로</a>
    ${e.offerSample ? ' <button class="btn" type="button" id="go-sample">샘플 데이터로 둘러보기</button>' : ''}</p></div>`;
  document.getElementById('retry').onclick = retry;
  const gs = document.getElementById('go-sample');
  if (gs) gs.onclick = () => { sessionStorage.setItem('sample', '1'); memo.clear(); MODE = null; location.hash = '#/'; route(); };
}

// ---------- report ----------
function skeleton() {
  return `<div class="report-head"><div class="skeleton" style="height:18px;width:200px"></div><div class="skeleton" style="height:40px;width:80%;margin-top:8px"></div></div>
    <div class="stats">${'<div class="stat skeleton" style="height:110px"></div>'.repeat(4)}</div>
    <div class="grid2"><div class="card skeleton" style="height:360px"></div><div class="card skeleton" style="height:360px"></div></div>
    <p class="sr-only" role="status">진단을 만드는 중이에요</p>`;
}

async function renderReport(id, wanted) {
  $main.innerHTML = skeleton();
  let r;
  try { r = await api('report', wanted ? { id, category: wanted } : { id }); } catch (e) { return showError(e, () => renderReport(id, wanted)); }
  showMode(r.mode, r.stale);
  const ov = r.overview;
  const ent = ov.entity;
  const name = ent.name;
  document.title = `${name} · AI 추천 성적표`;
  const focus = (ov.categories || []).find((c) => c.key === r.focus);
  const rows = surfaceRows(r.matrix, ent.id);
  const v = rows.length ? verdict(rows, name) : { tone: 'info', text: focus ? `${josa(name, '은', '는')} ${focus.name_ko} ${focus.total}곳 중 ${focus.rank}위예요` : `${josa(name, '은', '는')} 아직 순위가 매겨진 업종이 없어요` };
  const nb = neighbours(r.rankings, ent.id);
  const sources = sourceTable(r.citations, ov.sources, ent.score_summary?.mentions_4w);
  const todo = actions({ name, rows, sources, questions: ov.questions, site: ent.site, neighbour: nb });
  const surfaceName = Object.fromEntries((r.matrix?.surfaces || []).map((s) => [s.model_id, serviceName(s.model_id, s.name)]));
  const activeQs = (ov.questions || []).filter((q) => q.status !== 'retired');
  const cellsOf = (q) => (q.models || []).filter((m) => !r.matrix?.surfaces?.length || surfaceName[m.model_id]);
  const week = r.rankings?.week_start || ov.runs?.[0]?.week_start || '';
  const trend = (ov.trend || []).find((t) => t.category.key === r.focus) || ov.trend?.[0];
  const rankedAll = (ov.categories || []).filter((c) => c.rank);
  // Tabs: the focus plus the brand's strongest other categories (best rank share first), at most 6.
  const ranked = [...rankedAll].sort((a, b) => (a.key === r.focus ? -1 : b.key === r.focus ? 1 : a.rank / a.total - b.rank / b.total)).slice(0, 6);
  const reached = rows.filter((x) => x.mentions > 0).length;
  const summary = ent.score_summary || {};
  const shareUrl = location.href;

  $main.innerHTML = `
  <section class="report-head" aria-labelledby="verdict">
    <div class="eyebrow"><span class="brand">${h(name)}</span>${focus ? `<span>${h(focus.name_ko)}</span>` : ''}${week ? `<span>${h(week)} 주간판</span>` : ''}</div>
    <div class="verdict"><span class="pill ${v.tone}" aria-label="판정">${TONE_ICON[v.tone]} ${{ good: '좋음', warn: '주의', crit: '위험', info: '정보' }[v.tone]}</span></div>
    <h1 id="verdict">${h(v.text)}</h1>
    ${ranked.length > 1 ? `<div class="tabs" role="list" aria-label="업종 고르기">${ranked.map((c) => `<a role="listitem" class="tab" href="#/b/${encodeURIComponent(ent.id)}?c=${encodeURIComponent(c.key)}" aria-current="${c.key === r.focus}">${h(c.name_ko)} ${c.rank}위</a>`).join('')}</div>` : ''}
    <div class="actions-row">
      <button class="btn small" type="button" id="share">결과 요약 복사</button>
      <button class="btn small ghost" type="button" id="copylink">링크 복사</button>
    </div>
  </section>

  <section class="stats" aria-label="핵심 숫자">
    <div class="stat"><div class="label">${h(focus?.name_ko || '업종')} 순위</div>
      <div class="value">${focus ? `${focus.rank}<small>위 / ${fmt(focus.total)}곳</small>` : '–'}</div>
      ${trend?.points?.length ? `<div class="trend" aria-label="최근 순위 추이">${trend.points.map((p) => `<span>${shortDate(p.week_start)} ${p.rank ?? '–'}위</span>`).join('')}</div>` : ''}</div>
    <div class="stat"><div class="label">AI 답변 포함률 (4주)</div>
      <div class="value">${pct(unitRate(summary.inclusion_rate_4w))}</div>
      <div class="note">${fmt(summary.trials_4w)}번 중 ${fmt(summary.mentions_4w)}번 언급</div></div>
    <div class="stat"><div class="label">추천해 준 AI</div>
      <div class="value">${rows.length ? `${reached}<small>/${rows.length}곳</small>` : '–'}</div>
      <div class="note">최근 4주 한 번 이상 이름을 말한 AI</div></div>
    <div class="stat"><div class="label">${nb.above ? `${nb.above.rank}위와 점수 차` : nb.me ? '2위와 점수 차' : '점수'}</div>
      <div class="value">${nb.above ? fmt(nb.gap) : nb.me ? fmt(+(nb.me.score - (r.rankings.rankings[1]?.score ?? 0)).toFixed(2)) : '–'}<small>${nb.me ? '점' : ''}</small></div>
      <div class="note">${nb.above ? `${h(nb.above.name)} 바로 아래` : nb.me ? '1위를 지키는 중' : '순위표에 없음'} · GenRank.com 점수</div></div>
  </section>

  <div class="grid2">
    <section class="card" aria-labelledby="h-surface">
      <h2 id="h-surface">AI별 성적</h2>
      <p class="desc">최근 4주(${h(shortDate(r.matrix?.window?.from_week))}–${h(shortDate(r.matrix?.window?.to_week))}) ${h(focus?.name_ko || '')} 질문에 AI마다 답한 횟수 중 ${h(name)} 언급 횟수.</p>
      ${rows.length ? `<div class="legend"><span><i style="background:var(--s1)"></i>${h(name)}</span>${rows[0].rival ? `<span><i style="background:var(--s2)"></i>${rows[0].rival.rank}위 ${h(rows[0].rival.name)}</span>` : ''}</div>
      ${rows.map((s) => `
        <div class="surface">
          <div class="name">${h(s.name)}<small>${h(s.model && s.model !== s.name ? `${s.model} · ` : '')}${s.role === 'observed' ? '관찰용(점수 미반영)' : s.weight ? `가중치 ${Math.round(s.weight * 100)}%` : ''}</small></div>
          <div class="bars">
            <div class="bar me" title="${h(name)}"><span class="sr-only">${h(name)}</span><div class="track"><div class="fill me" style="width:${(s.rate ?? 0) * 100}%"></div></div><span class="val ${s.mentions === 0 ? 'zero' : ''}">${s.mentions}/${s.trials} · ${pct(s.rate)}</span></div>
            ${s.rival ? `<div class="bar" title="${h(s.rival.name)}"><span class="sr-only">${h(s.rival.name)}</span><div class="track"><div class="fill rival" style="width:${(s.rival.rate ?? 0) * 100}%"></div></div><span class="val">${s.rival.mentions}/${s.trials} · ${pct(s.rival.rate)}</span></div>` : ''}
          </div>
        </div>`).join('')}` : `<p class="empty">이 업종의 AI별 데이터가 아직 없어요.</p>`}
    </section>

    <section class="card" aria-labelledby="h-todo">
      <h2 id="h-todo">오늘 할 일</h2>
      <p class="desc">위 숫자에서 바로 나온 다음 단계예요. 근거가 되는 데이터를 같이 적었어요.</p>
      ${todo.length ? `<ol class="todo">${todo.map((a) => `<li><b>${h(a.title)}</b><div class="why">${h(a.why)}</div>${howFor(a, r, name)}</li>`).join('')}</ol>` : '<p class="empty">지금은 눈에 띄는 약점이 없어요. 순위를 지키는 데 집중하세요.</p>'}
    </section>
  </div>

  <section class="card" aria-labelledby="h-q">
    <h2 id="h-q">AI가 실제로 한 말</h2>
    <p class="desc">${h(josa(name, "이", "가"))} 측정된 질문들 (최근 4주 포함률 순). 칸은 AI별 <b>언급/질문 횟수</b>예요. 답변 원문을 열어 AI가 누구를 추천했는지 확인하세요.</p>
    ${activeQs.length ? activeQs.map((q) => `
      <div class="q" id="q-${h(q.slug)}">
        <div class="q-head"><div class="q-text">“${h(q.text)}”${q.status === 'retired' ? ' <span class="pill same">— 종료된 질문</span>' : ''}</div>
          <span class="pill ${unitRate(q.inclusion_rate_4w) >= 0.5 ? 'good' : unitRate(q.inclusion_rate_4w) > 0 ? 'warn' : 'crit'}">${pct(unitRate(q.inclusion_rate_4w))}</span></div>
        <div class="q-meta">${cellsOf(q).map((m) => `<span class="cell ${m.trials ? (m.mentions ? 'hit' : 'miss') : ''}">${h(surfaceName[m.model_id] || serviceName(m.model_id))} ${m.mentions}/${m.trials}</span>`).join('')}</div>
        <button class="linkish" type="button" data-answers="${h(q.slug)}" aria-expanded="false">AI 답변 원문 보기</button>
        <div class="answers-slot"></div>
      </div>`).join('') : '<p class="empty">이 브랜드가 측정된 질문이 아직 없어요.</p>'}
  </section>

  <div class="grid2">
    <section class="card" aria-labelledby="h-rank">
      <h2 id="h-rank">경쟁 구도</h2>
      <p class="desc">${h(r.rankings?.category?.name_ko || focus?.name_ko || '')} 순위 (${h(r.rankings?.week_start || '')} 주간판, 지난판 ${h(r.rankings?.previous_week || '–')} 대비)</p>
      ${r.rankings ? `<div class="table-wrap"><table><thead><tr><th class="num">순위</th><th>변동</th><th>브랜드</th><th class="num">점수</th></tr></thead><tbody>
        ${r.rankings.rankings.map((x) => { const c = rankChange(x); return `<tr class="${x.id === ent.id ? 'me' : ''}"><td class="num">${x.rank}</td><td><span class="chg ${c.dir}">${c.label}</span></td><td>${x.id === ent.id ? h(x.name) : `<a href="#/b/${encodeURIComponent(x.id)}">${h(x.name)}</a>`}</td><td class="num">${fmt(x.score)}</td></tr>`; }).join('')}
        ${!nb.me && focus ? `<tr class="me"><td class="num">${focus.rank}</td><td></td><td>${h(name)}</td><td class="num">${fmt(focus.score)}</td></tr>` : ''}
      </tbody></table></div>` : '<p class="empty">순위를 불러오지 못했어요.</p>'}
      ${(ov.co_mentions || []).length ? `<h3 style="font-size:15px;margin:16px 0 6px">같은 답변에 자주 함께 나온 브랜드</h3>
        <div class="co">${ov.co_mentions.slice(0, 8).map((c) => `<a class="chip" href="#/b/${encodeURIComponent(c.id)}">${h(c.name)} <small>${c.answers}회</small></a>`).join('')}</div>` : ''}
    </section>

    <section class="card" aria-labelledby="h-src">
      <h2 id="h-src">AI가 참고하는 사이트</h2>
      <p class="desc">출처로 인용된 비율: 이 업종 전체 AI 답변(${h(r.citations?.week_start || '–')} 주) 대비, ${h(josa(name, '이', '가'))} 나온 답변(최근 4주) 대비. 비율은 이 앱이 GenRank.com 횟수로 계산했어요.</p>
      ${sources.length ? `<div class="table-wrap"><table><thead><tr><th>사이트</th><th class="num">업종 전체</th><th class="num">우리 답변</th><th>상태</th></tr></thead><tbody>
        ${sources.slice(0, 10).map((s) => `<tr><td>${h(s.domain)}<br><small style="color:var(--muted)">${h(TYPE_KO[s.type] || s.type || '')}</small></td><td class="num">${pct(s.catShare)}<br><small style="color:var(--muted)">${fmt(s.responses)}건</small></td><td class="num">${pct(s.ourShare)}<br><small style="color:var(--muted)">${fmt(s.ours)}건</small></td>
          <td>${{ ok: '<span class="pill good">✓ 충분</span>', low: '<span class="pill warn">! 부족</span>', none: '<span class="pill crit">! 없음</span>', info: '<span class="pill info">ⓘ 기타</span>' }[s.status]}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">이 업종의 인용 데이터가 아직 없어요.</p>'}
    </section>
  </div>

  <details class="meta"><summary>데이터 기준 보기</summary>
    <ul>
      <li>데이터: GenRank.com API v2 (${r.mode === 'sample' ? '샘플 데이터 — 가상의 브랜드' : '실데이터'}), 한국 인덱스(language=ko)</li>
      <li>순위: ${h(r.rankings?.week_start || '–')} 주간판, 방법론 ${h(r.rankings?.methodology_version || ov.meta?.methodology_version || '–')}</li>
      <li>AI별 성적·질문별 칸: 최근 4주 창(${h(r.matrix?.window?.from_week || '–')} ~ ${h(r.matrix?.window?.to_week || '–')})의 언급/질문 횟수. 비율은 이 앱이 나눈 값</li>
      <li>업종 인용: ${h(r.citations?.week_start || '–')} 한 주. 우리 답변 인용: ${h(josa(name, "이", "가"))} 언급된 최근 4주 답변 기준</li>
      <li>측정 상태: ${h((ov.runs || []).slice(0, 2).map((x) => `${x.week_start} ${x.scope} ${x.status}`).join(', ') || '–')}</li>
      ${r.partial?.length ? `<li>일부 못 불러옴: ${h(r.partial.join(', '))}</li>` : ''}
    </ul>
  </details>`;

  document.getElementById('share').onclick = () => copy(shareText({ name, category: focus?.name_ko, rank: focus?.rank, total: focus?.total, verdictText: v.text, url: shareUrl, week }));
  document.getElementById('copylink').onclick = () => copy(shareUrl);
  $main.querySelectorAll('[data-answers]').forEach((b) => { b.onclick = () => toggleAnswers(b, name, ent.aliases || [], surfaceName); });
  $main.querySelectorAll('[data-goto-q]').forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(`q-${b.dataset.gotoQ}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const btn = el?.querySelector('[data-answers]');
      if (btn && btn.getAttribute('aria-expanded') === 'false') btn.click();
    };
  });
}

function howFor(a, r, name) {
  if (a.kind === 'surface') {
    const top = topDomainsFor(r.citations, a.model_id);
    const sf = (r.matrix?.surfaces || []).find((s) => s.model_id === a.model_id);
    const sname = sf ? serviceName(sf.model_id, sf.name) : 'AI';
    return top.length
      ? `<div class="how">이 업종에서 ${h(josa(sname, '이', '가'))} 가장 많이 인용한 곳: ${top.map((d) => `<code>${h(d.domain)}</code> ${d.responses}건`).join(', ')}. 여기에 ${h(name)} 정보가 실리게 하세요.</div>`
      : `<div class="how">이번 주 이 업종에서 ${h(sname)} 답변의 인용 출처가 없어요. 공식 사이트와 후기 페이지부터 갖추세요.</div>`;
  }
  if (a.kind === 'source') {
    const s = (r.citations?.domains || []).find((d) => d.domain === a.domain);
    const url = s?.urls?.[0];
    return url ? `<div class="how">AI가 인용한 이 사이트의 페이지 예: <a href="${h(url.url)}" target="_blank" rel="noopener nofollow">${h(url.title || url.url)}</a></div>` : '';
  }
  if (a.kind === 'question') return `<div class="how"><button class="linkish" type="button" data-goto-q="${h(a.slug)}">이 질문의 AI 답변 보기 ↓</button></div>`;
  return '';
}

async function toggleAnswers(btn, name, aliases, surfaceName) {
  const slot = btn.nextElementSibling;
  if (btn.getAttribute('aria-expanded') === 'true') { slot.innerHTML = ''; btn.setAttribute('aria-expanded', 'false'); btn.textContent = 'AI 답변 원문 보기'; return; }
  btn.setAttribute('aria-expanded', 'true');
  btn.textContent = '닫기';
  slot.innerHTML = '<p class="hint" role="status">답변 불러오는 중…</p>';
  let res;
  try { res = await api('answers', { slug: btn.dataset.answers }); } catch (e) { slot.innerHTML = `<p class="error" role="alert">${h(e.message)}</p>`; return; }
  const names = [name, ...aliases];
  const resp = (res.responses || []).slice().sort((a, b) => {
    const order = (res.models || []).map((m) => m.model_id);
    return order.indexOf(a.model_id) - order.indexOf(b.model_id);
  });
  const label = (id) => surfaceName[id] || serviceName(id, (res.models || []).find((m) => m.model_id === id)?.name);
  const ok = resp.filter((x) => x.status === 'ok');
  const said = ok.filter((x) => (x.entities || []).some((e) => names.includes(e.name)));
  const others = {};
  for (const x of ok) for (const e of x.entities || []) if (!names.includes(e.name)) others[e.name] = (others[e.name] || 0) + 1;
  const topOthers = Object.entries(others).sort((a, b) => b[1] - a[1]).slice(0, 3);
  slot.innerHTML = `<div class="answers">
    <div class="answer-body" style="padding-bottom:0"><b>${h(res.week_start)} 주</b> · 답변한 AI ${ok.length}곳 중 <b>${said.length}곳</b>이 ${h(josa(name, "을", "를"))} 언급${topOthers.length ? ` · 가장 많이 함께/대신 나온 곳: ${topOthers.map(([n, c]) => `${h(n)}(${c})`).join(', ')}` : ''}</div>
    <div class="answer-tabs" role="tablist">${resp.map((x, i) => `<button role="tab" type="button" aria-selected="false" data-i="${i}">${(x.entities || []).some((e) => names.includes(e.name)) ? '✓ ' : x.status === 'ok' ? '✕ ' : '— '}${h(label(x.model_id))}</button>`).join('')}</div>
    <div class="answer-body" data-body></div></div>`;
  const body = slot.querySelector('[data-body]');
  const show = (i) => {
    const x = resp[i];
    slot.querySelectorAll('[role=tab]').forEach((t) => t.setAttribute('aria-selected', String(Number(t.dataset.i) === i)));
    if (!x) { body.innerHTML = '<p class="hint">답변이 없어요.</p>'; return; }
    if (x.status !== 'ok') { body.innerHTML = `<p class="hint">${x.status === 'empty' ? '이 주에는 이 AI가 답변을 보여 주지 않았어요.' : '이 주에는 측정에 실패했어요.'}</p>`; return; }
    const ents = (x.entities || []).slice().sort((a, b) => a.rank - b.rank);
    body.innerHTML = `
      <p style="margin:0 0 8px;font-size:14px"><b>이 답변이 꼽은 곳:</b> ${ents.length ? ents.map((e) => names.includes(e.name) ? `<mark><b>${e.rank}. ${h(e.name)}</b></mark>` : `${e.rank}. ${h(e.name)}`).join(' · ') : '없음'}</p>
      <div class="answer-text">${highlightAnswer(x.response_text, names)}</div>
      ${(x.citations || []).length ? `<div class="cites">인용: ${x.citations.slice(0, 6).map((c) => `<a href="${h(c.url)}" target="_blank" rel="noopener nofollow">${h(c.domain)}</a>`).join(' · ')}</div>` : ''}`;
  };
  slot.querySelectorAll('[role=tab]').forEach((t) => { t.onclick = () => show(Number(t.dataset.i)); });
  show(Math.max(0, resp.findIndex((x) => (x.entities || []).some((e) => names.includes(e.name)))));
}

route();
