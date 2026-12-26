// Screenshot helper (no dependencies): drives headless Chrome over the DevTools protocol.
// Usage: node scripts/shot.mjs <baseUrl> <outDir>
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = process.argv[3] || 'docs/screenshots';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(OUT, { recursive: true });

const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'shot-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ }
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await evaluate(expr)) return true; await sleep(100); } throw new Error(`timeout: ${expr}`); };

async function shot(name, { url, width = 1280, dark = false, full = true, before } = {}) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: width < 600 ? 2 : 1, mobile: width < 600 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  await evaluate('localStorage.clear()').catch(() => {});
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(150);
  await send('Page.navigate', { url });
  await sleep(300);
  await waitFor("document.querySelector('main') && !document.querySelector('main .skeleton, main .loading')");
  await sleep(900);
  if (before) await before();
  await sleep(300);
  const { contentSize } = await send('Page.getLayoutMetrics');
  const clip = full ? { x: 0, y: 0, width, height: Math.min(Math.ceil(contentSize.height), 6000), scale: 1 } : undefined;
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(clip ? { clip } : {}) });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  const overflow = await evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth');
  console.log(`${name}.png${overflow ? '  ⚠ horizontal overflow' : ''}`);
}

await send('Page.enable');
await send('Runtime.enable');
const ID = process.env.SHOT_ID || 'sample-saebom-dental';
await shot('1-home', { url: `${BASE}/#/`, full: false });
await shot('2-report', { url: `${BASE}/#/b/${ID}` });
await shot('3-answers', {
  url: `${BASE}/#/b/${ID}`, full: false,
  before: async () => {
    await evaluate("document.querySelector('[data-goto-q]')?.click() || document.querySelector('[data-answers]').click()");
    await waitFor("document.querySelector('.answer-text')");
    await sleep(700);
    await evaluate("document.querySelector('.answers').scrollIntoView({block:'center'})");
  },
});
await shot('4-search', { url: `${BASE}/#/search?q=${encodeURIComponent(process.env.SHOT_Q || '치과')}`, full: false });
if (process.env.SHOT_VS) await shot('7-vs', { url: `${BASE}/#/vs/${process.env.SHOT_VS}` });
await shot('8-weekly', { url: `${BASE}/#/weekly` });
await shot('5-mobile', { url: `${BASE}/#/b/${ID}`, width: 390 });
await shot('6-dark', { url: `${BASE}/#/b/${ID}`, dark: true, full: false });
ws.close();
chrome.kill();
