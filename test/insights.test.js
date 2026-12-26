import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surfaceRows, verdict, neighbours, rankChange, sourceTable, actions, highlightAnswer, josa, unitRate, topDomainsFor } from '../public/insights.js';

const matrix = {
  surfaces: [{ model_id: 'a/x', name: 'ChatGPT', weight: 0.5, role: 'scored' }, { model_id: 'b/y', name: '네이버 AI 브리핑', weight: 0.5, role: 'scored' }],
  rows: [
    { id: 'lead', name: '1등', rank: 1, cells: [{ model_id: 'a/x', trials: 10, mentions: 8 }, { model_id: 'b/y', trials: 10, mentions: 9 }] },
    { id: 'me', name: '새봄치과', rank: 2, pinned: true, cells: [{ model_id: 'a/x', trials: 10, mentions: 6 }, { model_id: 'b/y', trials: 10, mentions: 0 }] },
  ],
};

test('josa picks the particle from the final syllable', () => {
  assert.equal(josa('새봄치과', '은', '는'), '새봄치과는');
  assert.equal(josa('달빛커피점', '은', '는'), '달빛커피점은');
  assert.equal(josa('외 2곳', '은', '는'), '외 2곳은');
});

test('surfaceRows compares the brand with the best other entity', () => {
  const rows = surfaceRows(matrix, 'me');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].rate, 0.6);
  assert.equal(rows[0].rival.name, '1등');
  assert.equal(rows[1].mentions, 0);
});

test('surfaceRows uses the runner-up when the brand leads', () => {
  const rows = surfaceRows(matrix, 'lead');
  assert.equal(rows[0].rival.name, '새봄치과');
});

test('verdict names the AI that never mentioned the brand', () => {
  const v = verdict(surfaceRows(matrix, 'me'), '새봄치과');
  assert.equal(v.tone, 'warn');
  assert.match(v.text, /ChatGPT는 새봄치과를 추천하지만, 네이버 AI 브리핑은 한 번도/);
});

test('verdict handles no mentions and strong brands', () => {
  const none = surfaceRows({ ...matrix, rows: [{ ...matrix.rows[1], cells: matrix.rows[1].cells.map((c) => ({ ...c, mentions: 0 })) }] }, 'me');
  assert.equal(verdict(none, 'X').tone, 'crit');
  assert.equal(verdict(surfaceRows(matrix, 'lead'), '1등').tone, 'good');
  assert.equal(verdict([], 'X').tone, 'info');
});

test('neighbours and rankChange', () => {
  const rk = { rankings: [{ id: 'a', rank: 1, score: 10, previous_rank: 2 }, { id: 'b', rank: 2, score: 7.5, previous_rank: 1 }, { id: 'c', rank: 3, score: 1, previous_rank: null }] };
  assert.deepEqual(neighbours(rk, 'b').gap, 2.5);
  assert.equal(neighbours(rk, 'zz').me, null);
  assert.equal(rankChange(rk.rankings[0]).label, '▲1');
  assert.equal(rankChange(rk.rankings[1]).label, '▼1');
  assert.equal(rankChange(rk.rankings[2]).label, '신규');
});

test('sourceTable compares shares across windows and flags gaps', () => {
  const citations = { answers: [{ model_id: 'a/x', answers: 50 }, { model_id: 'b/y', answers: 50 }],
    domains: [{ domain: 'blog.naver.com', type: 'portal', responses: 20, by_model: [{ model_id: 'b/y', responses: 15 }, { model_id: 'a/x', responses: 5 }] },
      { domain: 'kin.naver.com', type: 'community', responses: 10, by_model: [] }, { domain: 'own.example', type: 'other', responses: 9 }] };
  const t = sourceTable(citations, [{ domain: 'blog.naver.com', answers: 4 }], 40);
  assert.equal(t[0].catShare, 0.2);
  assert.equal(t[0].ourShare, 0.1);
  assert.equal(t[0].status, 'ok');
  assert.equal(t[1].status, 'none');
  assert.equal(t[2].status, 'info');
  assert.deepEqual(topDomainsFor(citations, 'b/y').map((d) => d.domain), ['blog.naver.com']);
  const a = actions({ name: '새봄치과', rows: surfaceRows(matrix, 'me'), sources: t, questions: [], site: null, neighbour: {} });
  assert.equal(a[0].kind, 'surface');
  assert.equal(a[0].title, '네이버 AI 브리핑에서 존재감 만들기');
  assert.equal(a[1].domain, 'kin.naver.com');
});

test('highlightAnswer escapes HTML before marking names', () => {
  const html = highlightAnswer('<script>x</script> **새봄치과** 추천', ['새봄치과']);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('<strong><mark>새봄치과</mark></strong>'));
});

test('unitRate accepts 0-1 and 0-100', () => {
  assert.equal(unitRate(0.4), 0.4);
  assert.equal(unitRate(40), 0.4);
  assert.equal(unitRate(null), null);
});

test('head-to-head rows and verdict', async () => {
  const { vsRows, vsVerdict } = await import('../public/insights.js');
  const matrix = {
    surfaces: [{ model_id: 'x/chatgpt', name: 'ChatGPT' }, { model_id: 'x/gemini', name: 'Gemini' }, { model_id: 'x/claude', name: 'Claude' }],
    rows: [
      { id: 'a', cells: [{ model_id: 'x/chatgpt', trials: 10, mentions: 5 }, { model_id: 'x/gemini', trials: 10, mentions: 2 }, { model_id: 'x/claude', trials: 0, mentions: 0 }] },
      { id: 'b', cells: [{ model_id: 'x/chatgpt', trials: 10, mentions: 1 }, { model_id: 'x/gemini', trials: 10, mentions: 2 }, { model_id: 'x/claude', trials: 0, mentions: 0 }] },
    ],
  };
  const rows = vsRows(matrix, 'a', 'b');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].a, 0.5);
  const v = vsVerdict(rows, '가게', '나라');
  assert.equal(v.aw, 1); assert.equal(v.tie, 1);
  assert.match(v.text, /AI 2곳 중 1곳이 가게를 더 자주/);
  assert.deepEqual(vsRows(matrix, 'a', 'zzz'), []);
  assert.match(vsVerdict([], '가', '나').text, /아직 없어요/);
});

test('rank journey and weekly movers', async () => {
  const { rankJourney, movers } = await import('../public/insights.js');
  assert.equal(rankJourney([{ week: 'w1', rank: null }, { week: 'w2', rank: 9 }]), null);
  const j = rankJourney([{ week: 'w1', rank: 20 }, { week: 'w2', rank: 3 }, { week: 'w3', rank: 5 }]);
  assert.deepEqual([j.from, j.to, j.best, j.weeks], [20, 5, 3, 3]);
  const m = movers([{ category: { key: 'c' }, rankings: [
    { id: '1', rank: 1, previous_rank: 4 }, { id: '2', rank: 2, previous_rank: 1 }, { id: '3', rank: 3, previous_rank: null }, { id: '4', rank: 4, previous_rank: 4 },
  ] }, { category: { key: 'd' }, error: true }]);
  assert.deepEqual(m.up.map((x) => [x.id, x.delta]), [['1', 3]]);
  assert.deepEqual(m.down.map((x) => [x.id, x.delta]), [['2', -1]]);
  assert.deepEqual(m.fresh.map((x) => x.id), ['3']);
});
