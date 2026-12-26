// Guards for the shared GenRank.com API key.
//  - Limiter: keeps upstream calls under the per-minute limit (sliding window + concurrency cap + pauses on 429).
//  - Budget:  counts upstream calls per KST day, stops live calls at 80% of the day's limit
//             (Sundays have lower limits), keeps a monthly reserve, and caps one visitor's misses per day.
// State is persisted to a small JSON file so restarts keep the count; the API's own
// X-Quota-* headers are authoritative and override the local count when they report more use.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const KST = 9 * 60 * 60 * 1000;
export const kstDay = (t) => new Date(t + KST).toISOString().slice(0, 10);
export const kstMonth = (t) => kstDay(t).slice(0, 7);
export const isKstSunday = (t) => new Date(t + KST).getUTCDay() === 0;
/** Ms until the next KST midnight. */
export const msToKstMidnight = (t) => { const d = new Date(t + KST); d.setUTCHours(24, 0, 0, 0); return d.getTime() - KST - t; };

/**
 * Hackathon key limits (docs/RULES.md): 30/min, 1,000/day, 10,000/month until 2027-01-19 KST;
 * on Sundays (KST) the usual 10/min and 100/day apply. After 2027-01-19 the usual key: 10/min, 100/day, 1,000/month.
 */
export function expectedLimits(t) {
  const hackathon = kstDay(t) <= '2027-01-19';
  if (!hackathon) return { perMinute: 10, perDay: 100, perMonth: 1000 };
  return isKstSunday(t) ? { perMinute: 10, perDay: 100, perMonth: 10000 } : { perMinute: 30, perDay: 1000, perMonth: 10000 };
}

/** Days from today (inclusive) to the end of the quota period: month end, or 2027-01-19 during the hackathon's January. */
export function daysLeftInPeriod(t) {
  const day = kstDay(t);
  const [y, m] = day.split('-').map(Number);
  let end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  if (day >= '2027-01-01' && day <= '2027-01-19') end = '2027-01-19';
  return Math.round((Date.parse(end) - Date.parse(day)) / 86400e3) + 1;
}

export class BusyError extends Error {
  constructor(waitMs) { super('busy'); this.waitMs = waitMs; }
}

export class Limiter {
  /** headroom: calls per minute kept unused below the limit; maxWaitMs: give up instead of queueing longer. */
  constructor({ now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), concurrency = 3, headroom = 0.2, maxWaitMs = 15000, limitFor = (t) => expectedLimits(t).perMinute } = {}) {
    Object.assign(this, { now, sleep, concurrency, headroom, maxWaitMs, limitFor });
    this.starts = [];
    this.active = 0;
    this.pausedUntil = 0;
    this.headerLimit = null;
  }

  perMinute() {
    const limit = Math.min(this.limitFor(this.now()), this.headerLimit ?? Infinity);
    return Math.max(1, Math.floor(limit * (1 - this.headroom)));
  }

  /** Ms to wait before another call may start (0 = now). */
  waitMs() {
    const t = this.now();
    this.starts = this.starts.filter((s) => t - s < 60_000);
    let w = Math.max(0, this.pausedUntil - t);
    if (this.starts.length >= this.perMinute()) w = Math.max(w, this.starts[0] + 60_000 - t);
    return w;
  }

  async run(fn) {
    const deadline = this.now() + this.maxWaitMs;
    for (;;) {
      const w = this.waitMs();
      if (w === 0 && this.active < this.concurrency) break;
      const step = w || 50;
      if (this.now() + step > deadline) throw new BusyError(w || step);
      await this.sleep(step);
    }
    this.starts.push(this.now());
    this.active++;
    try { return await fn(); } finally { this.active--; }
  }

  pause(ms) { this.pausedUntil = Math.max(this.pausedUntil, this.now() + ms); }

  /** Read X-RateLimit-* headers: learn the real limit and pause when the window is nearly used. */
  observe(headers) {
    const limit = Number(headers.get('x-ratelimit-limit'));
    const remaining = headers.get('x-ratelimit-remaining');
    const reset = Number(headers.get('x-ratelimit-reset'));
    if (limit > 0) this.headerLimit = limit;
    if (remaining !== null && Number(remaining) <= 1 && reset > 0) this.pause(Math.max(0, reset * 1000 - this.now()) + 250);
  }
}

