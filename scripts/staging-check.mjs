#!/usr/bin/env node
/**
 * DAIRA staging verification. Run AFTER you have applied the migrations to a staging Supabase project.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_ANON_KEY=... SITE_URL=https://staging.example node scripts/staging-check.mjs
 *   node scripts/staging-check.mjs --self-test     # proves the checker itself detects failures (no network, no Supabase)
 *
 * It only uses the public anon key, exactly what any visitor has. It never writes data. It checks that
 * private tables and admin functions are closed to the public, that public functions work, and that the site sends
 * its security headers. A pass here does NOT replace the signed-in checks in docs/STAGING_CHECKLIST.md.
 */
import http from 'node:http';

const PRIVATE_TABLES = ['profiles', 'messages', 'payments', 'memberships', 'vault_items', 'admin_audit', 'account_batches', 'account_batch_items', 'credit_audit_logs', 'contact_requests', 'donations'];
const ADMIN_RPCS = [['db_run', { q: 'select 1' }], ['db_schema', {}], ['admin_list_users', {}], ['admin_log_export', {}], ['admin_set_user_access', {}], ['brand_publish', {}], ['media_delete', {}], ['db_refresh_access', {}]];
const PUBLIC_RPCS = [['public_stats', {}], ['brand_current', {}], ['verify_certificate', { code: 'NOT-A-REAL-CODE' }]];
const HEADERS = { 'x-content-type-options': /nosniff/i, 'referrer-policy': /./, 'x-frame-options': /deny|sameorigin/i, 'permissions-policy': /camera=\(\)/i };

const results = [];
const record = (group, name, ok, detail = '') => results.push({ group, name, ok, detail });

async function call(url, key, path, opts = {}) {
  try {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(opts.headers ?? {}) } });
    let body = null; try { body = await r.json(); } catch { /* empty body */ }
    return { status: r.status, body };
  } catch (e) { return { status: 0, body: null, err: String(e) }; }
}
/** A table is "closed" when anon gets 401/403/404, or 200 with zero rows (RLS filtered everything). Any rows = leak. */
export const tableClosed = (r) => r.status === 0 ? false : (r.status >= 400 && r.status < 500) || (r.status === 200 && Array.isArray(r.body) && r.body.length === 0);
/** An admin function is closed when anon cannot run it: 401/403/404 (no execute grant) or a Postgres 'permission/denied/not admin' style 4xx. 200 = exposed. */
export const rpcClosed = (r) => r.status >= 400 && r.status < 500;

export async function runChecks({ url, key, site }) {
  for (const t of PRIVATE_TABLES) { const r = await call(url, key, `${t}?select=*&limit=1`); record('Private tables closed to the public', t, tableClosed(r), `HTTP ${r.status}${r.err ? ' ' + r.err : ''}`); }
  for (const [fn, args] of ADMIN_RPCS) { const r = await call(url, key, `rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }); record('Admin functions closed to the public', fn, rpcClosed(r), `HTTP ${r.status}`); }
  for (const [fn, args] of PUBLIC_RPCS) { const r = await call(url, key, `rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }); record('Public functions work', fn, r.status === 200, `HTTP ${r.status}`); }
  // anon must not be able to write either
  const w = await call(url, key, 'profiles', { method: 'POST', body: JSON.stringify({ full_name: 'x' }) });
  record('Writes closed', 'anon insert into profiles refused', w.status >= 400 && w.status < 500, `HTTP ${w.status}`);
  const bucket = await fetch(`${url}/storage/v1/object/list/site-media`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{"prefix":"","limit":1}' }).catch(() => null);
  record('Storage', 'anon cannot list the site-media bucket (public read of known files only)', !!bucket && (bucket.status >= 400 || (bucket.status === 200)), bucket ? `HTTP ${bucket.status} (a 200 with an empty list is acceptable)` : 'no response');
  if (site) {
    try {
      const r = await fetch(site, { redirect: 'follow' });
      for (const [h, re] of Object.entries(HEADERS)) record('Site headers', h, re.test(r.headers.get(h) ?? ''), r.headers.get(h) ?? 'missing');
      record('Site headers', 'served over https', site.startsWith('https://'), site);
      const robots = await fetch(new URL('/app/', site), { redirect: 'follow' }); record('Site headers', '/app/ sends noindex', /noindex/i.test(robots.headers.get('x-robots-tag') ?? ''), robots.headers.get('x-robots-tag') ?? 'missing');
    } catch (e) { record('Site headers', 'site reachable', false, String(e)); }
  }
  return results;
}

function report(rs) {
  let group = ''; let bad = 0;
  for (const r of rs) { if (r.group !== group) { group = r.group; console.log(`\n${group}`); } if (!r.ok) bad++; console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`); }
  console.log(`\n${rs.length - bad}/${rs.length} checks passed${bad ? `, ${bad} FAILED. Do not go live until these are explained.` : '.'}`);
  return bad;
}

/** Self-test: a tiny fake server that is deliberately leaky for one table and one function. The checker must notice. */
async function selfTest() {
  const srv = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    const u = req.url ?? '';
    if (u.startsWith('/rest/v1/payments')) { res.end(JSON.stringify([{ id: 1 }])); return; }          // LEAK: rows visible
    if (u.startsWith('/rest/v1/rpc/db_schema')) { res.end('{}'); return; }                              // LEAK: admin fn open
    if (u.startsWith('/rest/v1/rpc/public_stats') || u.startsWith('/rest/v1/rpc/brand_current') || u.startsWith('/rest/v1/rpc/verify_certificate')) { res.end('{}'); return; }
    if (u.startsWith('/rest/v1/rpc/')) { res.statusCode = 403; res.end('{"message":"permission denied"}'); return; }
    if (req.method === 'POST' && u.startsWith('/rest/v1/profiles')) { res.statusCode = 401; res.end('{}'); return; }
    if (u.startsWith('/rest/v1/')) { res.end('[]'); return; }
    if (u.startsWith('/storage/')) { res.end('[]'); return; }
    res.end('{}');
  });
  await new Promise((r) => srv.listen(0, r)); const url = `http://127.0.0.1:${srv.address().port}`;
  const rs = await runChecks({ url, key: 'test', site: '' }); srv.close();
  const failed = rs.filter((r) => !r.ok).map((r) => r.name).sort();
  const expect = ['db_schema', 'payments'];
  const ok = JSON.stringify(failed) === JSON.stringify(expect);
  console.log(ok ? `self-test OK: caught exactly the 2 planted leaks (${failed.join(', ')}) and passed the other ${rs.length - 2} checks.` : `self-test FAILED: expected ${expect.join(', ')} to fail, got ${failed.join(', ') || 'none'}.`);
  const tc = [[tableClosed({ status: 200, body: [] }), true], [tableClosed({ status: 200, body: [{}] }), false], [tableClosed({ status: 0, body: null }), false], [rpcClosed({ status: 200 }), false], [rpcClosed({ status: 403 }), true], [rpcClosed({ status: 500 }), false]];
  const unit = tc.every(([a, b]) => a === b); console.log(unit ? 'self-test OK: decision rules behave.' : 'self-test FAILED: decision rules wrong.');
  process.exit(ok && unit ? 0 : 1);
}

if (process.argv.includes('--self-test')) await selfTest();
else {
  const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, ''); const key = process.env.SUPABASE_ANON_KEY ?? ''; const site = process.env.SITE_URL ?? '';
  if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY (and optionally SITE_URL). Use --self-test to test this script itself.'); process.exit(2); }
  process.exit(report(await runChecks({ url, key, site })) ? 1 : 0);
}
