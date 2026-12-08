import { useMemo, useState } from 'react';
import { Download, Play, Save, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toCsv, downloadCsv } from '@/lib/csv';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';
import manifest from '@/content/migrations.json';

type Col = { name: string; type: string; nullable: boolean; default: string | null };
type Tbl = { name: string; rls: boolean; rows_estimate: number; policies: number; indexes: number; columns: Col[] };
type Fn = { name: string; args: string; definer: boolean; search_path_set: boolean; anon: boolean; authenticated: boolean };
type Pol = { table: string; name: string; cmd: string; roles: string[] | string; using: string | null; check: string | null };
type Run = { rows?: Record<string, unknown>[]; columns?: string[]; truncated?: boolean; ms?: number; error?: string };
type Saved = { id: string; name: string; sql: string };
type Hist = { id: number; at: string; detail: { sql?: string; status?: string; rows?: number } };
const TABS = ['Tables', 'Security', 'SQL', 'Migrations'] as const; type Tab = typeof TABS[number];
const INTENDED_ANON = ['is_admin', 'verify_certificate', 'submit_contact', 'submit_donation', 'public_stats', 'brand_current'];
const TEMPLATES: [string, string][] = [
  ['Accounts by role and status', "select role, status, count(*) as accounts from public.profiles group by 1, 2 order by 1, 2"],
  ['Largest tables (estimate)', "select relname as table_name, reltuples::bigint as rows_estimate from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 2 desc limit 20"],
  ['Tables without any policy', "select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) order by 1"],
  ['New accounts per day (30 days)', "select created_at::date as day, count(*) from public.profiles where created_at > now() - interval '30 days' group by 1 order by 1"],
];
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const cell = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function Database() {
  const [tab, setTab] = useState<Tab>('Tables');
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <header><h1 className="t-admin-title text-[var(--heading)]">Database workspace</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--muted)]">Look at how the database is built and run read-only queries. Nothing here can change data. Structural changes go through migration files (see Migrations). Every query is recorded in the audit log.</p></header>
      <div role="tablist" aria-label="Database workspace" className="flex flex-wrap gap-1">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-[44px] rounded-full px-4 text-sm font-medium ${tab === t ? 'bg-[#2058A5] text-white' : 'bg-[var(--card)] text-[var(--fg)] border border-[var(--glass-border)]'}`}>{t}</button>)}
      </div>
      {tab === 'Tables' && <Tables />}{tab === 'Security' && <Security />}{tab === 'SQL' && <Sql />}{tab === 'Migrations' && <Migrations />}
    </div>
  );
}

function Tables() {
  const schema = useAsync(async () => unwrap(await supabase.rpc('db_schema')) as Tbl[], []);
  const pols = useAsync(async () => unwrap(await supabase.rpc('db_policies')) as Pol[], []);
  const [q, setQ] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const shown = (schema.data ?? []).filter((t) => t.name.includes(q.trim().toLowerCase()));
  const cur = schema.data?.find((t) => t.name === sel);
  if (schema.loading) return <Skeleton className="h-40" />; if (schema.error) return <Banner kind="error">{schema.error}</Banner>;
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <GlassCard className="grid content-start gap-2 p-3">
        <TextField label={`Find a table (${schema.data?.length ?? 0})`} value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="max-h-[60vh] overflow-auto text-sm">{shown.map((t) => <li key={t.name}><button className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2 text-left ${sel === t.name ? 'bg-[#D8E8FF] text-[#183B63]' : 'hover:bg-[var(--bg-2)]'}`} onClick={() => setSel(t.name)} aria-pressed={sel === t.name}><span className="truncate">{t.name}</span>{!t.rls && <span className="rounded bg-[#FBE4E6] px-1.5 text-xs text-[#B3303A]">no RLS</span>}</button></li>)}</ul>
      </GlassCard>
      <GlassCard className="grid content-start gap-3 p-4">
        {!cur ? <p className="text-sm text-[var(--muted)]">Choose a table to see its columns, policies and size.</p> : <>
          <div><h2 className="t-card">{cur.name}</h2><p className="text-sm text-[var(--muted)]">About {cur.rows_estimate.toLocaleString()} rows (an estimate, refreshed by the database) · {cur.indexes} indexes · {cur.policies} policies · row-level security {cur.rls ? 'on' : <strong className="text-[#B3303A]">OFF</strong>}</p></div>
          <DataTable label={`${cur.name} columns`} rows={cur.columns} rowId={(c) => c.name} pageSize={50} searchable={false} cols={[{ key: 'name', label: 'Column' }, { key: 'type', label: 'Type' }, { key: 'nullable', label: 'Nullable', value: (c) => (c.nullable ? 'yes' : 'no') }, { key: 'default', label: 'Default', value: (c) => c.default ?? '—' }]} />
          <h3 className="text-sm font-semibold">Policies</h3>
          {(pols.data ?? []).filter((p) => p.table === cur.name).length === 0 ? <p className="text-sm text-[var(--muted)]">None. With row-level security on, nobody except the server can read or write this table.</p> :
            <ul className="grid gap-2 text-sm">{(pols.data ?? []).filter((p) => p.table === cur.name).map((p) => <li key={p.name} className="rounded-lg border border-[var(--glass-border)] p-2"><strong>{p.name}</strong> · {p.cmd} · {Array.isArray(p.roles) ? p.roles.join(', ') : String(p.roles)}{p.using && <code className="mt-1 block break-all text-xs text-[var(--muted)]">using {p.using}</code>}{p.check && <code className="mt-1 block break-all text-xs text-[var(--muted)]">check {p.check}</code>}</li>)}</ul>}
          <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(`select * from public.${cur.name} limit 50`); }}>Copy a starter query</Button>
        </>}
      </GlassCard>
    </div>
  );
}

