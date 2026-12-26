// One-off recording of the extra data the prototypes need (~15 calls). Run with GENRANK_MODE=live GENRANK_RECORD=1.
import { loadEnv } from '../lib/env.js';
loadEnv();
const g = await import('../lib/genrank.js');
if (g.mode() !== 'live') { console.error('GENRANK_MODE=live required'); process.exit(1); }
const SB = '0dcec988-af33-4d25-aca3-f1f2023c14c5';
const log = (k, v) => console.log(k, JSON.stringify(v).slice(0, 400));
const safe = async (k, p) => { try { const r = await p; log(k, r); return r; } catch (e) { console.log(k, 'ERR', e.status, e.code, e.message); return null; } };
await safe('ehist', g.gr(`/entities/${SB}/history`, { weeks: 12, categories: 4 }));
await safe('chist', g.gr('/categories/products-food-coffee/history', { weeks: 12, top: 10, entity: SB }));
await safe('egraph', g.gr(`/entities/${SB}/graph`, { limit: 20 }));
await safe('qcapsule', g.gr('/questions/food-coffee-best-capsule-coffee/results', {}));
const s = await safe('search-mega', g.gr('/entities/search', { q: '메가커피', limit: 8 }));
const mega = s?.entities?.[0]?.id;
if (mega) {
  await safe('ov-mega', g.gr(`/entities/${mega}/overview`, {}));
  await safe('matrix2', g.gr('/categories/products-food-coffee/matrix', { limit: 10, pin: [SB, mega] }));
}
await safe('runs', g.gr('/runs', { weeks: 4 }));
for (const k of ['places-cafes', 'products-food-snacks', 'products-fashion-shoes', 'places-accommodations', 'products-beauty-fragrance']) {
  await safe(`rank-${k}`, g.gr(`/categories/${k}/rankings`, { limit: 20 }));
}
for (const k of ['products-food-snacks', 'products-fashion-shoes']) await safe(`chist-${k}`, g.gr(`/categories/${k}/history`, { weeks: 12, top: 10 }));
console.log('usage', g.usage());
