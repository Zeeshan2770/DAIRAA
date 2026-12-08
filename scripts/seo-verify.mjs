// Runs after scripts/prerender.mjs. Audits what will actually be deployed (dist/), not what the source code intends:
//   - every sitemap URL resolves to a real file with real content (title, description, canonical, one h1, enough text, valid JSON-LD)
//   - titles and descriptions are unique, canonicals point at themselves, nothing in the sitemap is noindex
//   - _redirects has no catch-all that answers 200 for unknown addresses (the cause of "Soft 404"), and unknown addresses get a real 404
//   - robots.txt points at the sitemap and does not block the site
// HTTP statuses are SIMULATED from _redirects using Netlify's documented rules (a real file wins; otherwise the first matching rule).
// This is a build-output check, not a live crawl: confirm the live site with URL Inspection after deploying.
//
//   node scripts/seo-verify.mjs [--strict] [--csv seo-report.csv]
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const args = process.argv.slice(2);
const strict = args.includes('--strict') || process.env.PRERENDER_STRICT === '1' || (process.env.NETLIFY === 'true' && process.env.CONTEXT === 'production');
const csvPath = args.includes('--csv') ? args[args.indexOf('--csv') + 1] : null;
const errors = []; const warnings = [];
const err = (m) => errors.push(m); const warn = (m) => warnings.push(m);
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const isFile = (f) => existsSync(f) && statSync(f).isFile();

