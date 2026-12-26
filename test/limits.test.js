import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Limiter, Budget, BusyError, expectedLimits, kstDay, isKstSunday, daysLeftInPeriod } from '../lib/limits.js';

const SUN = Date.parse('2026-12-27T03:00:00Z'); // Sunday 12:00 KST
const MON = Date.parse('2026-12-28T03:00:00Z');
const AFTER = Date.parse('2027-01-20T03:00:00Z');

test('limits follow the hackathon calendar', () => {
  assert.equal(isKstSunday(SUN), true);
  assert.equal(kstDay(Date.parse('2026-12-27T15:30:00Z')), '2026-12-28'); // past KST midnight
  assert.deepEqual(expectedLimits(SUN), { perMinute: 10, perDay: 100, perMonth: 10000 });
  assert.deepEqual(expectedLimits(MON), { perMinute: 30, perDay: 1000, perMonth: 10000 });
  assert.deepEqual(expectedLimits(AFTER), { perMinute: 10, perDay: 100, perMonth: 1000 });
});

function clock(start) {
  const c = { t: start };
  c.now = () => c.t;
  c.sleep = async (ms) => { c.t += ms; };
  return c;
}

test('limiter keeps a minute under 80% of the limit', async () => {
  const c = clock(MON);
  const l = new Limiter({ now: c.now, sleep: c.sleep, maxWaitMs: 120_000 });
  assert.equal(l.perMinute(), 24);
  const starts = [];
  for (let i = 0; i < 30; i++) await l.run(async () => starts.push(c.t));
  const inFirstMinute = starts.filter((s) => s - starts[0] < 60_000).length;
  assert.equal(inFirstMinute, 24);
});

test('limiter uses the Sunday limit and gives up instead of queueing long', async () => {
  const c = clock(SUN);
  const l = new Limiter({ now: c.now, sleep: c.sleep, maxWaitMs: 5000 });
  assert.equal(l.perMinute(), 8);
  for (let i = 0; i < 8; i++) await l.run(async () => {});
  await assert.rejects(l.run(async () => {}), BusyError);
});

test('limiter pauses when headers say the window is used up', async () => {
  const c = clock(MON);
  const l = new Limiter({ now: c.now, sleep: c.sleep, maxWaitMs: 1000 });
  l.observe(new Headers({ 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '1', 'x-ratelimit-reset': String(Math.floor(c.t / 1000) + 40) }));
  assert.equal(l.perMinute(), 8);
  await assert.rejects(l.run(async () => {}), BusyError);
});

test('budget stops at 80% of the day limit (Sunday 80, weekday 800)', () => {
  const c = clock(SUN);
  const b = new Budget({ now: c.now });
  assert.equal(b.dailyCap(), 80);
  for (let i = 0; i < 79; i++) b.record(`v${i % 5}`);
  assert.equal(b.check('new').ok, true);
  b.record('new');
  assert.deepEqual(b.check('new'), { ok: false, reason: 'daily' });
  c.t = MON; // next KST day resets the count
  assert.equal(b.dailyCap(), 800);
  assert.equal(b.check('new').ok, true);
});

test('budget trusts quota headers when they report more use', () => {
  const c = clock(MON);
  const b = new Budget({ now: c.now });
  b.observe(new Headers({ 'x-quota-limit': '1000', 'x-quota-remaining': '150', 'x-quota-month-limit': '10000', 'x-quota-month-remaining': '9000' }));
  assert.equal(b.usedToday(), 850);
  assert.equal(b.check().reason, 'daily');
});

test('budget keeps a monthly reserve, a per-visitor cap and honours QUOTA_EXCEEDED', () => {
  const c = clock(MON);
  const b = new Budget({ now: c.now, perVisitorDaily: 3 });
  b.observe(new Headers({ 'x-quota-month-remaining': '150' }));
  assert.equal(b.check().reason, 'monthly');
  const b2 = new Budget({ now: c.now, perVisitorDaily: 3 });
  for (let i = 0; i < 3; i++) b2.record('ip1');
  assert.equal(b2.check('ip1').reason, 'visitor');
  assert.equal(b2.check('ip2').ok, true);
  b2.block(0);
  assert.equal(b2.check('ip2').reason, 'quota');
});

test('daily cap is paced so the month lasts to the results day', () => {
  assert.equal(daysLeftInPeriod(Date.parse('2027-01-02T03:00:00Z')), 18);
  assert.equal(daysLeftInPeriod(Date.parse('2026-12-28T03:00:00Z')), 4);
  const c = clock(Date.parse('2027-01-04T03:00:00Z')); // Monday, 16 days to 1/19
  const b = new Budget({ now: c.now });
  b.observe(new Headers({ 'x-quota-limit': '1000', 'x-quota-remaining': '999', 'x-quota-month-remaining': '6600' }));
  assert.equal(b.dailyCap(), Math.floor((6600 - 200) / 16)); // 400, below the 800 day line
  const c2 = clock(MON);
  const b2 = new Budget({ now: c2.now });
  b2.observe(new Headers({ 'x-quota-limit': '1000', 'x-quota-remaining': '999', 'x-quota-month-remaining': '9990' }));
  assert.equal(b2.dailyCap(), 800); // plenty left in December → the 80% line applies
});
