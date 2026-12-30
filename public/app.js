import {
  surfaceRows, verdict, neighbours, rankChange, sourceTable, topDomainsFor, actions, highlightAnswer,
  shareText, pct, unitRate, josa, TYPE_KO, serviceName, vsRows, vsVerdict, rankJourney, movers, insteadOfUs, reportMeta, vsMeta, outOfTen, vsOutOfTen, questionsFor, droppedLabel, splitQuestions, aiNames, tenBasis, boardCount, knownRoute,
} from './insights.js';
import { rankLines, dumbbell, spark, historySeries } from './js/charts.js';
import { shareCard } from './js/share.js';

const $main = document.getElementById('main');
const $banner = document.getElementById('banner');
const $topSearch = document.querySelector('[data-search]');
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('ko-KR') : '–');
const md = (d) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '');
const TONE = { good: ['✓', '좋음'], warn: ['!', '주의'], crit: ['✕', '위험'], info: ['ⓘ', '정보'] };
const SITE = 'ai-recommend-card.vercel.app';
// GenRank.com brand page (slug pattern seen in citation URLs, e.g. /ko-kr/e/<slug>); hidden for sample brands
const grLink = (ent, mode, label = 'GenRank.com에서 원본 보기 ↗', cls = 'btn small ghost') => (mode !== 'sample' && ent?.slug
  ? `<a class="${cls}" href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(ent.slug)}" target="_blank" rel="noopener">${label}</a>` : '');

// ---------- theme ----------
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (!localStorage.getItem('theme')) root.dataset.theme = e.matches ? 'dark' : 'light'; });
document.getElementById('theme').addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('theme', root.dataset.theme); });

// ---------- api ----------
const memo = new Map();
const forceSample = () => sessionStorage.getItem('sample') === '1';
async function api(route, params = {}) {
  const qs = new URLSearchParams(forceSample() ? { ...params, sample: '1' } : params).toString();
  const key = `${route}?${qs}`;
  if (memo.has(key)) return memo.get(key);
  const p = fetch(`/api/${route}?${qs}`).then(async (r) => {
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error || '데이터를 불러오지 못했어요.'), { status: r.status, code: body.code, offerSample: body.offer_sample });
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
    $banner.innerHTML = `샘플 데이터로 보는 중이에요. 등장하는 브랜드는 모두 가상이며 실제 GenRank.com 수치가 아닙니다.${forceSample() ? ' <button class="linkish" type="button" id="leave-sample">실데이터로 돌아가기</button>' : ''}`;
    document.getElementById('leave-sample')?.addEventListener('click', () => { sessionStorage.removeItem('sample'); memo.clear(); MODE = null; nav('/'); });
  } else if (stale) {
    $banner.hidden = false;
    $banner.textContent = '지금은 새로 조회하지 못해 이전에 저장된 결과를 보여 드려요.';
  } else $banner.hidden = true;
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

// Crawlers only get cached answers. When nothing is cached yet, show a calm "being refreshed" page marked noindex
// (the server already sends noindex in the HTML head), so an error screen never ends up in search results.
function showPending() {
  setRobots('noindex');
  $main.innerHTML = `<section class="state card fade-in" aria-labelledby="pending-h">
    <span class="state-ico info" aria-hidden="true">ⓘ</span>
    <h1 id="pending-h">이 성적표는 지금 갱신 중이에요</h1>
    <p>GenRank.com의 주간 데이터로 새로 계산하고 있어요. 잠시 뒤 다시 열면 볼 수 있어요. 그동안 예시 성적표와 이번 주 변동을 둘러보세요.</p>
    <div class="state-actions">
      <a class="btn" href="/">예시 성적표 보기</a>
      <a class="btn ghost" href="/weekly">이번 주 변동</a>
    </div>
  </section>`;
}

// Unknown address (also what public/404.html boots into): a Korean screen in the app's design, never indexed.
function renderNotFound() {
  setRobots('noindex');
  document.title = '찾는 화면이 없어요 · AI 추천 성적표';
  $main.innerHTML = `<section class="state card fade-in" aria-labelledby="nf-h">
    <span class="state-ico info" aria-hidden="true">?</span>
    <h1 id="nf-h">이 주소에는 화면이 없어요</h1>
    <p>주소가 바뀌었거나 잘못 입력됐을 수 있어요. 브랜드 이름으로 다시 찾거나 예시 성적표를 열어 보세요.</p>
    <div class="state-actions">
      <a class="btn" href="/">처음으로</a>
      <a class="btn ghost" href="/weekly">이번 주 변동</a>
    </div>
    ${searchForm('nf-q', '브랜드 이름 또는 웹사이트')}
  </section>`;
}

function showError(e, retry) {
  if (e.code === 'crawler') return showPending();
  const notFound = e.status === 404;
  const limited = e.status === 429 || e.status === 503 || e.offerSample;
  const title = notFound ? '찾는 브랜드가 없어요' : limited ? '지금은 새 데이터를 불러올 수 없어요' : '데이터를 불러오지 못했어요';
  const icon = notFound ? '?' : limited ? '!' : '✕';
  $main.innerHTML = `<section class="state card fade-in" role="alert">
    <span class="state-ico ${notFound ? 'info' : limited ? 'warn' : 'crit'}" aria-hidden="true">${icon}</span>
    <h1>${title}</h1>
    <p>${h(e.message)}</p>
    <div class="state-actions">
      ${e.offerSample ? '<button class="btn" type="button" id="go-sample">샘플 데이터로 둘러보기</button>' : ''}
      ${notFound ? '' : '<button class="btn ghost" type="button" id="retry">다시 시도</button>'}
      <a class="btn ${notFound && !e.offerSample ? '' : 'ghost'}" href="/">예시 브랜드 보기</a>
    </div>
    ${notFound ? searchForm('err-q', '다른 이름으로 찾기') : ''}
  </section>`;
  const rt = document.getElementById('retry');
  if (rt) rt.onclick = retry;
  const gs = document.getElementById('go-sample');
  if (gs) gs.onclick = () => { sessionStorage.setItem('sample', '1'); memo.clear(); MODE = null; nav('/'); };
}

// ---------- router ----------
// Real paths (/b/<id>, /vs/<a>/<b>, /weekly) so each screen is its own indexable URL; old #/ links still work.
function legacyHash() {
  if (!location.hash.startsWith('#/')) return false;
  history.replaceState(null, '', location.hash.slice(1)); return true;
}
function parseRoute() {
  return { parts: location.pathname.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(location.search) };
}
function nav(url, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  route();
}
async function route() {
  legacyHash();
  const { parts, q } = parseRoute();
  const section = parts[0] === 'vs' ? 'vs' : parts[0] === 'weekly' ? 'weekly' : 'home';
  document.querySelectorAll('[data-nav]').forEach((a) => { if (a.dataset.nav === section) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $topSearch.hidden = parts.length === 0;
  window.scrollTo(0, 0);
  setMeta();
  if (parts[0] === 'search') return renderSearch(q.get('q') || '', q.get('for'));
  if (parts[0] === 'b' && parts[1]) return renderReport(parts[1], q.get('c') || '');
  if (parts[0] === 'vs') return parts[2] ? renderVs(parts[1], parts[2], q.get('c') || '') : renderVsPick(parts[1]);
  if (parts[0] === 'weekly') return renderWeekly(q.get('c') || '');
  if (!knownRoute(parts)) return renderNotFound();
  return renderHome();
}
addEventListener('hashchange', () => { if (legacyHash()) route(); });
addEventListener('popstate', route);
// In-app links navigate without a reload.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || a.hasAttribute('download') || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = a.getAttribute('href');
  if (href.startsWith('/api/') || /\.[a-z0-9]+$/i.test(href.split('?')[0])) return;
  e.preventDefault(); nav(href);
});

// Per-screen title, description and canonical (search engines render the app's JS).
// Fixed defaults: the server may have injected a brand's title/description for link previews.
const BASE_TITLE = 'AI 추천 성적표 · ChatGPT·Gemini·네이버 AI는 우리를 추천할까?';
const BASE_DESC = 'ChatGPT, Gemini, Claude, Google AI, 네이버 AI가 우리 브랜드를 얼마나 추천하는지, 경쟁사와 무엇이 다른지, 다음에 무엇을 하면 되는지. GenRank.com 데이터로 1분 진단.';
function setRobots(v) { const m = document.querySelector('meta[name="robots"]'); if (m) m.content = v; }
function setMeta(title, desc) {
  setRobots('index, follow');
  document.title = title ? `${title} · AI 추천 성적표` : BASE_TITLE;
  const d = document.querySelector('meta[name="description"]'); if (d) d.content = desc || BASE_DESC;
  const c = document.querySelector('link[rel="canonical"]');
  if (c) c.href = `https://${SITE}${location.pathname}${location.pathname.startsWith('/search') ? '' : location.search}`;
}

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-search]');
  if (!form) return;
  e.preventDefault();
  const q = new FormData(form).get('q')?.toString().trim();
  if (!q) return;
  form.querySelector('input').blur();
  const forA = form.dataset.for;
  nav(`/search?q=${encodeURIComponent(q)}${forA ? `&for=${encodeURIComponent(forA)}` : ''}`);
});

