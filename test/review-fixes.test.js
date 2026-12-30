// Fixes from the 2026-12-31 blind review: relevant to-dos, matching numbers, home/404 screens, server-rendered body.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { questionCategory, questionsFor, droppedLabel, actions, outOfTen, tenBasis, boardCount, knownRoute } from '../public/insights.js';
import { reportBody, vsBody, injectBody } from '../lib/ssr.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Starbucks-like brand: measured in coffee (focus), cafes, telecom and bags.
const CATS = [{ key: 'products-food-coffee', name_ko: '커피', rank: 1, total: 518 }, { key: 'places-cafes', name_ko: '카페 및 베이커리', rank: 7, total: 300 },
  { key: 'services-telecom-mobile', name_ko: '이동통신', rank: 24, total: 80 }, { key: 'products-food', name_ko: '식품 및 음료', rank: 35, total: 900 },
  { key: 'products-fashion-bags', name_ko: '핸드백 및 지갑', rank: 43, total: 200 }, { key: 'services-telecom', name_ko: '통신', rank: 65, total: 120 }];
const Q = (slug, text, r, status = 'active') => ({ slug, text, inclusion_rate_4w: r, status });
const QUESTIONS = [
  Q('coffee-brands-ko', '가장 좋은 커피 브랜드는?', 0.77),
  Q('cafes-best-general', '카페 프랜차이즈 순위 알려줘', 0.46),
  Q('food-best-general-6', '인기 있는 음료 브랜드 순위 알려줘', 0.23),
  Q('fashion-bags-best-canvas-bags', '캔버스 토트백 유명한 브랜드 추천해 줘', 0.23),
  Q('food-coffee-best-capsule-coffee', '맛있는 캡슐 커피 추천해 줘', 0.15),
  Q('telecom-best-general-8', '통신사 멤버십 혜택 제일 좋은 곳 어디야?', 0.05),
  Q('cafe-chains-working-outside-office-ko', '노트북 작업하기 좋은 카페 브랜드는?', 0, 'retired'),
];

test('questionCategory reads the category from the slug, longest match first', () => {
  const keys = CATS.map((c) => c.key);
  assert.equal(questionCategory('food-coffee-best-capsule-coffee', keys), 'products-food-coffee');
  assert.equal(questionCategory('coffee-brands-ko', keys), 'products-food-coffee');
  assert.equal(questionCategory('food-best-general-6', keys), 'products-food');
  assert.equal(questionCategory('telecom-best-general-8', keys), 'services-telecom');
  assert.equal(questionCategory('cafes-best-general', keys), 'places-cafes');
  assert.equal(questionCategory('something-else', keys), null);
  // sample data style: services-health-dental → "dental-…"
  assert.equal(questionCategory('dental-night-clinic', ['services-health-dental']), 'services-health-dental');
});

test('the to-do never suggests a question from an unrelated category (coffee brand, telecom question)', () => {
  const qs = questionsFor(QUESTIONS, 'products-food-coffee', CATS);
  assert.deepEqual(qs.kept.map((q) => q.slug), ['coffee-brands-ko', 'food-best-general-6', 'food-coffee-best-capsule-coffee']);
  assert.ok(qs.dropped.some((q) => q.slug === 'telecom-best-general-8'));
  assert.ok(!qs.dropped.some((q) => q.status === 'retired') && !qs.kept.some((q) => q.status === 'retired'));
  assert.deepEqual(qs.otherCats.map((c) => c.key), ['places-cafes', 'products-fashion-bags', 'services-telecom']);
  assert.equal(droppedLabel(qs), '다른 업종(카페 및 베이커리·핸드백 및 지갑 등) 질문 3개');
  const todo = actions({ name: '스타벅스', rows: [], sources: [], questions: qs.kept });
  const q = todo.find((a) => a.kind === 'question');
  assert.equal(q.slug, 'food-coffee-best-capsule-coffee');
  assert.doesNotMatch(JSON.stringify(todo), /통신사|토트백/);
  // the old behaviour, for contrast: all questions → the telecom one was picked
  assert.equal(actions({ name: '스타벅스', rows: [], sources: [], questions: QUESTIONS.filter((x) => x.status !== 'retired') }).find((a) => a.kind === 'question').slug, 'telecom-best-general-8');
});

