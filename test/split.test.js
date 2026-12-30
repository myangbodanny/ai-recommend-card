// "AI끼리 갈린 질문": questions where one AI already names the brand and another never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitQuestions, splitSentence, aiNames, actions } from '../public/insights.js';
import { reportBody } from '../lib/ssr.js';

const SURF = [{ model_id: 'openai/gpt', name: 'ChatGPT' }, { model_id: 'google/gemini', name: 'Gemini' }, { model_id: 'anthropic/claude', name: 'Claude' },
  { model_id: 'naver/briefing', name: '네이버 AI 브리핑' }];
const m = (model_id, mentions, trials = 4) => ({ model_id, mentions, trials });
const Q = (slug, text, models, status = 'active') => ({ slug, text, status, inclusion_rate_4w: 0.3, models });

test('a split needs one AI at half or more and another at zero; asked fewer than twice does not count', () => {
  const qs = [
    Q('a', '드립백 커피 맛있는 브랜드 추천해 줘', [m('google/gemini', 3), m('anthropic/claude', 2), m('openai/gpt', 0), m('naver/briefing', 0)]),
    Q('b', '모두 말함', [m('google/gemini', 4), m('openai/gpt', 3)]),
    Q('c', '모두 안 말함', [m('google/gemini', 0), m('openai/gpt', 0)]),
    Q('d', '한 번만 물음', [m('google/gemini', 1, 1), m('openai/gpt', 0)]),
    Q('e', '절반 미만', [m('google/gemini', 1), m('openai/gpt', 0)]),
    Q('f', '은퇴한 질문', [m('google/gemini', 4), m('openai/gpt', 0)], 'retired'),
    Q('g', '측정 안 된 AI', [m('other/bot', 4), m('openai/gpt', 0)]),
  ];
  const s = splitQuestions(qs, SURF);
  assert.deepEqual(s.map((x) => x.slug), ['a']);
  assert.deepEqual(s[0].say.map((x) => `${x.name} ${x.mentions}/${x.trials}`), ['Gemini 3/4', 'Claude 2/4']);
  assert.deepEqual(s[0].silent.map((x) => x.name), ['ChatGPT', '네이버 AI 브리핑']);   // in surface order
});

test('order: more silent AIs, then the strongest "says us", then more AIs saying us, then input order (ties stay stable)', () => {
  const qs = [
    Q('one-silent', 'x1', [m('google/gemini', 4), m('openai/gpt', 0)]),
    Q('two-silent-weak', 'x2', [m('google/gemini', 2), m('openai/gpt', 0), m('naver/briefing', 0)]),
    Q('two-silent-strong', 'x3', [m('google/gemini', 4), m('openai/gpt', 0), m('naver/briefing', 0)]),
    Q('tie-a', 'x4', [m('google/gemini', 2), m('anthropic/claude', 2), m('openai/gpt', 0), m('naver/briefing', 0)]),
    Q('tie-b', 'x5', [m('google/gemini', 2), m('anthropic/claude', 2), m('openai/gpt', 0), m('naver/briefing', 0)]),
  ];
  assert.deepEqual(splitQuestions(qs, SURF, 10).map((x) => x.slug), ['two-silent-strong', 'tie-a', 'tie-b', 'two-silent-weak', 'one-silent']);
  assert.equal(splitQuestions(qs, SURF).length, 3);
  assert.deepEqual(splitQuestions(qs, SURF, 1).map((x) => x.slug), ['two-silent-strong']);
});

test('empty data gives no splits and no crash', () => {
  assert.deepEqual(splitQuestions(undefined, SURF), []);
  assert.deepEqual(splitQuestions([], []), []);
  assert.deepEqual(splitQuestions([Q('z', 'no models', undefined)], SURF), []);
  // without a surface list every AI counts (named by model id)
  assert.equal(splitQuestions([Q('a', 't', [m('google/gemini', 4), m('openai/gpt', 0)])], []).length, 1);
});

test('names and sentence: long lists are shortened, particles follow the last word', () => {
  const s = splitQuestions([Q('a', '긴 질문', [m('google/gemini', 3), m('anthropic/claude', 2), m('naver/briefing', 4), m('openai/gpt', 0)])], SURF)[0];
  assert.equal(aiNames(s.say), '네이버 AI 브리핑·Gemini 외 1곳');
  assert.equal(splitSentence(s, '스타벅스'), '네이버 AI 브리핑·Gemini 외 1곳은 스타벅스를 말하는데 ChatGPT는 한 번도 말하지 않았어요');
  assert.equal(splitSentence(s, '아주아주긴브랜드이름주식회사'), '네이버 AI 브리핑·Gemini 외 1곳은 아주아주긴브랜드이름주식회사를 말하는데 ChatGPT는 한 번도 말하지 않았어요');
});