// ---------- shared bits ----------
function surfaceBars(rows, name, { rival = true, compact = false } = {}) {
  const best = Math.max(...rows.map((s) => s.rate ?? 0));
  const sub = (s) => {
    const model = s.model && s.model !== s.name ? s.model : '';
    const w = s.weight ? `가중치 ${Math.round(s.weight * 100)}%` : '';
    return compact ? (w ? `<small>${w}</small>` : '') : `${model ? `<small>${h(model)}</small>` : ''}${w ? `<small>${w}</small>` : ''}`;
  };
  return rows.map((s) => {
    const top = compact && best > 0 && (s.rate ?? 0) === best;
    return `
    <div class="surface${compact ? ' compact' : ''}">
      <div class="name">${h(s.name)}${sub(s)}</div>
      <div class="bars">
        <div class="bar me${top ? ' top' : ''}"><span class="sr-only">${h(name)}${top ? ' (가장 높음)' : ''}</span><div class="track"><div class="fill me${compact && !top ? ' soft' : ''}" data-w="${(s.rate ?? 0) * 100}" style="width:0"></div></div><span class="val ${s.mentions === 0 ? 'zero' : ''}">${s.mentions}/${s.trials} · ${pct(s.rate)}</span></div>
        ${rival && s.rival ? `<div class="bar"><span class="sr-only">${h(s.rival.name)}</span><div class="track"><div class="fill rival" data-w="${(s.rival.rate ?? 0) * 100}" style="width:0"></div></div><span class="val">${s.rival.mentions}/${s.trials} · ${pct(s.rival.rate)}</span></div>` : ''}
      </div>
    </div>`;
  }).join('');
}
// Draw SVG charts at roughly their on-screen width so axis text stays legible on phones.
const chartW = (max) => Math.max(340, Math.min(max, ($main.clientWidth || max) - 48));
function growBars(scope = $main) { requestAnimationFrame(() => scope.querySelectorAll('.fill[data-w]').forEach((f) => { f.style.width = `${f.dataset.w}%`; })); }
const searchForm = (id, placeholder, forA) => `<form class="big-search" role="search" data-search ${forA ? `data-for="${h(forA)}"` : ''}>
  <label class="sr-only" for="${id}">브랜드 이름 또는 웹사이트</label>
  <input id="${id}" name="q" type="search" placeholder="${h(placeholder)}" autocomplete="off" maxlength="100" required minlength="2">
  <button class="btn" type="submit">${forA ? '비교하기' : '진단하기'}</button></form>`;

// ---------- home ----------
async function renderHome() {
  document.title = 'AI 추천 성적표 · ChatGPT·Gemini·네이버 AI는 우리를 추천할까?';
  $main.innerHTML = `
    <section class="hero">
      <div>
        <p class="why"><span class="why-dot" aria-hidden="true"></span>손님은 이제 검색창 대신 AI에게 “어디가 좋아?”라고 묻습니다</p>
        <h1>AI는 우리 브랜드를<br><em>추천하고 있을까?</em></h1>
        <p class="lead">AI 답변에 이름이 안 나오면 손님의 후보에서 빠집니다. GenRank.com이 매주 ChatGPT·<wbr>Gemini·<wbr>Claude·<wbr>Google AI·<wbr>네이버 AI에 묻는 실제 질문으로, 우리 브랜드의 AI별 추천 성적과 다음에 할 일을 보여 드려요.</p>
        ${searchForm('home-q', '브랜드 이름 또는 웹사이트')}
        <div class="who" aria-labelledby="who-h">
          <p class="who-h" id="who-h">이런 분이 써요 <span>· 회원가입 없이 예시로 바로 확인</span></p>
          <ul class="who-list">
            <li><a href="/search?q=" data-who="report"><span class="who-role">가게·병원 사장님</span><b>AI가 우리 가게를 손님에게 말해 줄까?</b><span class="who-go">예시 성적표 →</span></a></li>
            <li><a href="/vs" data-who="vs"><span class="who-role">브랜드 마케터</span><b>경쟁사보다 어느 AI에서 밀릴까?</b><span class="who-go">예시 맞대결 →</span></a></li>
            <li><a href="/weekly" data-who="weekly"><span class="who-role">대행사·기획자</span><b>이번 주 업종 AI 순위는 어떻게 바뀌었나?</b><span class="who-go">주간 변동 →</span></a></li>
          </ul>
        </div>
        <dl class="hero-stats" id="hero-stats" aria-label="GenRank.com 측정 규모"></dl>
        <div class="chips" id="featured" style="margin-top:14px"></div>
      </div>
      <div class="preview" id="preview"><div class="card skeleton" style="height:360px"></div></div>
    </section>
    <section class="features" aria-label="기능">
      <a class="feature" href="/search?q=" data-who="report"><span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 20V10M12 20V4M19 20v-7"/></svg></span><b>AI 추천 성적표</b><span>AI 6곳의 최근 4주 추천 횟수, 주간 순위 흐름, 근거가 붙은 오늘 할 일</span></a>
      <a class="feature" href="/vs"><span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5"/></svg></span><b>경쟁사 맞대결</b><span>두 브랜드를 AI별·질문별·출처별로 나란히. AI는 누구를 더 자주 꼽을까</span></a>
      <a class="feature" href="/weekly"><span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg></span><b>주간 변동</b><span>이번 주 AI 추천 순위가 가장 많이 오르고 내린 브랜드</span></a>
    </section>`;
  // Until the example brand is known these point at the search box; then they open the example report.
  $main.querySelectorAll('[data-who="report"]').forEach((a) => { a.onclick = (e) => { if (a.getAttribute('href') === '/search?q=') { e.preventDefault(); e.stopPropagation(); document.getElementById('home-q').focus(); } }; });
  let f;
  try { f = await api('featured'); } catch { document.getElementById('preview').innerHTML = ''; return; }
  showMode(f.mode, f.stale);
  if (f.stats) {
    const st = f.stats;
    document.getElementById('hero-stats').innerHTML = [
      [st.surfaces, '곳', 'AI 서비스'],
      [`${st.approx ? '약 ' : ''}${fmt(st.questions)}`, '개', '매주 묻는 질문'],
      [fmt(st.categories), '개', '업종'],
    ].map(([n, u, l]) => `<div><dt>${l}</dt><dd><b class="num">${n}</b>${u}</dd></div>`).join('') + `<p class="hero-stats-note">${f.mode === 'sample' ? '샘플 데이터 기준(가상)' : `${st.week ? `${h(st.week)} 주간판 · ` : ''}출처: <a href="https://www.genrank.com" rel="noopener" target="_blank">GenRank.com</a>`}</p>`;
  }
  const who = (k, href) => { if (href) $main.querySelectorAll(`[data-who="${k}"]`).forEach((a) => a.setAttribute('href', href)); };
  who('report', f.preview && `/b/${encodeURIComponent(f.preview)}`);
  who('vs', f.vsExample?.length === 2 && `/vs/${f.vsExample.map((x) => encodeURIComponent(x.id)).join('/')}`);
  document.getElementById('featured').innerHTML = f.items.map((x) => `<a class="chip" href="/b/${encodeURIComponent(x.id)}">${h(x.name)} <small>${h(x.category)}</small></a>`).join('');
  if (!f.preview) { document.getElementById('preview').innerHTML = ''; return; }
  try {
    const r = await api('report', { id: f.preview });
    const ent = r.overview.entity;
    const rows = surfaceRows(r.matrix, ent.id);
    const v = verdict(rows, ent.name);
    const focus = (r.overview.categories || []).find((c) => c.key === r.focus);
    document.getElementById('preview').innerHTML = `<div class="card fade-in">
      <div class="preview-label">${r.mode === 'sample' ? '샘플 진단 예시 (가상 브랜드)' : `실제 진단 예시 · ${h(r.rankings?.week_start || '')} 주간판`}</div>
      <h3>${h(v.text)}</h3>
      <div class="eyebrow" style="margin-bottom:8px"><b>${h(ent.name)}</b>${focus ? `<span>${h(focus.name_ko)} ${focus.rank}위 / ${fmt(focus.total)}곳</span>` : ''}</div>
      ${(() => { const sp = splitQuestions(questionsFor(r.overview.questions, r.focus, r.overview.categories).kept, r.matrix?.surfaces, 1)[0];
        return sp ? splitPreview(sp, ent.name) : surfaceBars(rows, ent.name, { rival: false, compact: true }); })()}
      ${previewDiff(r, ent)}
      <p style="margin:12px 0 0"><a class="btn small" href="/b/${encodeURIComponent(ent.id)}">전체 진단 보기 →</a></p></div>`;
    growBars(document.getElementById('preview'));
  } catch { document.getElementById('preview').innerHTML = ''; }
}