function Security() {
  const fns = useAsync(async () => unwrap(await supabase.rpc('db_functions')) as Fn[], []);
  const schema = useAsync(async () => unwrap(await supabase.rpc('db_schema')) as Tbl[], []);
  const [msg, setMsg] = useState<string | null>(null);
  if (fns.loading || schema.loading) return <Skeleton className="h-40" />; if (fns.error || schema.error) return <Banner kind="error">{fns.error || schema.error}</Banner>;
  const noRls = (schema.data ?? []).filter((t) => !t.rls); const anon = (fns.data ?? []).filter((f) => f.anon); const unexpected = anon.filter((f) => !INTENDED_ANON.includes(f.name));
  const noPath = (fns.data ?? []).filter((f) => f.definer && !f.search_path_set);
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[['Tables without row-level security', noRls.length], ['Functions open to visitors that should not be', unexpected.length], ['Privileged functions without a fixed search path', noPath.length]].map(([l, n]) => (
          <GlassCard key={l as string} className={`p-4 ${n ? 'ring-1 ring-[#DC5B64]' : ''}`}><p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{l as string}</p><p className="font-display text-3xl font-semibold">{n as number}</p><p className="text-xs text-[var(--muted)]">{n ? 'Needs attention' : 'None found'}</p></GlassCard>))}
      </div>
      {noRls.length > 0 && <Banner kind="error">No row-level security: {noRls.map((t) => t.name).join(', ')}</Banner>}
      {unexpected.length > 0 && <Banner kind="error">Unexpectedly open to visitors: {unexpected.map((f) => f.name).join(', ')}</Banner>}
      {msg && <Banner kind="info">{msg}</Banner>}
      <GlassCard className="flex flex-wrap items-center justify-between gap-2 p-4"><p className="max-w-xl text-sm text-[var(--muted)]">After adding tables with a migration, press this so the read-only workspace can see them. It only grants read access to this workspace.</p><Button variant="ghost" onClick={async () => { const { data, error } = await supabase.rpc('db_refresh_access'); setMsg(error ? err(error) : `Read access refreshed for ${data} tables.`); }}>Refresh read access</Button></GlassCard>
      <section aria-labelledby="fh"><h2 id="fh" className="mb-2 font-display text-lg font-semibold">Functions ({fns.data?.length})</h2>
        <DataTable label="functions" rows={fns.data ?? []} rowId={(f) => f.name + f.args} pageSize={15} cols={[{ key: 'name', label: 'Name' }, { key: 'args', label: 'Arguments', value: (f) => f.args || '—' }, { key: 'definer', label: 'Runs as', value: (f) => (f.definer ? 'owner (privileged)' : 'caller') }, { key: 'sp', label: 'Search path fixed', value: (f) => (f.definer ? (f.search_path_set ? 'yes' : 'NO') : 'n/a') }, { key: 'anon', label: 'Visitors', value: (f) => (f.anon ? 'can run' : 'no') }, { key: 'auth', label: 'Signed in', value: (f) => (f.authenticated ? 'can run' : 'no') }]} />
      </section>
    </div>
  );
}

