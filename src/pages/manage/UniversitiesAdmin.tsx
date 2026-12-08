import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';

type Report = { id: string; university_id: string; record_kind: string; message: string; status: string; resolution_note: string | null; created_at: string };
type Uni = { id: string; name: string; is_published: boolean; verification: string; data_as_of: string | null };
type W = { key: string; label: string; weight: number; is_advanced: boolean };
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

export default function UniversitiesAdmin({ admin }: { admin: boolean }) {
  const d = useAsync(async () => {
    const [r, u, w] = await Promise.all([supabase.from('university_reports').select('*').order('created_at', { ascending: false }).limit(100), supabase.from('universities').select('id,name,is_published,verification,data_as_of').order('name'), supabase.from('university_match_weights').select('*').order('weight', { ascending: false })]);
    return { reports: unwrap(r) as Report[], unis: unwrap(u) as Uni[], weights: unwrap(w) as W[] };
  }, []);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null); const [notes, setNotes] = useState<Record<string, string>>({}); const [wv, setWv] = useState<Record<string, string>>({});
  const name = (id: string) => d.data?.unis.find((u) => u.id === id)?.name ?? 'University';
  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setMsg(null); try { const { error } = await fn(); if (error) throw error; setMsg({ kind: 'success', text: ok }); await d.reload(); } catch (e) { setMsg({ kind: 'error', text: err(e) }); }
  }
  const open = (d.data?.reports ?? []).filter((r) => r.status === 'open');
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading ? <Skeleton className="h-40" /> : <>
        <section><h2 className="t-card mb-2">Data reports ({open.length} open)</h2>
          {d.data!.reports.length === 0 ? <EmptyState icon={<span aria-hidden>✓</span>} title="No reports yet" body="Students can report wrong or outdated university information from any university page." />
            : <ul className="grid gap-3">{d.data!.reports.map((r) => (
              <li key={r.id}><GlassCard className="grid gap-2 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong>{name(r.university_id)}</strong><span className="text-[var(--muted)]">{r.record_kind} · {fmtDate(r.created_at)} · {r.status}</span></div>
                <p>{r.message}</p>
                {r.resolution_note && <p className="text-[var(--muted)]">Note: {r.resolution_note}</p>}
                {r.status === 'open' && <div className="flex flex-wrap items-end gap-2"><TextField label="Resolution note" className="min-w-[200px] flex-1" value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                  <Button onClick={() => run(() => supabase.rpc('resolve_university_report', { p_id: r.id, p_status: 'resolved', p_note: notes[r.id] || null }), 'Marked resolved.')}>Resolve</Button>
                  <Button variant="ghost" onClick={() => run(() => supabase.rpc('resolve_university_report', { p_id: r.id, p_status: 'dismissed', p_note: notes[r.id] || null }), 'Dismissed.')}>Dismiss</Button></div>}
              </GlassCard></li>))}</ul>}</section>
        {admin && <section><h2 className="t-card mb-2">Matcher weights</h2><p className="mb-2 text-sm text-[var(--muted)]">Shown to students under &ldquo;How scoring works&rdquo;. 0 to 100 points each.</p>
          <ul className="grid gap-2 sm:grid-cols-2">{d.data!.weights.map((w) => (
            <li key={w.key} className="glass-solid flex items-end gap-2 rounded-xl p-3"><TextField label={w.label + (w.is_advanced ? ' (Plus+)' : '')} type="number" min={0} max={100} className="flex-1" value={wv[w.key] ?? String(w.weight)} onChange={(e) => setWv({ ...wv, [w.key]: e.target.value })} />
              <Button variant="ghost" onClick={() => run(() => supabase.from('university_match_weights').update({ weight: Number(wv[w.key] ?? w.weight) }).eq('key', w.key), 'Weight saved.')}>Save</Button></li>))}</ul></section>}
        {admin && <section><h2 className="t-card mb-2">Universities ({d.data!.unis.length})</h2><p className="mb-2 text-sm text-[var(--muted)]">Unpublish a record to hide it from students while you correct it. Bulk data is loaded from the seed file; see SETUP.md.</p>
          <DataTable label="universities" rows={d.data!.unis} rowId={(u) => u.id} pageSize={12}
            cols={[{ key: 'name', label: 'Name' }, { key: 'verification', label: 'Verification' }, { key: 'data_as_of', label: 'Data as of', hideByDefault: false }, { key: 'is_published', label: 'Status', value: (u) => (u.is_published ? 'Published' : 'Hidden'), render: (u) => (u.is_published ? 'Published' : 'Hidden') },
              { key: 'act', label: 'Action', value: () => '', render: (u) => <Button variant="ghost" onClick={() => run(() => supabase.from('universities').update({ is_published: !u.is_published }).eq('id', u.id), u.is_published ? 'Hidden from students.' : 'Published.')}>{u.is_published ? 'Unpublish' : 'Publish'}</Button> }]}
            bulk={(picked, clear) => <><Button variant="ghost" onClick={() => run(() => supabase.from('universities').update({ is_published: false }).in('id', picked.map((p) => p.id)), 'Hidden from students.').then(clear)}>Unpublish selected</Button><Button variant="ghost" onClick={() => run(() => supabase.from('universities').update({ is_published: true }).in('id', picked.map((p) => p.id)), 'Published.').then(clear)}>Publish selected</Button></>} />
          </section>}
      </>}
    </div>
  );
}