/** Home example card: the two things GenRank.com's own pages don't show — how many of 10 customers hear the name, and who the AIs named instead. */
function previewDiff(r, ent) {
  const t = outOfTen(r.matrix, ent.id), inst = insteadOfUs(r.matrix, ent.id, 1)[0];
  if (!t && !inst) return '';
  const top = t?.top;
  return `<dl class="preview-diff">
    ${t ? `<div><dt>손님 10명이 AI에게 물으면</dt><dd><b>${t.us.of10 ?? 0}명</b>이 ${h(josa(ent.name, '을', '를'))} 들어요${top ? ` <span>· ${h(top.name)} ${top.of10 ?? 0}명</span>` : ''}</dd></div>` : ''}
    <div><dt>AI가 ${h(ent.name)} 대신 꺼낸 이름</dt><dd>${inst ? `<b>${h(inst.name)}</b> <span>· AI ${inst.of}곳 중 ${inst.aheadOn}곳에서 앞섬</span>` : '<b>없음</b> <span>· 상위 브랜드 중 더 자주 나온 곳이 없어요</span>'}</dd></div>
  </dl>`;
}

// ---------- search ----------
async function renderSearch(q, forA) {
  document.title = `"${q}" 검색 · AI 추천 성적표`;
  document.getElementById('top-q').value = q;
  if (!q) { nav('/', true); const box = document.getElementById('home-q'); box?.focus(); box?.scrollIntoView({ block: 'center' }); return; }
  $main.innerHTML = `<p class="loading" role="status">"${h(q)}" 찾는 중…</p>`;
  let res;
  try { res = await api('search', { q }); } catch (e) { return showError(e, () => renderSearch(q, forA)); }
  showMode(res.mode, res.stale);
  const list = (res.entities || []).filter((e) => e.id !== forA);
  const target = (id) => (forA === '__pickA' ? `/vs/${encodeURIComponent(id)}` : forA ? `/vs/${encodeURIComponent(forA)}/${encodeURIComponent(id)}` : `/b/${encodeURIComponent(id)}`);
  if (list.length === 1) { location.replace(target(list[0].id)); return; }
  if (!list.length) {
    $main.innerHTML = `<div class="empty fade-in"><h1 style="font-size:22px;color:var(--ink)">"${h(q)}"${josa(q, '은', '는').endsWith('은') ? '은' : '는'} 아직 GenRank.com 인덱스에 없어요</h1>
      <p>정식 이름이나 웹사이트 주소(예: example.com)로 다시 찾아보세요. 인덱스에 없다는 것 자체가, AI 추천 질문들에서 아직 이름이 나오지 않았다는 뜻일 수 있어요.</p>
      <p><a class="btn ghost" href="/">처음으로</a></p></div>`;
    return;
  }
  $main.innerHTML = `<div class="fade-in"><h1 style="font-size:24px;margin:0">"${h(q)}" 검색 결과 ${list.length}개</h1><p class="hint">${forA ? '비교할 브랜드를 고르세요.' : '진단할 브랜드를 고르세요.'}</p>
    <div class="stack" style="margin-top:16px">${list.map((e) => `
      <a class="card" style="display:flex;justify-content:space-between;gap:12px;align-items:center;text-decoration:none;color:inherit;padding:14px 18px" href="${target(e.id)}">
        <div><b>${h(e.name)}</b>${e.region_id ? ' <span class="pill info">지역</span>' : ''}<div class="hint" style="margin:0">${h((e.categories || []).map((c) => c.name_ko).slice(0, 3).join(' · ') || '카테고리 없음')}${e.website ? ` · ${h(e.website.replace(/^https?:\/\//, ''))}` : ''}</div></div>
        <div style="text-align:right" class="hint">AI 답변 포함률<br><b style="color:var(--ink);font-size:18px">${pct(unitRate(e.score_summary?.inclusion_rate_4w))}</b></div>
      </a>`).join('')}</div></div>`;
}

// ---------- report ----------
const skeleton = () => `<div class="r-head"><div class="skeleton" style="height:18px;width:220px"></div><div class="skeleton" style="height:44px;width:80%;margin-top:8px"></div></div>
  <div class="stats">${'<div class="stat skeleton" style="height:112px"></div>'.repeat(4)}</div>
  <div class="grid g2"><div class="card skeleton" style="height:380px"></div><div class="card skeleton" style="height:380px"></div></div>
  <p class="sr-only" role="status">진단을 만드는 중이에요</p>`;

