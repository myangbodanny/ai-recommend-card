import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surfaceRows, verdict, neighbours, rankChange, sourceTable, actions, highlightAnswer, josa, unitRate, topDomainsFor, insteadOfUs, shareText } from '../public/insights.js';
import { clip, insteadLine } from '../public/js/share.js';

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

test('insteadOfUs ranks brands by how many more times AIs named them than us', () => {
  const m = {
    surfaces: matrix.surfaces,
    rows: [...matrix.rows,
      { id: 'c', name: '셋째', rank: 3, cells: [{ model_id: 'a/x', trials: 10, mentions: 2 }, { model_id: 'b/y', trials: 10, mentions: 4 }] },
      { id: 'd', name: '넷째', rank: 4, cells: [{ model_id: 'a/x', trials: 10, mentions: 1 }, { model_id: 'b/y', trials: 10, mentions: 0 }] }],
  };
  const got = insteadOfUs(m, 'me');
  assert.deepEqual(got.map((x) => [x.id, x.extra, x.aheadOn]), [['lead', 11, 2], ['c', 4, 1]]);
  assert.equal(got[0].top.name, '네이버 AI 브리핑');
  assert.equal(got[0].top.us, 0);
  assert.equal(got[0].top.them, 0.9);
  assert.deepEqual(insteadOfUs(m, 'lead'), []);
  assert.deepEqual(insteadOfUs(null, 'me'), []);
});

test('share card "named instead" line fits one line and hides without data', () => {
  const m = (t) => t.length * 10; // 10px per character
  assert.equal(insteadLine(m, 600, { us: '새봄치과', them: null }), null);
  assert.deepEqual(insteadLine(m, 600, { us: '새봄치과', them: '미소치과', aheadOn: 4 }), { label: 'AI가 새봄치과 대신 꺼낸 이름 1위: ', value: '미소치과 (AI 4곳)' });
  const longUs = insteadLine(m, 400, { us: '아주아주긴우리브랜드이름입니다', them: '미소치과', aheadOn: 4 });
  assert.equal(longUs.label, 'AI가 대신 꺼낸 이름 1위: ');
  const longThem = insteadLine(m, 300, { us: '새봄', them: '엄청나게긴경쟁사브랜드이름이에요정말로', aheadOn: 2 });
  assert.ok(longThem.value.endsWith('… (AI 2곳)'));
  assert.ok(m(longThem.label + longThem.value) <= 300);
  assert.equal(clip(m, 'abc', 100), 'abc');
});

test('shareText carries the verdict, link, an invite and the source', () => {
  const t = shareText({ name: '새봄치과', category: '치과', rank: 4, total: 9, verdictText: '결론', url: 'https://x/b/1', week: '2026-12-20', invite: 'https://x/' });
  assert.deepEqual(t.split('\n'), ['[AI 추천 성적표] 새봄치과', '결론', '치과 9곳 중 4위 (2026-12-20 주간판)', 'https://x/b/1', '우리 브랜드도 무료로 진단해 보기 → https://x/', '출처: GenRank.com (Source: GenRank.com)']);
  assert.ok(!shareText({ name: 'a', verdictText: 'b', url: 'u' }).includes('무료로 진단'));
});

test('outOfTen pools every AI and compares with the most-named other brand', async () => {
  const { outOfTen } = await import('../public/insights.js');
  const t = outOfTen(matrix, 'me');
  assert.equal(t.us.rate, 0.3);
  assert.equal(t.us.of10, 3);
  assert.equal(t.top.name, '1등');
  assert.equal(t.top.of10, 9);
  assert.equal(t.ais, 2);
  const lead = outOfTen(matrix, 'lead');
  assert.equal(lead.top.name, '새봄치과');
  assert.equal(outOfTen({ surfaces: [], rows: [] }, 'me'), null);
});

test('tenLine compares with the most-named brand, handles ties, leads, no data and long names', async () => {
  const { tenLine } = await import('../public/js/share.js');
  const m = (t) => t.length * 10;
  const us = (of10, rate = of10 / 10) => ({ of10, rate });
  assert.equal(tenLine(m, 600, { us: us(4), top: { name: '미소플러스치과', of10: 7 } }).caption, '손님 10명이 AI에게 물으면 · 미소플러스치과는 7명');
  assert.equal(tenLine(m, 600, { us: us(4), top: { name: '빽다방', of10: 7 } }).caption, '손님 10명이 AI에게 물으면 · 빽다방은 7명');
  assert.equal(tenLine(m, 600, { us: us(7), top: { name: '하얀이치과', of10: 7 } }).caption, '손님 10명이 AI에게 물으면 · 하얀이치과도 7명');
  assert.equal(tenLine(m, 600, { us: us(2), top: { name: '모모스커피', of10: 1 } }).caption, '손님 10명이 AI에게 물으면 · 다음 모모스커피 1명');
  assert.equal(tenLine(m, 600, { us: us(3), top: null }).caption, '손님 10명이 AI에게 물으면');
  const long = tenLine(m, 300, { us: us(1), top: { name: '아주아주아주긴브랜드이름주식회사', of10: 8 } });
  assert.ok(m(long.caption) <= 300 && long.caption.includes('…') && long.caption.endsWith('는 8명'), long.caption);
  const under = tenLine(m, 600, { us: us(0, 0.03), top: null });
  assert.equal(under.n, 0); assert.equal(under.under, true); assert.equal(under.per100, 3);
  assert.equal(tenLine(m, 600, null), null);
});

test('vsOutOfTen pools both brands; vsTenLine names the winner with the right particle', async () => {
  const { vsOutOfTen } = await import('../public/insights.js');
  const { vsTenLine } = await import('../public/js/share.js');
  const t = vsOutOfTen(matrix, 'lead', 'me');
  assert.deepEqual([t.a.of10, t.b.of10], [9, 3]);
  assert.equal(vsOutOfTen(matrix, 'lead', 'nobody'), null);
  const m = (s) => s.length * 10;
  const p = (name, of10, rate = of10 / 10) => ({ name, of10, rate });
  assert.equal(vsTenLine(m, 600, { a: p('스타벅스', 2), b: p('메가커피', 1) }).caption, '손님 10명이 AI에게 물으면 · 스타벅스가 1명 더 들어요');
  assert.equal(vsTenLine(m, 600, { a: p('빽다방', 1), b: p('하얀이치과', 3) }).caption, '손님 10명이 AI에게 물으면 · 하얀이치과가 2명 더 들어요');
  assert.equal(vsTenLine(m, 600, { a: p('빽다방', 4), b: p('메가커피', 1) }).caption, '손님 10명이 AI에게 물으면 · 빽다방이 3명 더 들어요');
  assert.equal(vsTenLine(m, 600, { a: p('A', 3), b: p('B', 3) }).caption, '손님 10명이 AI에게 물으면 · 둘 다 3명');
  const long = vsTenLine(m, 400, { a: p('아주아주아주긴브랜드이름주식회사', 8), b: p('B', 1) });
  assert.ok(m(long.caption) <= 400 && long.caption.includes('…') && long.caption.endsWith('가 7명 더 들어요'), long.caption);
  assert.equal(vsTenLine(m, 300, { a: p('아주아주아주긴브랜드이름주식회사', 8), b: p('B', 1) }).caption, '손님 10명이 AI에게 물으면');
  const under = vsTenLine(m, 600, { a: p('A', 0, 0.04), b: p('B', 2) }).rows[0];
  assert.deepEqual([under.n, under.under, under.per100], [0, true, 4]);
  assert.equal(vsTenLine(m, 600, null), null);
});
