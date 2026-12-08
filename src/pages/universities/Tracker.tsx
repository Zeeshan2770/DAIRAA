import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';
import { APP_STATUS, errText } from './shared';

type App = { id: string; university_id: string; program_label: string | null; status: string; deadline: string | null; notes: string | null; checklist: { text: string; done: boolean }[]; updated_at: string };
type Form = { id: string | null; university: string; label: string; status: string; deadline: string; notes: string; checklist: { text: string; done: boolean }[] };
const blank: Form = { id: null, university: '', label: '', status: 'planning', deadline: '', notes: '', checklist: [] };

export default function Tracker() {
  const d = useAsync(async () => {
    const [a, u] = await Promise.all([supabase.from('user_applications').select('*').order('updated_at', { ascending: false }), supabase.from('universities').select('id,name').order('name')]);
    return { apps: unwrap(a) as App[], unis: unwrap(u) as { id: string; name: string }[] };
  }, []);
  const [f, setF] = useState<Form | null>(null); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null); const [busy, setBusy] = useState(false); const [item, setItem] = useState('');
  const name = (id: string) => d.data?.unis.find((u) => u.id === id)?.name ?? 'University';
  async function save() {
    if (!f) return; setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.rpc('save_application', { p_id: f.id, p_university: f.university, p_label: f.label || null, p_status: f.status, p_deadline: f.deadline || null, p_notes: f.notes || null, p_checklist: f.checklist });
      if (error) throw error; setF(null); setMsg({ kind: 'success', text: 'Saved.' }); await d.reload();
    } catch (e) { setMsg({ kind: 'error', text: errText(e) }); } finally { setBusy(false); }
  }
  async function del(id: string) {
    if (!await confirmDialog('Remove this application from your tracker?')) return;
    try { const { error } = await supabase.rpc('delete_application', { p_id: id }); if (error) throw error; await d.reload(); } catch (e) { setMsg({ kind: 'error', text: errText(e) }); }
  }
  const addItem = () => { const t = item.trim(); if (!t || !f) return; setF({ ...f, checklist: [...f.checklist, { text: t.slice(0, 200), done: false }] }); setItem(''); };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]">Keep track of where you are with each application. This is your own record. It does not submit anything to a university.</p>
        <Button onClick={() => { setMsg(null); setF({ ...blank, university: d.data?.unis[0]?.id ?? '' }); }}><Plus className="h-4 w-4" aria-hidden /> Add</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
      {f && <GlassCard className="grid gap-3 p-4" role="form" aria-label="Application">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="University" value={f.university} onChange={(e) => setF({ ...f, university: e.target.value })} options={(d.data?.unis ?? []).map((u) => ({ value: u.id, label: u.name }))} />
          <TextField label="Programme" value={f.label} maxLength={200} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. BS Computer Science" />
          <SelectField label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={Object.entries(APP_STATUS).map(([v, l]) => ({ value: v, label: l }))} />
          <TextField label="Your deadline (Plus and Premium)" type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} hint="Enter the date from the official notice." />
        </div>
        <TextField label="Notes" value={f.notes} maxLength={2000} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <div><p className="mb-1 text-sm font-medium">Checklist (Plus and Premium)</p>
          <ul className="grid gap-1">{f.checklist.map((c, i) => <li key={i} className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label={c.text} checked={c.done} onChange={() => setF({ ...f, checklist: f.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} className="h-4 w-4" /><span className="flex-1">{c.text}</span><button aria-label={`Remove ${c.text}`} onClick={() => setF({ ...f, checklist: f.checklist.filter((_, j) => j !== i) })} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-[var(--card)]"><Trash2 className="h-4 w-4" aria-hidden /></button></li>)}</ul>
          <div className="mt-2 flex gap-2"><input aria-label="New checklist item" className="field" value={item} maxLength={200} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }} placeholder="e.g. Attested transcript" /><Button variant="ghost" onClick={addItem}>Add item</Button></div></div>
        <div className="flex gap-2"><Button loading={busy} onClick={save} disabled={!f.university}>Save</Button><Button variant="ghost" onClick={() => setF(null)}>Cancel</Button></div>
      </GlassCard>}
      {d.loading ? <Skeleton className="h-32" /> : !d.data?.apps.length ? <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No applications tracked yet" body="Add the universities you plan to apply to and update their status as you go." />
        : <ul className="grid gap-3 md:grid-cols-2">{d.data.apps.map((a) => (
          <li key={a.id}><GlassCard className="grid gap-1.5 p-4 text-sm">
            <div className="flex items-start justify-between gap-2"><h2 className="text-base font-semibold">{name(a.university_id)}</h2><span className="rounded-full border border-[var(--glass-border)] px-2.5 py-0.5 text-xs">{APP_STATUS[a.status]}</span></div>
            {a.program_label && <p>{a.program_label}</p>}{a.deadline && <p className="text-[var(--muted)]">Your deadline: {fmtDate(a.deadline)}</p>}
            {a.checklist.length > 0 && <p className="text-[var(--muted)]">Checklist: {a.checklist.filter((c) => c.done).length} of {a.checklist.length} done</p>}{a.notes && <p className="text-[var(--muted)]">{a.notes}</p>}
            <div className="mt-1 flex gap-2"><Button variant="ghost" onClick={() => { setMsg(null); setF({ id: a.id, university: a.university_id, label: a.program_label ?? '', status: a.status, deadline: a.deadline ?? '', notes: a.notes ?? '', checklist: a.checklist }); }}>Edit</Button><Button variant="ghost" onClick={() => del(a.id)}><Trash2 className="h-4 w-4" aria-hidden /> Remove</Button></div>
          </GlassCard></li>))}</ul>}
    </div>
  );
}
