// The live code path against a stubbed fetch: no network, no key.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.GENRANK_MODE = 'live';
process.env.GENRANK_API_KEY = 'test-key-not-real';
process.env.GENRANK_CACHE_DIR = mkdtempSync(join(tmpdir(), 'grk-cache-'));
const g = await import('../lib/genrank.js');
const { Limiter, Budget } = await import('../lib/limits.js');

let calls;
function stub(responder) {
  calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return responder(calls.length, url); };
}
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

beforeEach(() => {
  process.env.GENRANK_CACHE_DIR = mkdtempSync(join(tmpdir(), 'grk-cache-'));
  g._reset({ limiter: new Limiter({ maxWaitMs: 500 }), budget: new Budget({ file: null }) });
});

test('same request within TTL is served from cache, key sent only as a header', async () => {
  stub(() => json(200, { entities: [] }, { 'x-quota-limit': '1000', 'x-quota-remaining': '999' }));
  const a = await g.grx('/entities/search', { q: 'abc' });
  const b = await g.grx('/entities/search', { q: 'abc' });
  assert.equal(a.source, 'live');
  assert.equal(b.source, 'cache');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /language=ko/);
  assert.ok(!calls[0].url.includes('test-key'));
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key-not-real');
});

test('a minute-limit 429 waits Retry-After and retries once', async () => {
  stub((n) => (n === 1 ? json(429, { code: 'RATE_LIMITED', error: 'x' }, { 'retry-after': '1' }) : json(200, { ok: 1 })));
  const r = await g.grx('/categories', { limit: 1000 });
  assert.equal(r.source, 'live');
  assert.equal(calls.length, 2);
});

test('QUOTA_EXCEEDED blocks further live calls for the day', async () => {
  stub(() => json(429, { code: 'QUOTA_EXCEEDED', error: 'x' }, { 'retry-after': '3600' }));
  await assert.rejects(g.grx('/entities/x/overview', {}), (e) => e.code === 'quota');
  await assert.rejects(g.grx('/entities/y/overview', {}), (e) => e.code === 'quota');
  assert.equal(calls.length, 1);
});

test('over the daily cap: cached answers still served, new ones refused, sample still possible', async () => {
  stub((n) => json(200, { v: 1 }, { 'x-quota-limit': '100', 'x-quota-remaining': String(22 - n) }));
  await g.grx('/a', {});
  // header says 79 used of 100 → next call is the 80th (cap on a 100 day) → after it, stop
  await g.grx('/b', {});
  await assert.rejects(g.grx('/c', {}), (e) => e.code === 'daily');
  assert.equal((await g.grx('/a', {})).source, 'cache');
  assert.equal((await g.grx('/entities/search', { q: '새봄' }, { forceSample: true })).source, 'sample');
});

test('5xx retries twice with backoff', async () => {
  stub((n) => (n <= 2 ? json(503, { code: 'UNAVAILABLE', error: 'x' }) : json(200, {})));
  const r = await g.grx('/z', {});
  assert.equal(r.source, 'live');
  assert.equal(calls.length, 3);
});