test('the to-do picks the split question (easiest win) over the weakest question when there is one', () => {
  const qs = [Q('weak', '가장 약한 질문', [m('openai/gpt', 0)]), Q('a', '드립백 커피 맛있는 브랜드 추천해 줘', [m('google/gemini', 3), m('openai/gpt', 0), m('naver/briefing', 0)])];
  qs[0].inclusion_rate_4w = 0.05;
  const split = splitQuestions(qs, SURF)[0];
  const q = actions({ name: '스타벅스', rows: [], sources: [], questions: qs, split }).find((a) => a.kind === 'question');
  assert.equal(q.slug, 'a');
  assert.equal(q.title, '“드립백 커피 맛있는 브랜드 추천해 줘”에서 ChatGPT·네이버 AI 브리핑 잡기');
  assert.equal(q.why, '같은 질문에 Gemini는 4번 중 3번 스타벅스를 말했는데, ChatGPT·네이버 AI 브리핑은 0번이에요. 말한 AI의 답변 근거를 다른 AI도 보는 곳에 올리세요');
  assert.equal(actions({ name: '스타벅스', rows: [], sources: [], questions: qs }).find((a) => a.kind === 'question').slug, 'weak');
});

test('report, home example card and server HTML all show the split; no split → a plain note, not a blank card', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /splitCard\(splits, name, focus\?\.name_ko\)/);
  assert.match(app, /return sp \? splitPreview\(sp, ent\.name\) : surfaceBars\(/);   // home: split replaces the six bars
  assert.match(app, /한 AI만 말하고 다른 AI는 안 말하는 질문이 없어요/);
  assert.match(app, /more\.open = true/);                                          // the link opens the collapsed question list
  const body = reportBody({
    focus: 'products-food-coffee',
    overview: { entity: { id: 'me', name: '스타벅스', score_summary: {} }, categories: [{ key: 'products-food-coffee', name_ko: '커피', rank: 1, total: 502 }],
      questions: [Q('food-coffee-drip', '드립백 커피 맛있는 브랜드 추천해 줘', [m('google/gemini', 3), m('openai/gpt', 0)])] },
    matrix: { surfaces: SURF.slice(0, 2), rows: [{ id: 'me', name: '스타벅스', rank: 1, pinned: true, cells: [{ model_id: 'openai/gpt', trials: 32, mentions: 2 }, { model_id: 'google/gemini', trials: 32, mentions: 8 }] }] },
  }, 'me');
  assert.match(body, /<h2>AI끼리 갈린 질문<\/h2><ol><li>“드립백 커피 맛있는 브랜드 추천해 줘”: Gemini는 스타벅스를 말하는데 ChatGPT는 한 번도 말하지 않았어요 \(Gemini 3\/4\)<\/li>/);
  assert.match(body, /“드립백 커피 맛있는 브랜드 추천해 줘”에서 ChatGPT 잡기/);
});

test('wording stays modest: "먼저 살펴볼 만한" (no promise of fastest growth), "절반 이상" (the rule is >= 50%), small-sample note', () => {
  const files = ['public/app.js', 'public/insights.js', 'lib/ssr.js', 'docs/SUBMISSION.md'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  for (const t of files) { assert.doesNotMatch(t, /가장 빨리/); assert.doesNotMatch(t, /절반 넘게/); }
  const app = files[0];
  assert.match(app, /절반 이상 말하고, 어떤 AI는 한 번도 말하지 않았어요\. 한 AI가 이미 추천하는 질문이라 먼저 살펴볼 만해요/);
  assert.match(app, /AI마다 4주 동안 4번 안팎만 물어본 결과라 숫자가 작아요/);
  assert.match(files[3], /먼저 살펴볼 만합니다\(예: 스타벅스 "\[질문\]"에 \[AI\] \[n\/4\], \[AI\] 0번\)/);
  // 2/4 counts as "절반 이상"
  assert.equal(splitQuestions([Q('a', 't', [m('google/gemini', 2), m('openai/gpt', 0)])], SURF).length, 1);
});
