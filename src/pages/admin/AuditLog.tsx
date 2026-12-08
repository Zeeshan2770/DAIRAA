import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toCsv, downloadCsv } from '@/lib/csv';
import { useAsync } from '@/lib/hooks';
import { Banner, Button, SelectField, TextField } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';

type Row = { id: number; at: string; action: string; target: string | null; detail: Record<string, unknown>; actor_profile: { full_name: string | null } | null };
const PAGE = 25;
const GROUPS = [['', 'All actions'], ['user.', 'Account changes'], ['brand.', 'Brand'], ['media.', 'Media'], ['export.', 'Exports']] as const;
const summary = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${k}: ${typeof v === 'object' && v ? ('from' in v ? `${(v as { from: unknown }).from} → ${(v as unknown as { to: unknown }).to}` : JSON.stringify(v)) : String(v)}`).join('; ');

export default function AuditLog() {
  const [group, setGroup] = useState(''); const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [page, setPage] = useState(0); const [note, setNote] = useState('');
  useEffect(() => { const t = setTimeout(() => { setDq(q.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  const apply = (b: any) => { let x = b; if (group) x = x.like('action', `${group}%`); if (dq) x = x.ilike('target', `%${dq.replace(/[%_,()]/g, '')}%`); return x; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = useAsync(async () => {
    const { data, count, error } = await apply(supabase.from('admin_audit').select('id,at,action,target,detail,actor_profile:profiles!admin_audit_actor_fkey(full_name)', { count: 'exact' })).order('at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error; return { rows: (data ?? []) as unknown as Row[], total: count ?? 0 };
  }, [group, dq, page]);
  async function exportCsv() {
    const { data, error } = await apply(supabase.from('admin_audit').select('at,action,target,detail,actor_profile:profiles!admin_audit_actor_fkey(full_name)')).order('at', { ascending: false }).limit(2000);
    if (error) return setNote(error.message);
    await supabase.rpc('admin_log_export', { p_what: 'audit', p_rows: data.length });
    downloadCsv(`daira-audit-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['When', 'Who', 'Action', 'Target', 'Detail'], (data as unknown as Row[]).map((r) => [r.at, r.actor_profile?.full_name ?? '', r.action, r.target ?? '', summary(r.detail)])));
    setNote(`Exported ${data.length} entries (most recent first, up to 2,000).`);
  }
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="t-admin-title text-[var(--heading)]">Audit log</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">A permanent record of sensitive administrator actions. Entries cannot be edited or deleted. The credential vault keeps its own log inside the vault.</p></div><Button variant="ghost" onClick={exportCsv}><Download className="h-4 w-4" aria-hidden /> Export CSV</Button></div>
      {note && <Banner kind="info">{note}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Filter by target (account id or file path)" value={q} onChange={(e) => setQ(e.target.value)} />
      <SelectField label="Show" value={group} onChange={(e) => { setGroup(e.target.value); setPage(0); }} options={GROUPS.map(([value, label]) => ({ value, label }))} /></div>
      {res.error && <Banner kind="error">{res.error}</Banner>}
      <DataTable label="audit entries" rows={res.data?.rows ?? []} rowId={(r) => String(r.id)} pageSize={PAGE} searchable={false} server={{ total: res.data?.total ?? 0, page, onPage: setPage, query: '', onQuery: () => {}, loading: res.loading }} cols={[
        { key: 'at', label: 'When', value: (r) => r.at, render: (r) => new Date(r.at).toLocaleString() },
        { key: 'who', label: 'Who', value: (r) => r.actor_profile?.full_name || 'System or SQL editor' },
        { key: 'action', label: 'Action' }, { key: 'target', label: 'Target', value: (r) => r.target ?? '—' },
        { key: 'detail', label: 'Detail', value: (r) => summary(r.detail) || '—' },
      ]} />
    </div>
  );
}