test('switching to another category keeps that category\'s questions; no focus drops nothing', () => {
  assert.deepEqual(questionsFor(QUESTIONS, 'places-cafes', CATS).kept.map((q) => q.slug), ['cafes-best-general']);
  assert.equal(questionsFor(QUESTIONS, null, CATS).dropped.length, 0);
});

test('when filtering leaves nothing, the app shows a "no relevant to-do" note instead of a blank card', () => {
  const qs = questionsFor([Q('telecom-best-general-8', '통신사 멤버십 혜택 제일 좋은 곳 어디야?', 0.05)], 'products-food-coffee', CATS);
  assert.equal(qs.kept.length, 0);
  assert.equal(actions({ name: '스타벅스', rows: [], sources: [], questions: qs.kept }).length, 0);
  assert.equal(droppedLabel(qs), '다른 업종(통신) 질문 1개');
  const app = read('public/app.js');
  assert.match(app, /function todoEmpty\(qs, focus, id, ranked\)/);
  assert.match(app, /근거가 충분한 할 일이 없어요/);
  assert.match(app, /업종으로 보기/);
});

test('the 10-customers card states its basis so it matches the inclusion rate above (27/192 = 14% → 1 of 10)', () => {
  const m = { surfaces: [{ model_id: 'a' }, { model_id: 'b' }], rows: [
    { id: 'me', name: '스타벅스', rank: 1, pinned: true, cells: [{ model_id: 'a', trials: 96, mentions: 13 }, { model_id: 'b', trials: 96, mentions: 14 }] },
    { id: 'x', name: '모모스커피', rank: 2, cells: [{ model_id: 'a', trials: 96, mentions: 12 }, { model_id: 'b', trials: 96, mentions: 12 }] }] };
  const t = outOfTen(m, 'me');
  assert.equal(t.us.mentions, 27);
  assert.equal(t.us.of10, 1);
  assert.equal(tenBasis(t), '최근 4주 AI 2곳 답변 192번 중 27번(14%) → 10명 중 1명(반올림) · 앱 계산');
  const app = read('public/app.js');
  assert.match(app, /측정된 모든 질문 \$\{fmt\(summary\.trials_4w\)\}번 중/);
  assert.match(app, /질문만 따로 본 값이라 위 포함률\(모든 질문\)과 다를 수 있어요/);
});

test('week counts come from the data, not a fixed "12주"; weekly boards say when only the top 8 are listed', () => {
  for (const f of ['public/app.js', 'public/index.html', 'docs/SUBMISSION.md']) assert.doesNotMatch(read(f), /12주/, f);
  assert.equal(boardCount(9, 8), '9곳 중 상위 8곳');
  assert.equal(boardCount(502, 8), '502곳 중 상위 8곳');
  assert.equal(boardCount(7, 7), '7곳');
});

test('home: the example card shows the 10-customers and named-instead lines; the feature card opens the example report', () => {
  const app = read('public/app.js');
  assert.match(app, /\$\{previewDiff\(r, ent\)\}/);
  assert.match(app, /<a class="feature" href="\/search\?q=" data-who="report">/);
  assert.match(app, /querySelectorAll\(`\[data-who="\$\{k\}"\]`\)\.forEach\(\(a\) => a\.setAttribute\('href', href\)\)/);
  assert.match(app, /if \(!q\) \{ nav\('\/', true\); const box = document\.getElementById\('home-q'\); box\?\.focus\(\)/);
});

test('unknown addresses get a Korean not-found screen (app route and public/404.html)', () => {
  assert.equal(knownRoute([]), true);
  assert.equal(knownRoute(['b', 'x']), true);
  assert.equal(knownRoute(['nonexistent-page']), false);
  const nf = read('public/404.html');
  assert.match(nf, /<html lang="ko">/);
  assert.match(nf, /이 주소에는 화면이 없어요/);
  assert.match(nf, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(nf, /rel="canonical"/);
  assert.match(nf, /출처: <a href="https:\/\/www.genrank.com"/);
  assert.match(nf, /<script type="module" src="\/app.js"><\/script>/);
  assert.doesNotMatch(nf, /<script>(?!<\/)/);      // CSP: no inline scripts
});

test('the local server answers unknown paths with 404 and the Korean page', async () => {
  const port = 3900 + Math.floor(Math.random() * 90);
  const srv = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, GENRANK_MODE: 'sample', PORT: String(port) }, stdio: 'pipe' });
  try {
    await new Promise((ok, bad) => { srv.stdout.on('data', ok); srv.on('exit', bad); setTimeout(bad, 5000); });
    const res = await fetch(`http://localhost:${port}/nonexistent-page`);
    assert.equal(res.status, 404);
    assert.match(await res.text(), /이 주소에는 화면이 없어요/);
    assert.equal((await fetch(`http://localhost:${port}/weekly`)).status, 200);
  } finally { srv.kill(); }
});