const PERSON = '<svg viewBox="0 0 12 16" aria-hidden="true"><circle cx="6" cy="4" r="3.2"/><path d="M.8 16c0-3.6 2.3-6.4 5.2-6.4s5.2 2.8 5.2 6.4z"/></svg>';
function tenRow(x, cls, label) {
  const n = x.of10 ?? 0, under = !n && x.rate > 0;
  return `<div class="ten-row ${cls}"><div class="ten-name">${label}</div>
    <div class="ten-people" role="img" aria-label="10명 중 ${n}명">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? 'on' : ''}">${PERSON}</i>`).join('')}</div>
    <div class="ten-n"><b>${n}</b>명${under ? '<small>1명 미만</small>' : ''}</div></div>`;
}
function tenCard(t, name, cat) {
  const gap = t.top ? (t.top.of10 ?? 0) - (t.us.of10 ?? 0) : 0;
  const pill = t.top && gap === 0 ? '<span class="pill good">✓ 가장 많이 들려요 (동률)</span>' : !t.top || gap < 0 ? '<span class="pill good">✓ 가장 많이 들려요</span>' : `<span class="pill warn">! ${gap}명 차이</span>`;
  return `<section class="card ten fade-in" aria-labelledby="h-ten">
    <div class="section-title"><h2 id="h-ten">손님 10명이 AI에게 물으면</h2>${pill}</div>
    <p class="desc">“${h(cat || '이 업종')} 추천해 줘”라고 물은 손님 중 답변에서 이름을 듣는 사람 수예요. ${h(cat || '이 업종')} 질문만 따로 본 값이라 위 포함률(모든 질문)과 다를 수 있어요.</p>
    <p class="ten-basis">${h(tenBasis(t))}</p>
    ${tenRow(t.us, 'us', `<b>${h(name)}</b>`)}
    ${t.top ? tenRow(t.top, 'them', `<a href="/b/${encodeURIComponent(t.top.id)}"><b>${h(t.top.name)}</b></a><small>${t.top.rate > t.us.rate ? '가장 많이 들리는 곳' : `${h(name)} 다음으로 많이 들리는 곳`}${t.top.rank ? ` · ${t.top.rank}위` : ''}</small>`) : ''}
  </section>`;
}

const aiList = (list) => list.map((m) => `<span class="ai">${h(m.name)} <b class="num">${m.mentions}/${m.trials}</b></span>`).join('<span class="sep" aria-hidden="true"> · </span>');
/** Questions the AIs disagree on — the app's own view: one AI already says us, others never do. */
function splitCard(splits, name, cat) {
  return `<section class="card split fade-in" aria-labelledby="h-split">
    <div class="section-title"><h2 id="h-split">AI끼리 갈린 질문</h2>${splits.length ? `<span class="pill warn">! ${splits.length}개</span>` : '<span class="pill info">ⓘ 없음</span>'}</div>
    <p class="desc">같은 ${h(cat || '')} 질문인데 어떤 AI는 ${h(josa(name, '을', '를'))} 절반 이상 말하고, 어떤 AI는 한 번도 말하지 않았어요. 한 AI가 이미 추천하는 질문이라 먼저 살펴볼 만해요. 최근 4주 · 앱 계산</p>
    <p class="split-note">질문 하나에 AI마다 4주 동안 4번 안팎만 물어본 결과라 숫자가 작아요. n/4를 그대로 보고 판단하세요.</p>
    ${splits.length ? `<ol class="split-list">${splits.map((x) => `<li>
      <div class="split-q">“${h(x.text)}”</div>
      <div class="split-row"><span class="pill good">✓ 말해요</span><span class="split-ais">${aiList(x.say)}</span></div>
      <div class="split-row"><span class="pill crit">✕ 0번</span><span class="split-ais">${aiList(x.silent)}</span></div>
      <button class="linkish" type="button" data-goto-q="${h(x.slug)}">말한 AI의 답변 보기 ↓</button></li>`).join('')}</ol>`
    : `<p class="empty" style="margin:0">AI들이 ${h(cat || '이 업종')} 질문마다 ${h(josa(name, '을', '를'))} 비슷하게 대해요. 한 AI만 말하고 다른 AI는 안 말하는 질문이 없어요.</p>`}
  </section>`;
}
/** Home example card: the single most split question, in two lines. */
function splitPreview(x, name) {
  return `<div class="preview-split"><div class="preview-k">AI끼리 갈린 질문</div>
    <div class="split-q">“${h(x.text)}”</div>
    <div class="split-row"><span class="pill good">✓ 말해요</span><span class="split-ais">${aiList(x.say.slice(0, 3))}${x.say.length > 3 ? ` 외 ${x.say.length - 3}곳` : ''}</span></div>
    <div class="split-row"><span class="pill crit">✕ 0번</span><span class="split-ais">${aiList(x.silent.slice(0, 3))}${x.silent.length > 3 ? ` 외 ${x.silent.length - 3}곳` : ''}</span></div>
    <p class="preview-note">한 AI는 이미 ${h(josa(name, '을', '를'))} 추천하는 질문이라 먼저 살펴볼 만해요. AI마다 4번 안팎 측정한 값이에요.</p></div>`;
}

/** Nothing to do for the chosen category: say which questions were left out and offer the brand's other categories. */
function todoEmpty(qs, focus, id, ranked) {
  if (!qs.dropped.length) return '<p class="empty">지금은 눈에 띄는 약점이 없어요.</p>';
  const others = [...qs.otherCats, ...ranked].filter((c, i, arr) => c.key !== focus?.key && c.rank && arr.findIndex((x) => x.key === c.key) === i).slice(0, 2);
  return `<div class="empty todo-empty"><p style="margin:0">지금 고른 ${h(focus?.name_ko || '업종')} 질문에서는 근거가 충분한 할 일이 없어요. 이 브랜드가 측정된 ${h(droppedLabel(qs))}(예: “${h(qs.dropped[0].text)}”)는 ${h(focus?.name_ko || '이 업종')} 할 일에 넣지 않았어요.</p>
    ${others.length ? `<p style="margin:10px 0 0">${others.map((c) => `<a class="btn small ghost" href="/b/${encodeURIComponent(id)}?c=${encodeURIComponent(c.key)}">${h(c.name_ko)} 업종으로 보기</a>`).join(' ')}</p>` : ''}</div>`;
}

async function renderReport(id, wanted) {
  $main.innerHTML = skeleton();
  let r;
  try { r = await api('report', wanted ? { id, category: wanted } : { id }); } catch (e) { return showError(e, () => renderReport(id, wanted)); }
  showMode(r.mode, r.stale);
  const ov = r.overview, ent = ov.entity, name = ent.name;
  const focus = (ov.categories || []).find((c) => c.key === r.focus);
  const rows = surfaceRows(r.matrix, ent.id);
  const v = rows.length ? verdict(rows, name) : { tone: 'info', text: focus ? `${josa(name, '은', '는')} ${focus.name_ko} ${focus.total}곳 중 ${focus.rank}위예요` : `${josa(name, '은', '는')} 아직 순위가 매겨진 업종이 없어요` };
  const nb = neighbours(r.rankings, ent.id);
  const instead = insteadOfUs(r.matrix, ent.id);
  const maxExtra = Math.max(1, ...instead.map((x) => x.extra));
  const ten = outOfTen(r.matrix, ent.id);
  const sources = sourceTable(r.citations, ov.sources, ent.score_summary?.mentions_4w);
  const qs = questionsFor(ov.questions, r.focus, ov.categories);
  const splits = splitQuestions(qs.kept, r.matrix?.surfaces);
  const todo = actions({ name, rows, sources, questions: qs.kept, site: ent.site, neighbour: nb, split: splits[0] });
  const surfaceName = Object.fromEntries((r.matrix?.surfaces || []).map((s) => [s.model_id, serviceName(s.model_id, s.name)]));
  const activeQs = (ov.questions || []).filter((q) => q.status !== 'retired');
  const cellsOf = (q) => (q.models || []).filter((m) => !r.matrix?.surfaces?.length || surfaceName[m.model_id]);
  const week = r.rankings?.week_start || ov.runs?.[0]?.week_start || '';
  const ranked = (ov.categories || []).filter((c) => c.rank)
    .sort((a, b) => (a.key === r.focus ? -1 : b.key === r.focus ? 1 : a.rank / a.total - b.rank / b.total)).slice(0, 6);
  const reached = rows.filter((x) => x.mentions > 0).length;
  const summary = ent.score_summary || {};
  const hs = historySeries(r.history);
  const mine = hs.byEntity.get(ent.id) || [];
  const journey = rankJourney(mine);
  const prev = nb.me?.previous_rank;
  const rivals = [nb.above, (r.rankings?.rankings || []).find((x) => x.rank === (nb.me?.rank ?? 0) + 1), ...(ov.co_mentions || []).slice(0, 4)]
    .filter((x, i, arr) => x && x.id !== ent.id && arr.findIndex((y) => y && y.id === x.id) === i).slice(0, 4);
  const nextRival = instead[0] ? { id: instead[0].id, name: instead[0].name, why: `AI ${instead[0].aheadOn}곳이 ${name}보다 이 브랜드를 더 자주 꺼냈어요` }
    : rivals[0] ? { id: rivals[0].id, name: rivals[0].name, why: '순위표에서 가장 가까운 경쟁 브랜드예요' } : null;

  // chart series: me, the one above/below, the leader; others faint
  const leader = (r.history?.entities || []).find((e) => e.current_rank === 1);
  const strongIds = [ent.id, nb.above?.id || rivals[0]?.id, leader?.id !== ent.id ? leader?.id : null].filter(Boolean);
  const colors = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  const series = (r.history?.entities || []).map((e) => ({
    name: e.name, points: hs.byEntity.get(e.id) || [], strong: strongIds.includes(e.id), color: colors[strongIds.indexOf(e.id)] || 'var(--faint)',
  })).sort((a, b) => Number(a.strong) - Number(b.strong));

  { const m = reportMeta(r, ent.id); setMeta(m.title, m.desc); }
  $main.innerHTML = `
  <section class="r-head fade-in" aria-labelledby="verdict">
    <div class="eyebrow"><b>${h(name)}</b>${focus ? `<span>${h(focus.name_ko)}</span>` : ''}${week ? `<span>${h(week)} 주간판</span>` : ''}<span class="pill ${v.tone}">${TONE[v.tone][0]} ${TONE[v.tone][1]}</span></div>
    <h1 id="verdict">${h(v.text)}</h1>
    ${ranked.length > 1 ? `<div class="tabs" aria-label="업종 고르기">${ranked.map((c) => `<a class="tab" href="/b/${encodeURIComponent(ent.id)}?c=${encodeURIComponent(c.key)}" aria-current="${c.key === r.focus}">${h(c.name_ko)} ${c.rank}위</a>`).join('')}</div>` : ''}
    <div class="r-actions">
      <button class="btn small" type="button" id="card">공유 이미지 만들기</button>
      <button class="btn small ghost" type="button" id="share">요약 복사</button>
      <button class="btn small ghost" type="button" id="copylink">링크 복사</button>
      ${rivals[0] ? `<a class="btn small ghost" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(rivals[0].id)}">${h(rivals[0].name)}와 맞대결 →</a>` : ''}
      ${grLink(ent, r.mode)}
    </div>
  </section>

  <section class="stats fade-in" aria-label="핵심 숫자">
    <div class="stat"><div class="label">${h(focus?.name_ko || '업종')} 순위</div>
      <div class="value">${focus ? `${focus.rank}<small>위 / ${fmt(focus.total)}곳</small>` : '–'}</div>
      <div class="note">${prev ? (prev > focus?.rank ? `<span class="delta up">▲${prev - focus.rank}</span> 지난주 ${prev}위` : prev < focus?.rank ? `<span class="delta down">▼${focus.rank - prev}</span> 지난주 ${prev}위` : `지난주와 같음`) : ''} ${spark(mine.map((p) => p.rank))}</div></div>
    <div class="stat"><div class="label">AI 답변 포함률 · 4주</div>
      <div class="value">${pct(unitRate(summary.inclusion_rate_4w))}</div>
      <div class="note">측정된 모든 질문 ${fmt(summary.trials_4w)}번 중 ${fmt(summary.mentions_4w)}번 언급</div></div>
    <div class="stat"><div class="label">추천해 준 AI</div>
      <div class="value">${rows.length ? `${reached}<small>/${rows.length}곳</small>` : '–'}</div>
      <div class="note">최근 4주 한 번 이상 이름을 말한 AI</div></div>
    <div class="stat"><div class="label">${nb.above ? `${nb.above.rank}위와 점수 차` : nb.me ? '2위와 점수 차' : '점수'}</div>
      <div class="value">${nb.above ? fmt(nb.gap) : nb.me ? fmt(+(nb.me.score - (r.rankings.rankings[1]?.score ?? 0)).toFixed(2)) : '–'}<small>${nb.me ? '점' : ''}</small></div>
      <div class="note">${nb.above ? `${h(nb.above.name)} 바로 아래` : nb.me ? '1위를 지키는 중' : '순위표에 없음'} · GenRank.com 점수</div></div>
  </section>

  ${ten ? tenCard(ten, name, focus?.name_ko) : ''}

  ${qs.kept.length && rows.length ? splitCard(splits, name, focus?.name_ko) : ''}

  ${rows.length ? `<section class="card instead fade-in" aria-labelledby="h-instead">
    <div class="section-title"><h2 id="h-instead">AI가 ${h(name)} 대신 꺼낸 이름</h2>${instead.length ? `<span class="pill warn">! ${instead.length}곳</span>` : '<span class="pill good">✓ 없음</span>'}</div>
    <p class="desc">최근 4주 같은 ${h(focus?.name_ko || '')} 질문에서 AI가 ${h(name)}보다 더 자주 말한 브랜드. AI마다 더 언급된 횟수를 더한 순서 · 상위 ${(r.matrix?.rows?.length || 1) - 1}곳 기준 · 앱 계산</p>
    ${instead.length ? `<ol class="instead-list">${instead.map((x, i) => `<li>
      <span class="instead-n" aria-hidden="true">${i + 1}</span>
      <div class="instead-who"><a href="/b/${encodeURIComponent(x.id)}"><b>${h(x.name)}</b></a>${x.rank ? ` <small>${x.rank}위</small>` : ''}
        <div class="instead-why">AI ${x.of}곳 중 ${x.aheadOn}곳에서 앞섬${x.top ? ` · 차이가 가장 큰 곳: ${h(x.top.name)} ${pct(x.top.them)} vs 우리 ${pct(x.top.us)}` : ''}</div></div>
      <div class="instead-bar" role="img" aria-label="우리보다 ${x.extra}번 더 언급"><span class="track"><span class="fill rival" data-w="${Math.round((x.extra / maxExtra) * 100)}"></span></span><b class="num">+${fmt(x.extra)}번</b></div>
      <a class="linkish instead-go" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(x.id)}">맞대결 →</a></li>`).join('')}</ol>`
      : `<p class="empty" style="margin:0">상위 브랜드 중 어느 AI에서도 ${h(name)}보다 자주 언급된 곳이 없어요.</p>`}
  </section>` : ''}

  <div class="grid g2 r-body">
    <section class="card" aria-labelledby="h-surface">
      <h2 id="h-surface">AI별 성적</h2>
      <p class="desc">최근 4주(${h(md(r.matrix?.window?.from_week))}–${h(md(r.matrix?.window?.to_week))}) ${h(focus?.name_ko || '')} 질문에 AI마다 답한 횟수 중 ${h(name)} 언급 횟수</p>
      ${rows.length ? `<div class="legend"><span><i style="background:var(--s1)"></i>${h(name)}</span>${rows[0].rival ? `<span><i style="background:var(--s2)"></i>${rows[0].rival.rank}위 ${h(rows[0].rival.name)}</span>` : ''}</div>${surfaceBars(rows, name)}` : '<p class="empty">이 업종의 AI별 데이터가 아직 없어요.</p>'}
    </section>
    <section class="card" aria-labelledby="h-todo">
      <h2 id="h-todo">오늘 할 일</h2>
      <p class="desc">위 숫자에서 바로 나온 다음 단계와 그 근거</p>
      ${todo.length ? `<ol class="todo">${todo.map((a) => `<li><b>${h(a.title)}</b><div class="why">${h(a.why)}</div>${howFor(a, r, name)}</li>`).join('')}</ol>` : todoEmpty(qs, focus, ent.id, ranked)}
      ${todo.length && qs.dropped.length ? `<p class="hint todo-note">할 일은 ${h(focus?.name_ko || '이 업종')} 질문에서만 골랐어요. ${h(droppedLabel(qs))}는 해당 업종 버튼에서 볼 수 있어요.</p>` : ''}
    </section>
  </div>

  <section class="card" style="margin-top:16px" aria-labelledby="h-hist">
    <div class="section-title"><h2 id="h-hist">순위 흐름 · ${hs.weeks.length}주</h2>${journey ? `<span class="pill info">ⓘ ${md(journey.fromWeek)} ${journey.from}위 → ${md(journey.toWeek)} ${journey.to}위</span>` : ''}</div>
    <p class="desc">${h(focus?.name_ko || '')} 상위 10개 브랜드의 주간 순위. 색이 있는 선: ${h(name)}${strongIds[1] ? `, ${h(series.find((s) => s.color === 'var(--s2)')?.name || '')}` : ''}${strongIds[2] ? `, 1위 ${h(leader?.name || '')}` : ''}. 방법론 버전이 바뀐 주가 섞여 있어요(4.x→7.x, GenRank.com 기준 비교 가능).</p>
    ${r.history ? rankLines({ weeks: hs.weeks, series, width: chartW(760), label: `${name} 순위 추이` }) : '<p class="empty">순위 흐름을 불러오지 못했어요.</p>'}
  </section>

  <section class="card" aria-labelledby="h-q">
    <h2 id="h-q">AI가 실제로 한 말</h2>
    <p class="desc">${h(josa(name, '이', '가'))} 측정된 질문 (최근 4주 포함률 순). 칸은 AI별 언급/질문 횟수예요.</p>
    ${activeQs.length ? activeQs.map((q, qi) => `${qi === 5 ? `<details class="more"><summary>질문 ${activeQs.length - 5}개 더 보기</summary>` : ''}
      <div class="q" id="q-${h(q.slug)}">
        <div class="q-head"><div class="q-text">“${h(q.text)}”</div>
          <span class="pill ${unitRate(q.inclusion_rate_4w) >= 0.5 ? 'good' : unitRate(q.inclusion_rate_4w) > 0 ? 'warn' : 'crit'}">${pct(unitRate(q.inclusion_rate_4w))}</span></div>
        <div class="q-meta">${cellsOf(q).map((m) => `<span class="cell ${m.trials ? (m.mentions ? 'hit' : 'miss') : ''}">${h(surfaceName[m.model_id] || serviceName(m.model_id))} ${m.mentions}/${m.trials}</span>`).join('')}</div>
        <button class="linkish" type="button" data-answers="${h(q.slug)}" aria-expanded="false">AI 답변 원문 보기</button>
        <div class="answers-slot"></div>
      </div>`).join('') + (activeQs.length > 5 ? '</details>' : '') : '<p class="empty">이 브랜드가 측정된 질문이 아직 없어요.</p>'}
  </section>

  <div class="grid g2" style="margin-top:16px">
    <section class="card" aria-labelledby="h-rank">
      <h2 id="h-rank">경쟁 구도</h2>
      <p class="desc">${h(r.rankings?.category?.name_ko || focus?.name_ko || '')} 순위 (${h(r.rankings?.week_start || '')} 주간판, 지난판 대비)</p>
      ${r.rankings ? `<div class="table-wrap"><table><thead><tr><th class="num">순위</th><th>변동</th><th>브랜드</th><th class="num">점수</th><th></th></tr></thead><tbody>
        ${r.rankings.rankings.map((x) => { const c = rankChange(x); return `<tr class="${x.id === ent.id ? 'me' : ''}"><td class="num">${x.rank}</td><td><span class="chg ${c.dir}">${c.label}</span></td><td>${x.id === ent.id ? h(x.name) : `<a href="/b/${encodeURIComponent(x.id)}">${h(x.name)}</a>`}</td><td class="num">${fmt(x.score)}</td><td>${x.id === ent.id ? '' : `<a class="linkish" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(x.id)}" aria-label="${h(x.name)}와 맞대결">비교</a>`}</td></tr>`; }).join('')}
        ${!nb.me && focus ? `<tr class="me"><td class="num">${focus.rank}</td><td></td><td>${h(name)}</td><td class="num">${fmt(focus.score)}</td><td></td></tr>` : ''}
      </tbody></table></div>` : '<p class="empty">순위를 불러오지 못했어요.</p>'}
      ${(ov.co_mentions || []).length ? `<h3 style="font-size:15px;margin:18px 0 8px">같은 답변에 자주 함께 나온 브랜드</h3>
        <div class="chips">${ov.co_mentions.slice(0, 8).map((c) => `<a class="chip" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(c.id)}">${h(c.name)} <small>${c.answers}회 · 비교</small></a>`).join('')}</div>` : ''}
    </section>
    <section class="card" aria-labelledby="h-src">
      <h2 id="h-src">AI가 참고하는 사이트</h2>
      <p class="desc">출처로 인용된 비율: 업종 전체 답변(${h(r.citations?.week_start || '–')} 주) 대비, ${h(josa(name, '이', '가'))} 나온 답변(4주) 대비 · 앱 계산</p>
      ${sources.length ? `<div class="table-wrap"><table><thead><tr><th>사이트</th><th class="num">업종 전체</th><th class="num">우리 답변</th><th>상태</th></tr></thead><tbody>
        ${sources.slice(0, 10).map((s) => `<tr><td>${h(s.domain)}<br><small class="sub">${h(TYPE_KO[s.type] || s.type || '')}</small></td><td class="num">${pct(s.catShare)}<br><small class="sub">${fmt(s.responses)}건</small></td><td class="num">${pct(s.ourShare)}<br><small class="sub">${fmt(s.ours)}건</small></td>
          <td>${{ ok: '<span class="pill good">✓ 충분</span>', low: '<span class="pill warn">! 부족</span>', none: '<span class="pill crit">! 없음</span>', info: '<span class="pill info">ⓘ 기타</span>' }[s.status]}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">이 업종의 인용 데이터가 아직 없어요.</p>'}
    </section>
  </div>

  <section class="next fade-in" aria-labelledby="h-next">
    <div class="next-head"><p class="next-kicker">다음 한 걸음</p><h2 id="h-next">${h(name)} 결과를 어떻게 쓸까요?</h2></div>
    <div class="next-grid">
      ${nextRival ? `<a class="next-tile" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(nextRival.id)}"><span class="next-n">1</span><b>${h(nextRival.name)}와 맞대결</b><span>${nextRival.why}</span><em>비교 열기 →</em></a>` : ''}
      <button class="next-tile" type="button" id="next-send"><span class="next-n">${nextRival ? 2 : 1}</span><b>팀·거래처에 결과 보내기</b><span>결론 한 줄, 순위, 링크, 출처를 메신저에 바로 붙일 수 있게 정리해요</span><em>${navigator.share ? '공유하기' : '문구 복사'} →</em></button>
      <div class="next-tile next-search"><span class="next-n">${nextRival ? 3 : 2}</span><b>경쟁사·거래처도 진단</b><span>이름만 넣으면 같은 성적표가 나와요</span>${searchForm('next-q', '브랜드 이름')}</div>
    </div>
  </section>

  <details class="meta"><summary>데이터 기준 보기</summary>
    <ul>
      <li>데이터: GenRank.com API v2 (${r.mode === 'sample' ? '샘플 데이터 — 가상의 브랜드' : '실데이터'}), 한국 인덱스</li>
      <li>순위: ${h(r.rankings?.week_start || '–')} 주간판, 방법론 ${h(r.rankings?.methodology_version || '–')} · 순위 흐름: ${h(hs.weeks[0] || '–')} ~ ${h(hs.weeks.at(-1) || '–')}</li>
      <li>AI별 성적·질문별 칸: 최근 4주(${h(r.matrix?.window?.from_week || '–')} ~ ${h(r.matrix?.window?.to_week || '–')})의 언급/질문 횟수. 비율은 이 앱이 나눈 값</li>
      <li>측정 상태: ${h((ov.runs || []).slice(0, 2).map((x) => `${x.week_start} ${x.scope} ${x.status}`).join(', ') || '–')}</li>
      ${r.partial?.length ? `<li>일부 못 불러옴: ${h(r.partial.join(', '))}</li>` : ''}
    </ul>
  </details>`;
  growBars();

  const url = location.href;
  const msg = () => shareText({ name, category: focus?.name_ko, rank: focus?.rank, total: focus?.total, verdictText: v.text, url, week, invite: `https://${SITE}/` });
  document.getElementById('share').onclick = () => copy(msg());
  document.getElementById('next-send').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: `${name} AI 추천 성적표`, text: msg() }); toast('공유했어요'); } catch { /* cancelled */ } return; }
    copy(msg());
  };
  document.getElementById('copylink').onclick = () => copy(url);
  document.getElementById('card').onclick = async () => {
    await shareCard({ kicker: `AI 추천 성적표 · ${week} 주간판`, title: name, verdict: v.text,
      stat: focus ? `${focus.name_ko} ${fmt(focus.total)}곳 중 ${focus.rank}위 · 4주 포함률 ${pct(unitRate(summary.inclusion_rate_4w))}` : '',
      rows: rows.map((x) => ({ name: x.name, a: x.rate })), url: SITE,
      instead: instead[0] ? { us: name, them: instead[0].name, aheadOn: instead[0].aheadOn } : null, ten }, `ai-report-${ent.slug || 'brand'}.png`, toast);
  };
  $main.querySelectorAll('[data-answers]').forEach((b) => { b.onclick = () => toggleAnswers(b, name, ent.aliases || [], surfaceName); });
  $main.querySelectorAll('[data-goto-q]').forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(`q-${b.dataset.gotoQ}`);
      const more = el?.closest('details'); if (more) more.open = true;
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
    const u = s?.urls?.[0];
    return u ? `<div class="how">AI가 인용한 이 사이트의 페이지 예: <a href="${h(u.url)}" target="_blank" rel="noopener nofollow">${h(u.title || u.url)}</a></div>` : '';
  }
  if (a.kind === 'question') return `<div class="how"><button class="linkish" type="button" data-goto-q="${h(a.slug)}">이 질문의 AI 답변 보기 ↓</button></div>`;
  if (a.kind === 'rival') return `<div class="how"><a class="linkish" href="/vs/${encodeURIComponent(r.overview.entity.id)}/${encodeURIComponent(neighbours(r.rankings, r.overview.entity.id).above?.id || '')}">맞대결로 차이 보기 →</a></div>`;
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
  const order = (res.models || []).map((m) => m.model_id);
  const resp = (res.responses || []).slice().sort((a, b) => order.indexOf(a.model_id) - order.indexOf(b.model_id));
  const label = (id) => surfaceName[id] || serviceName(id, (res.models || []).find((m) => m.model_id === id)?.name);
  const ok = resp.filter((x) => x.status === 'ok');
  const hit = (x) => (x.entities || []).some((e) => names.includes(e.name));
  const said = ok.filter(hit);
  const others = {};
  for (const x of ok) for (const e of x.entities || []) if (!names.includes(e.name)) others[e.name] = (others[e.name] || 0) + 1;
  const topOthers = Object.entries(others).sort((a, b) => b[1] - a[1]).slice(0, 3);
  slot.innerHTML = `<div class="answers fade-in">
    <div class="answer-body" style="padding-bottom:0"><b>${h(res.week_start)} 주</b> · 답변한 AI ${ok.length}곳 중 <b>${said.length}곳</b>이 ${h(josa(name, '을', '를'))} 언급${topOthers.length ? ` · 많이 함께/대신 나온 곳: ${topOthers.map(([n, c]) => `${h(n)}(${c})`).join(', ')}` : ''}</div>
    <div class="answer-tabs" role="tablist">${resp.map((x, i) => `<button role="tab" type="button" aria-selected="false" data-i="${i}">${hit(x) ? '✓ ' : x.status === 'ok' ? '✕ ' : '— '}${h(label(x.model_id))}</button>`).join('')}</div>
    <div class="answer-body" data-body></div></div>`;
  const body = slot.querySelector('[data-body]');
  const show = (i) => {
    const x = resp[i];
    slot.querySelectorAll('[role=tab]').forEach((t) => t.setAttribute('aria-selected', String(Number(t.dataset.i) === i)));
    if (!x) { body.innerHTML = '<p class="hint">답변이 없어요.</p>'; return; }
    if (x.status !== 'ok') { body.innerHTML = `<p class="hint">${x.status === 'empty' ? '이 주에는 이 AI가 답변을 보여 주지 않았어요.' : '이 주에는 측정에 실패했어요.'}</p>`; return; }
    const ents = (x.entities || []).slice().sort((a, b) => a.rank - b.rank);
    body.innerHTML = `
      <p style="margin:0 0 8px;font-size:14px"><b>이 답변이 꼽은 곳:</b> ${ents.length ? ents.map((e) => (names.includes(e.name) ? `<mark><b>${e.rank}. ${h(e.name)}</b></mark>` : `${e.rank}. ${h(e.name)}`)).join(' · ') : '없음'}</p>
      <div class="answer-text">${highlightAnswer(x.response_text, names)}</div>
      ${(x.citations || []).length ? `<div class="cites">인용: ${x.citations.slice(0, 6).map((c) => `<a href="${h(c.url)}" target="_blank" rel="noopener nofollow">${h(c.domain)}</a>`).join(' · ')}</div>` : ''}`;
  };
  slot.querySelectorAll('[role=tab]').forEach((t) => { t.onclick = () => show(Number(t.dataset.i)); });
  show(Math.max(0, resp.findIndex(hit)));
}

