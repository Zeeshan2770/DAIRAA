#!/usr/bin/env node
// Checks the external links of every PUBLISHED resource and writes a report. Run it from your own computer (the build sandbox cannot reach these sites).
//   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/check-resource-links.mjs [report.csv]
// It only reads (public functions, same as visitors) and never changes the database. Open anything marked "broken" or "check by hand",
// then record the result in Manage → Programs & resources → Resources → Link check. A site that blocks bots (403/429) is NOT reported as broken.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
try { for (const l of readFileSync(join(root, '.env'), 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch { /* no .env */ }
const base = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
const out = process.argv[2] || 'resource-link-report.csv';

async function rpc(fn, args = {}) {
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status}`);
  return r.json();
}
export function classify(status, error) {
  if (error) return /abort|timeout/i.test(error) ? 'check by hand (timed out)' : 'broken (cannot connect)';
  if (status >= 200 && status < 300) return 'ok';
  if (status === 404 || status === 410) return 'broken';
  if (status === 401 || status === 403 || status === 429 || status === 999) return 'check by hand (site may block automated checks)';
  if (status >= 500) return 'check by hand (server error)';
  return 'check by hand';
}
async function probe(url) {
  const opts = { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'DAIRA-link-check/1.0 (+resource review)' } };
  try {
    let r = await fetch(url, { ...opts, method: 'HEAD' });
    if (r.status === 405 || r.status === 403 || r.status === 400) r = await fetch(url, { ...opts, method: 'GET' });
    return { status: r.status, final: r.url, error: '' };
  } catch (e) { return { status: 0, final: '', error: String(e?.message || e) }; }
}
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!base || !key) { console.error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or put them in .env).'); process.exit(1); }
  const list = []; for (let o = 0; o < 1200; o += 60) { const r = await rpc('public_resources', { p_limit: 60, p_offset: o }); list.push(...r.items); if (r.items.length < 60) break; }
  const rows = []; let i = 0;
  async function worker() {
    while (i < list.length) {
      const it = list[i++]; const full = await rpc('public_resource', { p_slug: it.slug });
      if (!full?.url) { rows.push([it.slug, '', '', '', 'no external link (file only)']); continue; }
      const p = await probe(full.url); rows.push([it.slug, full.url, p.status || '', p.final !== full.url ? p.final : '', classify(p.status, p.error)]);
      process.stdout.write('.');
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  rows.sort((a, b) => String(a[4]).localeCompare(String(b[4])) || a[0].localeCompare(b[0]));
  writeFileSync(out, ['slug,url,http_status,redirected_to,result', ...rows.map((r) => r.map(cell).join(','))].join('\r\n') + '\r\n');
  const n = (k) => rows.filter((r) => String(r[4]).startsWith(k)).length;
  console.log(`\n${rows.length} checked: ${n('ok')} ok, ${n('broken')} broken, ${n('check by hand')} to check by hand. Report: ${out}`);
}