test('server-rendered report body: verdict, key numbers, AI table, relevant to-dos, source — all escaped', () => {
  const r = {
    focus: 'products-food-coffee',
    overview: { entity: { id: 'me', name: '스<타>벅스', score_summary: { inclusion_rate_4w: 0.19, trials_4w: 459, mentions_4w: 85 } }, categories: CATS, questions: QUESTIONS },
    matrix: { surfaces: [{ model_id: 'openai/gpt', name: 'ChatGPT' }, { model_id: 'google/gemini', name: 'Gemini' }], rows: [
      { id: 'me', name: '스<타>벅스', rank: 1, pinned: true, cells: [{ model_id: 'openai/gpt', trials: 32, mentions: 2 }, { model_id: 'google/gemini', trials: 32, mentions: 8 }] },
      { id: 'mo', name: '모모스커피', rank: 2, cells: [{ model_id: 'openai/gpt', trials: 32, mentions: 3 }, { model_id: 'google/gemini', trials: 32, mentions: 4 }] }] },
    rankings: { week_start: '2026-12-27', rankings: [{ id: 'me', name: '스<타>벅스', rank: 1, score: 95.4 }, { id: 'mo', name: '모모스커피', rank: 2, score: 79.9 }] },
  };
  const body = reportBody(r, 'me');
  assert.match(body, /<h1 id="verdict">Gemini에선 25% 추천받지만 ChatGPT에선 6%에 그쳐요<\/h1>/);
  assert.match(body, /스&lt;타&gt;벅스/);
  assert.doesNotMatch(body, /스<타>벅스/);
  assert.match(body, /측정된 모든 질문 459번 중 85번 언급/);
  assert.match(body, /<th scope="row">ChatGPT<\/th><td class="num">2 \/ 32<\/td><td class="num">6%<\/td>/);
  assert.match(body, /모모스커피<\/a> \(2위\): AI 2곳 중 1곳에서 앞섬/);
  assert.match(body, /맛있는 캡슐 커피 추천해 줘/);
  assert.doesNotMatch(body, /통신사/);
  assert.match(body, /출처: <a href="https:\/\/www.genrank.com"/);
  const page = injectBody(read('public/index.html'), body);
  assert.match(page, /<main id="main" tabindex="-1">\s*<article class="ssr"/);
  assert.doesNotMatch(page, /<section class="hero">/);
  assert.equal(injectBody('x', ''), 'x');
});

test('server-rendered match-up body', () => {
  const ent = (id, name) => ({ entity: { id, name }, categories: [{ key: 'c', name_ko: '커피', rank: id === 'a' ? 1 : 5, total: 502 }] });
  const body = vsBody({ focus: 'c', a: ent('a', '스타벅스'), b: ent('b', '메가커피'), matrix: { surfaces: [{ model_id: 'm', name: 'ChatGPT' }], rows: [
    { id: 'a', name: '스타벅스', cells: [{ model_id: 'm', trials: 10, mentions: 3 }] }, { id: 'b', name: '메가커피', cells: [{ model_id: 'm', trials: 10, mentions: 1 }] }] } });
  assert.match(body, /<h1 id="vs-verdict">AI 1곳 중 1곳이 스타벅스를 더 자주 추천해요<\/h1>/);
  assert.match(body, /<th scope="row">ChatGPT<\/th><td class="num">30%<\/td><td class="num">10%<\/td>/);
  assert.match(body, /커피 5위 \/ 502곳/);
});
