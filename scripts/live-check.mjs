// Minimal live check: search → report (4 calls) → one question's answers → featured. ~7 calls.
// Run: GENRANK_MODE=live GENRANK_RECORD=1 node scripts/live-check.mjs "<brand>"
import { loadEnv } from '../lib/env.js';
loadEnv();
const g = await import('../lib/genrank.js');
if (g.mode() !== 'live') { console.error('Set GENRANK_MODE=live (and GENRANK_API_KEY in .env).'); process.exit(1); }
const q = process.argv[2] || '스타벅스';
const s = await g.search({ q });
console.log('search', q, '→', s.entities.slice(0, 3).map((e) => `${e.name} [${e.id}] ${e.categories?.map((c) => c.key).join(',')} incl=${e.score_summary?.inclusion_rate_4w}`));
const id = s.entities[0]?.id;
if (id) {
  const r = await g.report({ id });
  const ov = r.overview;
  console.log('focus', r.focus, 'partial', r.partial, 'week', r.rankings?.week_start, 'method', r.rankings?.methodology_version);
  console.log('categories', ov.categories.map((c) => `${c.key} L${c.level} ${c.rank}/${c.total} m=${c.mentions_4w}`).slice(0, 6));
  console.log('summary', ov.entity.score_summary, 'site', ov.entity.site && { host: ov.entity.site.host, cited: ov.entity.site.cited_answers });
  console.log('surfaces', r.matrix?.surfaces);
  const me = r.matrix?.rows.find((x) => x.id === ov.entity.id);
  console.log('me row', me && { rank: me.rank, pinned: me.pinned, cells: me.cells.map((c) => `${c.mentions}/${c.trials}`).join(' ') });
  console.log('rankings', r.rankings?.rankings.slice(0, 5).map((x) => `${x.rank} ${x.name} ${x.score} prev=${x.previous_rank}`));
  console.log('citations', r.citations?.week_start, r.citations?.answers?.length, r.citations?.domains?.slice(0, 5).map((d) => `${d.domain}:${d.type}:${d.responses}`));
  console.log('questions', ov.questions.slice(0, 3).map((x) => `${x.slug} ${x.inclusion_rate_4w} models=${x.models?.length}`));
  console.log('trend', JSON.stringify(ov.trend?.[0]?.points));
  const slug = ov.questions[0]?.slug;
  if (slug) {
    const a = await g.answers({ slug });
    console.log('answers', a.week_start, a.models?.map((m) => `${m.model_id}=${m.name}`), a.responses?.map((x) => `${x.model_id}:${x.status}:${x.entities?.length}:${(x.response_text || '').length}`));
  }
}
const f = await g.featured();
console.log('featured', f.items);
console.log('usage', g.usage());