function Sql() {
  const [sql, setSql] = useState(TEMPLATES[0][1]); const [res, setRes] = useState<Run | null>(null); const [busy, setBusy] = useState(false); const [name, setName] = useState(''); const [msg, setMsg] = useState<string | null>(null);
  const saved = useAsync(async () => unwrap(await supabase.from('db_saved_queries').select('id,name,sql').order('created_at', { ascending: false })) as Saved[], []);
  const hist = useAsync(async () => unwrap(await supabase.from('admin_audit').select('id,at,detail').eq('action', 'db.query').order('at', { ascending: false }).limit(15)) as Hist[], []);
  async function run() {
    setBusy(true); setRes(null); setMsg(null);
    const { data, error } = await supabase.rpc('db_run', { p_sql: sql });
    setBusy(false); setRes(error ? { error: err(error) } : (data as Run)); void hist.reload();
  }
  async function save() { const { error } = await supabase.from('db_saved_queries').insert({ name: name.trim(), sql }); if (error) return setMsg(err(error)); setName(''); setMsg('Saved.'); void saved.reload(); }
  const cols = useMemo(() => res?.columns ?? [], [res]);
  async function exportCsv() {
    if (!res?.rows) return; await supabase.rpc('admin_log_export', { p_what: 'query', p_rows: res.rows.length });
    downloadCsv(`daira-query-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(cols, res.rows.map((r) => cols.map((c) => r[c]))));
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="grid content-start gap-3">
        <GlassCard className="grid gap-3 p-4">
          <label htmlFor="sqlbox" className="text-sm font-medium">Read-only query <span className="font-normal text-[var(--muted)]">(SELECT, WITH, VALUES or TABLE; one statement; 500 rows; Ctrl or Cmd + Enter to run)</span></label>
          <textarea id="sqlbox" spellCheck={false} className="field min-h-[160px] font-mono text-sm" value={sql} maxLength={4000} onChange={(e) => setSql(e.target.value)} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void run(); } }} />
          <div className="flex flex-wrap items-center gap-2"><Button onClick={run} loading={busy}><Play className="h-4 w-4" aria-hidden /> Run</Button>
            <select aria-label="Start from a template" className="field max-w-[260px]" value="" onChange={(e) => e.target.value && setSql(TEMPLATES[Number(e.target.value)][1])}><option value="">Templates…</option>{TEMPLATES.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select>
            <span className="text-xs text-[var(--muted)]">{sql.length}/4000</span></div>
        </GlassCard>
        {res?.error && <Banner kind="error">{res.error}</Banner>}
        {res?.rows && <div className="grid gap-2" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--muted)]"><span>{res.rows.length} row{res.rows.length === 1 ? '' : 's'}{res.truncated ? ' (more exist; add a LIMIT or a filter)' : ''} · {res.ms} ms</span><Button variant="ghost" onClick={exportCsv}><Download className="h-4 w-4" aria-hidden /> Export CSV</Button></div>
          {res.rows.length === 0 ? <p className="text-sm text-[var(--muted)]">No rows.</p> : <DataTable label="query results" rows={res.rows.map((r, i) => ({ ...r, __i: i }))} rowId={(r) => String(r.__i)} pageSize={25} cols={cols.map((c) => ({ key: c, label: c, value: (r: Record<string, unknown>) => cell(r[c]) }))} />}
        </div>}
      </div>
      <aside className="grid content-start gap-3" aria-label="Saved queries and recent runs">
        <GlassCard className="grid gap-2 p-3"><h2 className="text-sm font-semibold">Saved queries</h2>
          {msg && <p className="text-xs text-[var(--muted)]">{msg}</p>}
          <ul className="grid gap-1 text-sm">{(saved.data ?? []).map((s) => <li key={s.id} className="flex items-center justify-between gap-1"><button className="min-h-[36px] truncate text-left underline" onClick={() => setSql(s.sql)}>{s.name}</button><button aria-label={`Delete ${s.name}`} className="p-1 text-[#B3303A]" onClick={async () => { await supabase.from('db_saved_queries').delete().eq('id', s.id); void saved.reload(); }}><Trash2 className="h-3.5 w-3.5" aria-hidden /></button></li>)}{!saved.data?.length && <li className="text-[var(--muted)]">None yet.</li>}</ul>
          <div className="flex gap-1"><input aria-label="Name for this query" className="field" placeholder="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /><button type="button" className="btn-ghost" aria-label="Save this query" disabled={name.trim().length < 2} onClick={save}><Save className="h-4 w-4" aria-hidden /></button></div></GlassCard>
        <GlassCard className="grid gap-2 p-3"><h2 className="text-sm font-semibold">Recent runs</h2>
          <ul className="grid gap-1 text-xs">{(hist.data ?? []).map((h) => <li key={h.id}><button className="w-full truncate text-left underline" title={h.detail.sql} onClick={() => h.detail.sql && setSql(h.detail.sql)}>{h.detail.sql || '(no text recorded)'}</button><span className="text-[var(--muted)]">{new Date(h.at).toLocaleTimeString()} · {h.detail.status}{h.detail.rows !== undefined ? ` · ${h.detail.rows} rows` : ''}</span></li>)}{!hist.data?.length && <li className="text-[var(--muted)]">Nothing yet.</li>}</ul></GlassCard>
      </aside>
    </div>
  );
}

function Migrations() {
  const m = useAsync(async () => unwrap(await supabase.rpc('db_migrations')) as { available: boolean; versions: string[] }, []);
  if (m.loading) return <Skeleton className="h-32" />; if (m.error) return <Banner kind="error">{m.error}</Banner>;
  const applied = new Set(m.data?.versions ?? []);
  const rows = manifest.map((x) => ({ ...x, state: !m.data?.available ? 'unknown' : applied.has(x.version) ? 'applied' : 'not applied' }));
  return (
    <div className="grid gap-4">
      {!m.data?.available ? <Banner kind="info">This project has no migration history table, which is normal when migrations were pasted into the SQL editor instead of applied with the Supabase CLI. The list below shows the migrations that ship with this version of DAIRA, but it cannot tell you which ones ran.</Banner> :
        rows.some((r) => r.state === 'not applied') ? <Banner kind="error">{rows.filter((r) => r.state === 'not applied').length} migration(s) from this version are not recorded as applied.</Banner> : <Banner kind="success">Every migration shipped with this version is recorded as applied.</Banner>}
      <DataTable label="migrations" rows={rows} rowId={(r) => r.version} pageSize={30} searchable={false} cols={[{ key: 'version', label: 'Version' }, { key: 'name', label: 'File' }, { key: 'state', label: 'State' }]} />
      <GlassCard className="p-4 text-sm"><h2 className="mb-2 font-display text-lg font-semibold">How to change the database safely</h2>
        <ol className="grid list-decimal gap-1 pl-5"><li>Write a new numbered file in <code>supabase/migrations/</code>. Never edit one that has already been applied.</li><li>Run <code>bash supabase/tests/run.sh</code> (or the project's test script) against a scratch database and fix every failure.</li><li>Apply it to a staging project first, then check the app, then production. Take a backup before anything that changes or removes data.</li><li>Press <strong>Refresh read access</strong> in the Security tab so this workspace can see new tables.</li><li>Commit the file. The audit log records who ran queries here, not who applied migrations elsewhere.</li></ol>
        <p className="mt-2 text-[var(--muted)]">There is deliberately no button that runs SQL which changes data. Browser tools that can do that are a security risk and are not part of DAIRA.</p></GlassCard>
    </div>
  );
}
