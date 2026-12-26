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