// ---------- vs ----------
async function renderVsPick(a) {
  document.title = '경쟁사 맞대결 · AI 추천 성적표';
  if (!a) {
    let f = null;
    try { f = await api('featured'); showMode(f.mode, f.stale); } catch { /* optional */ }
    $main.innerHTML = `<section class="fade-in" style="max-width:720px;margin:0 auto;text-align:center;padding:24px 0">
      <h1 style="font-size:var(--fs-3xl);margin:0 0 8px">AI는 누구를 더 자주 추천할까?</h1>
      <p class="lead">두 브랜드를 AI별 언급, 주간 순위 흐름, 질문별 포함률, 인용 출처로 나란히 비교해요.</p>
      ${searchForm('vs-q', '첫 번째 브랜드 이름', '')}
      ${f?.vsExample ? `<p class="hint" style="margin-top:18px">예시: <a href="/vs/${encodeURIComponent(f.vsExample[0].id)}/${encodeURIComponent(f.vsExample[1].id)}">${h(f.vsExample[0].name)} vs ${h(f.vsExample[1].name)}</a></p>` : ''}
    </section>`;
    // first brand search goes to a report-free picker: reuse search, then come back here with the id
    $main.querySelector('[data-search]').addEventListener('submit', (e) => {
      e.stopImmediatePropagation(); e.preventDefault();
      const q = new FormData(e.target).get('q')?.toString().trim();
      if (q) nav(`/search?q=${encodeURIComponent(q)}&for=__pickA`);
    }, true);
    return;
  }
  $main.innerHTML = skeleton();
  let r;
  try { r = await api('report', { id: a }); } catch (e) { return showError(e, () => renderVsPick(a)); }
  showMode(r.mode, r.stale);
  const ent = r.overview.entity;
  const cands = [...(r.rankings?.rankings || []).filter((x) => x.id !== ent.id).slice(0, 6), ...(r.overview.co_mentions || []).slice(0, 6)]
    .filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i).slice(0, 10);
  $main.innerHTML = `<section class="fade-in" style="max-width:760px;margin:0 auto">
    <h1 style="font-size:var(--fs-3xl);margin:0 0 6px">${h(ent.name)}와 누구를 비교할까요?</h1>
    <p class="lead">같은 업종 상위 브랜드와 같은 답변에 자주 함께 나온 브랜드예요.</p>
    <div class="chips" style="margin-bottom:20px">${cands.map((c) => `<a class="chip" href="/vs/${encodeURIComponent(ent.id)}/${encodeURIComponent(c.id)}">${h(c.name)}${c.rank ? ` <small>${c.rank}위</small>` : c.answers ? ` <small>함께 ${c.answers}회</small>` : ''}</a>`).join('')}</div>
    ${searchForm('vs-q2', '다른 브랜드 직접 찾기', ent.id)}
  </section>`;
}

