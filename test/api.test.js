import { test } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.GENRANK_MODE; // sample mode is the default, whatever .env holds
const { handle, validate } = await import('../lib/handler.js');
const call = (route, qs) => handle(route, new URL(`http://x/api/${route}?${new URLSearchParams(qs)}`), `t-${Math.random()}`);

test('validation rejects bad input', () => {
  assert.ok(validate('search', new URLSearchParams({ q: 'a' })).error);
  assert.ok(validate('report', new URLSearchParams({ id: '../etc' })).error);
  assert.ok(validate('answers', new URLSearchParams({ slug: 'a/b' })).error);
  assert.equal(validate('nope', new URLSearchParams()), null);
  assert.deepEqual(validate('search', new URLSearchParams({ q: 'https://www.Example.com/' })).args, { domain: 'example.com' });
});

test('sample search, report and answers fit together', async () => {
  const s = await call('search', { q: '새봄' });
  assert.equal(s.status, 200);
  assert.equal(s.body.mode, 'sample');
  const id = s.body.entities[0].id;
  const r = await call('report', { id });
  assert.equal(r.status, 200);
  assert.equal(r.body.focus, 'services-health-dental');
  assert.ok(r.body.matrix.rows.some((x) => x.id === id && x.pinned));
  assert.ok(r.body.rankings.rankings.some((x) => x.id === id));
  assert.ok(r.body.citations.domains.length > 0);
  const slug = r.body.overview.questions[0].slug;
  const a = await call('answers', { slug });
  assert.equal(a.status, 200);
  assert.ok(a.body.responses.length >= 5);
  const ok = a.body.responses.find((x) => x.status === 'ok' && x.entities.length);
  for (const e of ok.entities) assert.ok(ok.response_text.includes(e.name));
});

test('unknown ids answer 404 with a friendly message', async () => {
  const r = await call('report', { id: 'sample-nope' });
  assert.equal(r.status, 404);
  assert.match(r.body.error, /인덱스에 없어요/);
});

test('website search works', async () => {
  const s = await call('search', { q: 'saebom-dental.example' });
  assert.equal(s.body.entities[0].name, '새봄치과');
});

test('featured lists sample brands', async () => {
  const f = await call('featured', {});
  assert.equal(f.body.items.length, 3);
});

test('sample report, head-to-head and weekly include rank history', async () => {
  const r = await call('report', { id: 'sample-saebom-dental' });
  assert.equal(r.status, 200);
  assert.ok(r.body.history.weeks.length >= 4);
  assert.ok(r.body.history.points.some((p) => p.entity_id === 'sample-saebom-dental'));
  const v = await call('vs', { a: 'sample-saebom-dental', b: 'sample-hayan-i-dental' });
  assert.equal(v.status, 200);
  assert.deepEqual(v.body.partial, []);
  assert.ok(v.body.matrix.rows.filter((x) => x.pinned).length >= 2);
  const w = await call('weekly', {});
  assert.equal(w.status, 200);
  assert.ok(w.body.boards.every((b) => !b.error && b.rankings.length));
  assert.ok(w.body.history.points.length > 0);
  const f = await call('featured', {});
  assert.ok(f.body.stats.surfaces === 6 && f.body.stats.categories > 0);
});