export class Budget {
  constructor({ file = null, now = Date.now, ratio = 0.8, monthReserve = 200, perVisitorDaily = 30, limitsFor = expectedLimits } = {}) {
    Object.assign(this, { file, now, ratio, monthReserve, perVisitorDaily, limitsFor });
    this.state = this.load();
  }

  load() {
    const blank = { day: kstDay(this.now()), month: kstMonth(this.now()), used: 0, monthUsed: 0, visitors: {}, header: null, blockedUntil: 0 };
    if (!this.file) return blank;
    try { return { ...blank, ...JSON.parse(readFileSync(this.file, 'utf8')) }; } catch { return blank; }
  }

  save() {
    if (!this.file) return;
    try { mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file, JSON.stringify(this.state)); } catch { /* read-only fs: memory only */ }
  }

  roll() {
    const t = this.now();
    const day = kstDay(t);
    if (this.state.day !== day) {
      const month = kstMonth(t);
      this.state = { ...this.state, day, used: 0, visitors: {}, header: null, dayStartMonth: null,
        ...(this.state.month !== month ? { month, monthUsed: 0 } : {}) };
      this.save();
    }
  }

  /**
   * The stop line for today: ratio × the day's limit (Sunday-aware), and no more than an even share
   * of what the month had left this morning (minus the reserve) over the days left in the period,
   * so the month does not run out before the results day.
   */
  dailyCap() {
    this.roll();
    const t = this.now();
    const lim = this.limitsFor(t);
    const dayLimit = this.state.header?.dayLimit ?? lim.perDay;
    const dayCap = Math.floor(Math.min(dayLimit, lim.perDay) * this.ratio);
    if (this.state.dayStartMonth == null) return dayCap;
    const pace = Math.floor((this.state.dayStartMonth - this.monthReserve) / daysLeftInPeriod(t));
    return Math.max(0, Math.min(dayCap, pace));
  }

  usedToday() {
    this.roll();
    const h = this.state.header;
    const fromHeader = h?.dayLimit != null && h?.dayRemaining != null ? h.dayLimit - h.dayRemaining : 0;
    return Math.max(this.state.used, fromHeader);
  }

  monthRemaining() {
    const h = this.state.header;
    if (h?.monthRemaining != null) return h.monthRemaining;
    return this.limitsFor(this.now()).perMonth - this.state.monthUsed;
  }

  /** May a live call be made now for this visitor? */
  check(visitor = 'anon') {
    this.roll();
    const t = this.now();
    if (this.state.blockedUntil > t) return { ok: false, reason: 'quota' };
    if (this.monthRemaining() <= this.monthReserve) return { ok: false, reason: 'monthly' };
    if (this.usedToday() >= this.dailyCap()) return { ok: false, reason: 'daily' };
    if ((this.state.visitors[visitor] || 0) >= this.perVisitorDaily) return { ok: false, reason: 'visitor' };
    return { ok: true };
  }

  record(visitor = 'anon', n = 1) {
    this.roll();
    this.state.used += n;
    this.state.monthUsed += n;
    this.state.visitors[visitor] = (this.state.visitors[visitor] || 0) + n;
    if (Object.keys(this.state.visitors).length > 5000) this.state.visitors = {};
    this.save();
  }

  /** Sync with X-Quota-* headers from a GenRank.com response. */
  observe(headers) {
    const num = (k) => { const v = headers.get(k); return v === null || v === '' ? null : Number(v); };
    const h = { dayLimit: num('x-quota-limit'), dayRemaining: num('x-quota-remaining'), monthLimit: num('x-quota-month-limit'), monthRemaining: num('x-quota-month-remaining') };
    if (Object.values(h).some((v) => v !== null)) {
      this.roll();
      // What the month had left when today began = left now + used today (before this header).
      if (this.state.dayStartMonth == null && h.monthRemaining != null) this.state.dayStartMonth = h.monthRemaining + Math.max(0, this.usedToday() - 1);
      this.state.header = h;
      this.save();
    }
  }

  /** After 429 QUOTA_EXCEEDED: stop live calls until Retry-After (or next KST midnight). */
  block(retryAfterSec) {
    this.state.blockedUntil = this.now() + (retryAfterSec > 0 ? retryAfterSec * 1000 : msToKstMidnight(this.now()));
    this.save();
  }

  snapshot() {
    return { day: this.state.day, used: this.usedToday(), cap: this.dailyCap(), monthRemaining: this.monthRemaining(), blocked: this.state.blockedUntil > this.now() };
  }
}