async function renderVs(a, b, wanted) {
  $main.innerHTML = skeleton();
  let r;
  try { r = await api('vs', wanted ? { a, b, category: wanted } : { a, b }); } catch (e) { return showError(e, () => renderVs(a, b, wanted)); }
  showMode(r.mode, r.stale);
  const A = r.a.entity, B = r.b.entity;
  if (!r.focus) {
    $main.innerHTML = `<div class="empty fade-in"><h1 style="font-size:22px;color:var(--ink)">${h(A.name)}와 ${h(B.name)}는 같은 업종 순위에 함께 있지 않아요</h1><p>같은 업종에서 순위가 매겨진 브랜드끼리 비교할 수 있어요.</p><p><a class="btn ghost" href="/vs/${encodeURIComponent(A.id)}">다른 상대 고르기</a></p></div>`;
    return;
  }
  const catA = r.a.categories.find((c) => c.key === r.focus), catB = r.b.categories.find((c) => c.key === r.focus);
  const rows = vsRows(r.matrix, A.id, B.id);
  const vv = vsVerdict(rows, A.name, B.name);
  const hs = historySeries(r.history);
  let bPoints = hs.byEntity.get(B.id);
  if (!bPoints && r.historyB) bPoints = (r.historyB.categories.find((c) => c.category.key === r.focus)?.points || []).map((p) => ({ week: p.week_start, rank: p.rank }));
  const series = [
    { name: A.name, points: hs.byEntity.get(A.id) || [], strong: true, color: 'var(--s1)' },
    { name: B.name, points: bPoints || [], strong: true, color: 'var(--s2)' },
  ];
  const qa = new Map((r.a.questions || []).filter((q) => q.status !== 'retired').map((q) => [q.slug, q]));
  const qb = new Map((r.b.questions || []).filter((q) => q.status !== 'retired').map((q) => [q.slug, q]));
  const qs = [...new Set([...qa.keys(), ...qb.keys()])].map((s) => ({ slug: s, text: (qa.get(s) || qb.get(s)).text, a: unitRate(qa.get(s)?.inclusion_rate_4w ?? null), b: unitRate(qb.get(s)?.inclusion_rate_4w ?? null) }))
    .sort((x, y) => Math.abs((y.a ?? 0) - (y.b ?? 0)) - Math.abs((x.a ?? 0) - (x.b ?? 0))).slice(0, 8);
  const sa = new Map((r.a.sources || []).map((s) => [s.domain, s])), sb = new Map((r.b.sources || []).map((s) => [s.domain, s]));
  const doms = [...new Set([...sa.keys(), ...sb.keys()])].map((d) => ({ d, type: (sa.get(d) || sb.get(d)).type, a: sa.get(d)?.answers || 0, b: sb.get(d)?.answers || 0 }))
    .filter((x) => x.type !== 'other').sort((x, y) => y.a + y.b - (x.a + x.b)).slice(0, 8);
  const onlyB = doms.filter((x) => x.a === 0 && x.b > 0);
  const tabs = (r.shared || []).slice(0, 6);
  const shareUrl = location.href;

  { const m = vsMeta(r); setMeta(m.title, m.desc); }
  $main.innerHTML = `
  <div class="eyebrow fade-in" style="margin-bottom:8px"><span>AI 추천 맞대결</span><span>${h(catA?.name_ko || '')}</span><span>최근 4주</span></div>
  <h1 class="fade-in" style="font-size:var(--fs-3xl);margin:0 0 14px;line-height:1.25">${h(vv.text)}</h1>
  ${tabs.length > 1 ? `<div class="tabs" style="margin-bottom:14px">${tabs.map((c) => `<a class="tab" href="/vs/${encodeURIComponent(A.id)}/${encodeURIComponent(B.id)}?c=${encodeURIComponent(c.key)}" aria-current="${c.key === r.focus}">${h(c.name_ko)}</a>`).join('')}</div>` : ''}
  <section class="vs-head fade-in">
    <div class="vs-side a"><div class="nm">${h(A.name)}</div><div class="meta">${h(catA?.name_ko || '')} ${catA?.rank ?? '–'}위 / ${fmt(catA?.total)}곳</div><div class="big">${vv.aw}<small style="font-size:15px;color:var(--muted)"> AI 우세</small></div><a class="linkish" href="/b/${encodeURIComponent(A.id)}">성적표 보기</a>${grLink(A, r.mode, ' · GenRank.com ↗', 'linkish')}</div>
    <div class="vs-badge" aria-hidden="true">VS</div>
    <div class="vs-side b"><div class="nm">${h(B.name)}</div><div class="meta">${h(catB?.name_ko || '')} ${catB?.rank ?? '–'}위 / ${fmt(catB?.total)}곳</div><div class="big">${vv.bw}<small style="font-size:15px;color:var(--muted)"> AI 우세</small></div><a class="linkish" href="/b/${encodeURIComponent(B.id)}">성적표 보기</a>${grLink(B, r.mode, ' · GenRank.com ↗', 'linkish')}</div>
  </section>
  <div class="r-actions" style="margin-bottom:16px">
    <button class="btn small" type="button" id="card">공유 이미지 만들기</button>
    <button class="btn small ghost" type="button" id="copylink">링크 복사</button>
    <a class="btn small ghost" href="/vs/${encodeURIComponent(B.id)}/${encodeURIComponent(A.id)}">⇄ 좌우 바꾸기</a>
  </div>
  <div class="grid g2 vs-top">
    <section class="card"><h2>AI별 언급률</h2><p class="desc">${h(catA?.name_ko || '')} 질문에 AI마다 답한 횟수 중 언급 비율 (4주, 앱 계산)</p>
      <div class="legend"><span><i style="background:var(--s1)"></i>${h(A.name)}</span><span><i style="background:var(--s2)"></i>${h(B.name)}</span></div>
      ${rows.length ? dumbbell({ rows, aName: A.name, bName: B.name }) : '<p class="empty">비교할 AI별 데이터가 없어요.</p>'}</section>
    <section class="card"><h2>순위 흐름</h2><p class="desc">${h(catA?.name_ko || '')} 주간 순위 (${hs.weeks.length}주)</p>
      ${rankLines({ weeks: hs.weeks, series, height: 330, width: chartW(520), label: `${A.name}와 ${B.name} 순위 추이` })}</section>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <section class="card"><h2>질문별 포함률</h2><p class="desc">차이가 큰 질문 순. 한쪽만 측정된 질문은 – 로 표시</p>
      <div class="table-wrap"><table><thead><tr><th>질문</th><th class="num">${h(A.name)}</th><th class="num">${h(B.name)}</th></tr></thead><tbody>
      ${qs.map((q) => `<tr><td>“${h(q.text)}”</td><td class="num ${q.a > (q.b ?? -1) ? 'win-a' : ''}"><b>${pct(q.a)}</b></td><td class="num ${q.b > (q.a ?? -1) ? 'win-b' : ''}"><b>${pct(q.b)}</b></td></tr>`).join('')}
      </tbody></table></div></section>
    <section class="card"><h2>AI가 인용한 사이트</h2><p class="desc">각 브랜드가 나온 답변(4주)이 인용한 횟수${onlyB.length ? ` · <b>${h(B.name)}</b> 답변에만 나온 사이트 ${onlyB.length}곳` : ''}</p>
      <div class="table-wrap"><table><thead><tr><th>사이트</th><th class="num">${h(A.name)}</th><th class="num">${h(B.name)}</th></tr></thead><tbody>
      ${doms.map((x) => `<tr><td>${h(x.d)}<br><small class="sub">${h(TYPE_KO[x.type] || x.type)}</small></td><td class="num">${x.a}</td><td class="num">${x.b}${x.a === 0 && x.b > 0 ? ' <span class="pill warn">! B만</span>' : ''}</td></tr>`).join('')}
      </tbody></table></div></section>
  </div>`;
  document.getElementById('copylink').onclick = () => copy(shareUrl);
  document.getElementById('card').onclick = async () => {
    await shareCard({ kicker: `AI 추천 맞대결 · ${catA?.name_ko || ''}`, title: `${A.name} vs ${B.name}`, verdict: vv.text,
      stat: `AI 우세 ${vv.aw} : ${vv.bw}${vv.tie ? ` (동률 ${vv.tie})` : ''}`, rows: rows.map((x) => ({ name: x.name, a: x.a, b: x.b })), aLabel: A.name, bLabel: B.name, url: SITE,
      vsTen: (() => { const t = vsOutOfTen(r.matrix, A.id, B.id); return t && { a: { ...t.a, name: A.name }, b: { ...t.b, name: B.name } }; })() }, 'ai-vs.png', toast);
  };
}