// ---- _redirects (Netlify semantics) ----
const rules = (read(join(dist, '_redirects')) ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
  const [from, to, st] = l.split(/\s+/); return { from, to, status: Number(String(st ?? '301').replace('!', '')), force: /!$/.test(st ?? '') };
});
const rx = (from) => new RegExp('^' + from.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '(.*)').replace(/:[A-Za-z]+/g, '([^/]+)') + '/?$');
function fileFor(p) {
  const clean = p.split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return isFile(join(dist, 'index.html')) ? join(dist, 'index.html') : null;
  const direct = join(dist, clean); if (isFile(direct)) return direct;
  const idx = join(dist, clean, 'index.html'); if (isFile(idx)) return idx;
  const html = join(dist, clean + '.html'); if (isFile(html)) return html;
  return null;
}
/** What Netlify answers for a path: { status, file, via } */
function resolve(p) {
  for (const r of rules) {
    if (!rx(r.from).test(p)) continue;
    if (r.status >= 300 && r.status < 400) return { status: r.status, file: null, via: `${r.status} → ${r.to}` };
    const real = fileFor(p);
    if (real && !r.force) break; // a real file shadows a non-forced rewrite
    const target = r.to.replace(/:splat/, p.replace(/^.*?\//, ''));
    return { status: r.status, file: fileFor(target), via: `${r.from} → ${r.to}` };
  }
  const real = fileFor(p);
  if (real) return { status: 200, file: real, via: 'file' };
  return { status: 404, file: join(dist, '404.html'), via: 'no match (Netlify 404)' };
}

// ---- sitemap ----
const sitemap = read(join(dist, 'sitemap.xml'));
let locs = [];
if (!sitemap) err('dist/sitemap.xml is missing, so Google has nothing to discover. Needs the site address (VITE_SITE_URL, SEO settings or the Netlify URL).');
else {
  if (!/^<\?xml/.test(sitemap) || !/<urlset[^>]*sitemaps\.org\/schemas\/sitemap\/0\.9/.test(sitemap) || !/<\/urlset>\s*$/.test(sitemap)) err('sitemap.xml is not a valid urlset document.');
  locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  if (locs.length > 50000) err('sitemap.xml has more than 50,000 URLs: split it.');
  if (new Set(locs).size !== locs.length) err('sitemap.xml lists the same URL more than once.');
}
const origin = locs[0] ? new URL(locs[0]).origin : null;
for (const l of locs) if (new URL(l).origin !== origin) err(`sitemap.xml mixes hosts: ${l}`);

// ---- per-page audit ----
const typeOf = (p) => p === '/' ? 'Home'
  : /^\/universities\/[^/]+\/programs\/[^/]+$/.test(p) ? 'Program at university'
  : /^\/universities\/[^/]+$/.test(p) ? 'University'
  : /^\/programs\/[^/]+$/.test(p) ? 'Program guide'
  : /^\/resources\/[^/]+$/.test(p) ? 'Resource'
  : /^\/blog\/[^/]+$/.test(p) ? 'Blog article'
  : ['/universities', '/programs', '/scholarships', '/resources', '/blog'].includes(p) ? 'Category / listing'
  : 'Static page';
const grab = (html, re) => (html.match(re)?.[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
const rows = [];
for (const loc of locs) {
  const path = new URL(loc).pathname.replace(/\/+$/, '') || '/';
  const r = resolve(path);
  const html = r.file ? read(r.file) : null;
  const row = { url: path, type: typeOf(path), status: r.status, title: '', description: '', canonical: '', h1: 0, words: 0, ld: 'none', issues: [] };
  if (r.status !== 200) row.issues.push(`answers ${r.status} but is in the sitemap`);
  if (!html) { row.issues.push('no HTML file behind this URL'); rows.push(row); continue; }
  row.title = grab(html, /<title>([\s\S]*?)<\/title>/); row.description = grab(html, /<meta name="description" content="([^"]*)"/);
  row.canonical = grab(html, /<link rel="canonical" href="([^"]*)"/);
  const robots = grab(html, /<meta name="robots" content="([^"]*)"/);
  const rootHtml = (html.match(/<div id="root">([\s\S]*?)<\/div>\s*<\/body>/) ?? [, ''])[1];
  row.h1 = (rootHtml.match(/<h1[ >]/g) ?? []).length;
  row.words = rootHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const lds = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (lds.length) { try { lds.forEach((j) => JSON.parse(j)); row.ld = 'valid'; } catch { row.ld = 'INVALID'; row.issues.push('JSON-LD does not parse'); } }
  if (!row.title) row.issues.push('no <title>'); else if (row.title === 'DAIRA — The Circle of Opportunity') row.issues.push('generic shell title (page was not prerendered)');
  if (!row.description) row.issues.push('no meta description');
  if (!row.canonical) row.issues.push('no canonical'); else if (origin && row.canonical !== origin + (path === '/' ? '/' : path)) row.issues.push(`canonical points elsewhere: ${row.canonical}`);
  if (/noindex/i.test(robots)) row.issues.push('noindex but listed in the sitemap');
  if (row.h1 !== 1) row.issues.push(`${row.h1} <h1> elements (needs exactly 1)`);
  if (row.words < 60) row.issues.push(`thin: only ${row.words} words of server-rendered text`);
  rows.push(row);
}
for (const key of ['title', 'description']) {
  const seen = new Map(); for (const r of rows) if (r[key]) seen.set(r[key], [...(seen.get(r[key]) ?? []), r]);
  for (const [, g] of seen) if (g.length > 1) g.forEach((r) => r.issues.push(`duplicate ${key} shared with ${g.length - 1} other page(s)`));
}
for (const r of rows) for (const i of r.issues) (/thin|duplicate description/.test(i) ? warn : err)(`${r.url}: ${i}`);

// ---- site-wide checks ----
const catchAll = rules.find((r) => r.from === '/*' && r.status === 200);
if (catchAll) err(`_redirects has a catch-all "${catchAll.from} ${catchAll.to} 200": every unknown address would answer 200 with an empty page (Soft 404).`);
const last = rules[rules.length - 1];
if (!last || last.from !== '/*' || last.status !== 404) err('_redirects should end with "/*  /404.html  404" so unknown addresses get a real 404.');
const nf = read(join(dist, '404.html'));
if (!nf) err('dist/404.html is missing.'); else if (!/<meta name="robots" content="noindex/.test(nf)) err('404.html is not noindex.');
const robotsTxt = read(join(dist, 'robots.txt'));
if (!robotsTxt) err('robots.txt is missing.');
else { if (/^\s*Disallow:\s*\/\s*$/m.test(robotsTxt)) err('robots.txt blocks the whole site.'); if (origin && !robotsTxt.includes(`Sitemap: ${origin}/sitemap.xml`)) err('robots.txt does not point at the sitemap.'); }

// ---- probes: the cases Google and visitors actually hit ----
const probes = [['/', 200], ['/universities', 200], ['/scholarships', 200], ['/programs', 200], ['/resources', 200], ['/blog', 200], ['/about', 200],
  ['/universities/__no-such-university__', 404], ['/universities/__a__/programs/__b__', 404], ['/programs/__no-such-program__', 404], ['/resources/__no-such-resource__', 404], ['/blog/__no-such-post__', 404], ['/scholarships/__x__', 404], ['/totally-unknown-address', 404],
  ['/app/student', 200], ['/login', 200], ['/login/mentor', 200], ['/events', 200], ['/events/some-event', 200], ['/verify-certificate/ABC', 200]];
const probeRows = probes.map(([p, want]) => { const r = resolve(p); return { p, want, got: r.status, via: r.via, ok: r.status === want }; });
for (const x of probeRows) if (!x.ok) err(`probe ${x.p}: expected ${x.want}, would answer ${x.got} (${x.via})`);

// ---- report ----
const pad = (s, n) => String(s).slice(0, n).padEnd(n);
console.log(`\nseo-verify: ${rows.length} sitemap URL(s)${origin ? ' on ' + origin : ''}\n`);
const byType = {}; for (const r of rows) (byType[r.type] ??= []).push(r);
for (const [t, g] of Object.entries(byType)) console.log(`  ${pad(t, 24)} ${String(g.length).padStart(4)} page(s), ${g.filter((r) => !r.issues.length).length} clean`);
console.log('\nProbes (simulated from _redirects):');
for (const x of probeRows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${pad(x.p, 40)} ${x.got}  ${x.via}`);
if (warnings.length) { console.log(`\nWarnings (${warnings.length}):`); warnings.slice(0, 25).forEach((w) => console.log('  - ' + w)); if (warnings.length > 25) console.log(`  … and ${warnings.length - 25} more`); }
if (errors.length) { console.log(`\nErrors (${errors.length}):`); errors.slice(0, 40).forEach((e) => console.log('  - ' + e)); if (errors.length > 40) console.log(`  … and ${errors.length - 40} more`); }
else console.log('\nNo errors.');
if (csvPath) {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  writeFileSync(csvPath, ['URL,Page type,HTTP status (simulated),Title,Canonical,H1 count,Words,JSON-LD,Issues', ...rows.map((r) => [r.url, r.type, r.status, r.title, r.canonical, r.h1, r.words, r.ld, r.issues.join('; ') || 'ok'].map(q).join(','))].join('\n') + '\n');
  console.log(`\nWrote ${csvPath}`);
}
if (errors.length && strict) { console.error('\nseo-verify: strict mode, failing the build.'); process.exit(1); }
