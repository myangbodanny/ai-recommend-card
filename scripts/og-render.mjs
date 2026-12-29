// Pre-renders 1200×630 link-preview images for example pages with the app's own share card (public/js/share.js),
// then writes lib/og-images.js. Uses whatever the server returns, so run it against GENRANK_MODE=fixtures (0 calls).
// Usage: GENRANK_MODE=fixtures PORT=3130 node server.js &   then
//        PLAYWRIGHT=/path/to/playwright/index.mjs BASE=http://localhost:3130 node scripts/og-render.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3130';
const PAGES = [
  'b/0dcec988-af33-4d25-aca3-f1f2023c14c5',
  'vs/0dcec988-af33-4d25-aca3-f1f2023c14c5/b557293f-367b-434c-88a3-cf06f963bd3d',
];
const OUT = new URL('../public/og/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
const images = {};
for (const key of PAGES) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await p.goto(`${BASE}/${key}`);
  await p.waitForSelector('#card', { timeout: 15000 });
  const mode = await p.evaluate(() => document.getElementById('banner')?.textContent || '');
  if (/샘플/.test(mode)) throw new Error(`${key}: sample data, not rendering a preview from it`);
  await p.click('#card');
  await p.waitForSelector('[data-act="save"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="save"]')]);
  const file = `${key.replace(/\//g, '-').replace(/([0-9a-f]{8})-[0-9a-f-]{27}/g, '$1')}.png`;
  await dl.saveAs(new URL(file, OUT).pathname);
  images[key] = `og/${file}`;
  console.log(key, '→', images[key]);
  await p.close();
}
await browser.close();
writeFileSync(new URL('../lib/og-images.js', import.meta.url), `// Pre-rendered 1200×630 preview images (scripts/og-render.mjs). Keys: b/<id>, vs/<a>/<b>. Missing → /og.png.
export const OG_IMAGES = ${JSON.stringify(images, null, 2)};
`);