// ---------- weekly ----------
async function renderWeekly(cat) {
  $main.innerHTML = `<div class="skeleton" style="height:44px;width:60%"></div><div class="grid g2" style="margin-top:16px"><div class="card skeleton" style="height:320px"></div><div class="card skeleton" style="height:320px"></div></div>`;
  let r;
  try { r = await api('weekly', cat ? { category: cat } : {}); } catch (e) { return showError(e, () => renderWeekly(cat)); }
  showMode(r.mode, r.stale);
  const boards = r.boards.filter((b) => b.rankings);
  const mv = movers(boards, 6);
  const week = boards[0]?.week_start || '';
  const hs = historySeries(r.history);
  const focusBoard = boards.find((b) => b.category.key === r.focus);
  const colors = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  const series = (r.history?.entities || []).filter((e) => e.current_rank && e.current_rank <= 10)
    .map((e) => ({ name: e.name, points: hs.byEntity.get(e.id) || [], strong: e.current_rank <= 3, color: colors[e.current_rank - 1] || 'var(--faint)' }))
    .sort((a, b) => Number(a.strong) - Number(b.strong));
  const top = mv.up[0];
  setMeta('이번 주 AI 추천 순위 변동', `${top ? `이번 주 가장 크게 오른 곳은 ${top.category.name_ko}의 ${top.name}(▲${top.delta}). ` : ''}업종별 AI 추천 순위 레이스. 출처: GenRank.com`);
  const moverList = (list, kind) => list.length ? list.map((x) => `<div class="mover"><div class="big ${kind === 'up' ? 'delta up' : kind === 'down' ? 'delta down' : ''}">${kind === 'up' ? `▲${x.delta}` : kind === 'down' ? `▼${-x.delta}` : 'NEW'}</div>
    <div style="flex:1;min-width:0"><div class="nm"><a href="/b/${encodeURIComponent(x.id)}" style="color:inherit">${h(x.name)}</a></div><div class="sub">${h(x.category.name_ko)} ${x.previous_rank ? `${x.previous_rank}위 → ` : ''}${x.rank}위</div></div></div>`).join('') : '<p class="empty">없음</p>';
  $main.innerHTML = `
  <div class="eyebrow fade-in"><span>주간 변동</span><span>${h(week)} 주간판 vs 지난판</span><span>${boards.length}개 업종</span></div>
  <h1 class="fade-in" style="font-size:var(--fs-3xl);margin:6px 0 16px;line-height:1.25">${top ? `이번 주 가장 크게 오른 곳은 ${h(top.category.name_ko)}의 ${h(top.name)} (▲${top.delta})` : '이번 주 순위 변동'}</h1>
  <div class="grid g2">
    <section class="card"><h2>가장 많이 오른 브랜드</h2><p class="desc">각 업종 상위 20위 안, 지난판 대비</p>${moverList(mv.up, 'up')}</section>
    <section class="card"><h2>가장 많이 내린 브랜드</h2><p class="desc">각 업종 상위 20위 안, 지난판 대비</p>${moverList(mv.down, 'down')}</section>
  </div>
  <section class="card" style="margin-top:16px">
    <div class="section-title"><h2>${h(focusBoard?.category?.name_ko || '')} 순위 레이스 · ${hs.weeks.length}주</h2></div>
    <p class="desc">현재 상위 10개 브랜드의 주간 순위. 1~3위는 색으로 표시</p>
    <div class="tabs" style="margin-bottom:12px">${boards.map((b) => `<a class="tab" href="/weekly?c=${encodeURIComponent(b.category.key)}" aria-current="${b.category.key === r.focus}">${h(b.category.name_ko)}</a>`).join('')}</div>
    ${r.history ? rankLines({ weeks: hs.weeks, series, height: 300, width: chartW(960), label: '순위 레이스' }) : '<p class="empty">이 업종의 순위 흐름은 아직 준비되지 않았어요.</p>'}
  </section>
  <section class="boards" style="margin-top:16px">${boards.map((b) => `<div class="card"><h2 style="font-size:17px">${h(b.category.name_ko)}</h2><p class="desc">${h(b.week_start)} · ${boardCount(b.total, Math.min(8, b.rankings.length))}</p>
    <table><tbody>${b.rankings.slice(0, 8).map((x) => { const c = rankChange(x); return `<tr><td class="num" style="width:28px">${x.rank}</td><td><a href="/b/${encodeURIComponent(x.id)}">${h(x.name)}</a></td><td class="num"><span class="chg ${c.dir}">${c.label}</span></td></tr>`; }).join('')}</tbody></table></div>`).join('')}</section>`;
}

route();
