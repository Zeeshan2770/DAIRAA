import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { Settings2, Trash2 } from 'lucide-react';
import EventDesk from './EventDesk';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;
const useProgrammes = () => useAsync(async () => unwrap(await supabase.from('programmes').select('id,name').eq('is_active', true).order('name')) as { id: string; name: string }[], []);

/** Programme picker. Only admins may publish content that is open to all members. */
function ProgrammeSelect({ value, onChange, admin, progs }: { value: string; onChange: (v: string) => void; admin: boolean; progs: { id: string; name: string }[] }) {
  return <SelectField label="Audience" value={value} onChange={(e) => onChange(e.target.value)} placeholder={admin ? 'All members (open)' : 'Select programme'} options={progs.map((p) => ({ value: p.id, label: p.name }))} />;
}

type Res = { id: string; title: string; kind: string; is_published: boolean; programmes: { name: string } | null };
export function LearningAdmin() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const progs = useProgrammes();
  const [f, setF] = useState({ title: '', kind: 'article', url: '', description: '', programme_id: '' });
  const [msg, setMsg] = useState<Msg>(null);
  const list = useAsync(async () => unwrap(await supabase.from('learning_resources').select('id,title,kind,is_published,programmes(name)').order('created_at', { ascending: false }).limit(100)) as unknown as Res[], []);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function create(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 3) return setMsg({ kind: 'error', text: 'Give the resource a title.' });
    const v = validateExternalLink(f.url);
    if (!v.ok) return setMsg({ kind: 'error', text: v.reason });
    if (!v.url.startsWith('https://')) return setMsg({ kind: 'error', text: 'Resource links must use https.' });
    if (!admin && !f.programme_id) return setMsg({ kind: 'error', text: 'Choose a programme.' });
    const { error } = await supabase.from('learning_resources').insert({ title: f.title.trim(), kind: f.kind, url: v.url, description: f.description.trim() || null, programme_id: f.programme_id || null, created_by: profile!.id });
    if (error) return setMsg({ kind: 'error', text: /row-level security/i.test(error.message) ? 'You can only add resources to programmes you manage.' : error.message });
    setF({ title: '', kind: 'article', url: '', description: '', programme_id: '' }); setMsg({ kind: 'success', text: 'Resource added.' }); await list.reload();
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <GlassCard strong className="p-5"><form onSubmit={create} className="grid gap-3"><h2 className="t-label text-[var(--muted)] ">New learning resource</h2>
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => set('title', e.target.value)} />
        <SelectField label="Type" value={f.kind} onChange={(e) => set('kind', e.target.value)} options={['article', 'video', 'document', 'course', 'tool'].map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))} />
        <TextField label="Link (https)" type="url" value={f.url} onChange={(e) => set('url', e.target.value)} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="lrd">Description</label><textarea id="lrd" rows={3} className="field" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <ProgrammeSelect value={f.programme_id} onChange={(v) => set('programme_id', v)} admin={admin} progs={progs.data ?? []} />
        <Button type="submit">Add resource</Button></form></GlassCard>
      <GlassCard className="p-2">
        {list.loading && !list.data ? <Skeleton className="m-2 h-16" /> : list.data?.length === 0 ? <p className="p-6 text-sm text-[var(--muted)]">No resources yet.</p> : list.data?.map((r) => (
          <div key={r.id} className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-black/5">
            <div className="min-w-0"><p className="truncate text-sm font-medium">{r.title}</p><p className="text-xs capitalize text-[var(--muted)]">{r.kind} · {r.programmes?.name ?? 'Open to all'}{!r.is_published && ' · hidden'}</p></div>
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" className="!min-h-[36px] !px-3" onClick={async () => { await supabase.from('learning_resources').update({ is_published: !r.is_published }).eq('id', r.id); await list.reload(); }}>{r.is_published ? 'Hide' : 'Show'}</Button>
              <button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label={`Delete ${r.title}`} onClick={async () => { if (await confirmDialog('Delete this resource? Students’ completion marks for it are removed too.')) { await supabase.from('learning_resources').delete().eq('id', r.id); await list.reload(); } }}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>))}
      </GlassCard>
    </div>
  );
}

type Ev = { id: string; title: string; starts_at: string; capacity: number | null; is_published: boolean; is_public: boolean; slug: string | null; start_time_tbd: boolean; programmes: { name: string } | null; counts: { guest: number; member: number } };
export function EventsAdmin() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const progs = useProgrammes();
  const [f, setF] = useState({ title: '', description: '', location: '', event_url: '', starts_at: '', ends_at: '', capacity: '', programme_id: '', publish: true, is_public: false, mode: 'both' });
  const [msg, setMsg] = useState<Msg>(null);
  const [open, setOpen] = useState<string | null>(null);
  const list = useAsync(async () => {
    const evs = unwrap(await supabase.from('events').select('id,title,starts_at,capacity,is_published,is_public,slug,start_time_tbd,programmes(name)').order('starts_at', { ascending: false }).limit(100)) as unknown as Omit<Ev, 'counts'>[];
    const regs = evs.length ? unwrap(await supabase.from('event_registrations').select('event_id,registration_type,status').in('event_id', evs.map((e) => e.id)).in('status', ['registered', 'confirmed', 'attended']).limit(20000)) as { event_id: string; registration_type: 'guest' | 'member' }[] : [];
    const tally = new Map<string, { guest: number; member: number }>();
    for (const r of regs) { const t = tally.get(r.event_id) ?? { guest: 0, member: 0 }; t[r.registration_type]++; tally.set(r.event_id, t); }
    return evs.map((e) => ({ ...e, counts: tally.get(e.id) ?? { guest: 0, member: 0 } })) as Ev[];
  }, []);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  async function create(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 3) return setMsg({ kind: 'error', text: 'Give the event a title.' });
    if (!f.starts_at) return setMsg({ kind: 'error', text: 'Choose a start time.' });
    if (f.ends_at && new Date(f.ends_at) <= new Date(f.starts_at)) return setMsg({ kind: 'error', text: 'The end time must be after the start.' });
    if (!admin && !f.programme_id) return setMsg({ kind: 'error', text: 'Choose a programme.' });
    let url: string | null = null;
    if (f.event_url.trim()) { const v = validateExternalLink(f.event_url); if (!v.ok || !v.url.startsWith('https://')) return setMsg({ kind: 'error', text: 'The event link must be a valid https link.' }); url = v.url; }
    if (f.mode === 'restricted' && !f.programme_id) return setMsg({ kind: 'error', text: 'Restricted registration needs a programme.' });
    const base = f.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    let error: { message: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {   // a public event needs a page address; add a short suffix if the first is taken
      const slug = f.is_public ? (base.length >= 3 ? base : 'event') + (attempt ? `-${Math.random().toString(36).slice(2, 6)}` : '') : null;
      ({ error } = await supabase.from('events').insert({ title: f.title.trim(), description: f.description.trim() || null, location: f.location.trim() || null, event_url: url, starts_at: new Date(f.starts_at).toISOString(), ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null, capacity: f.capacity ? Number(f.capacity) : null, programme_id: f.programme_id || null, is_published: f.publish, created_by: profile!.id, is_public: f.is_public, slug, registration_mode: f.mode }));
      if (!error || !/events_slug_key|duplicate key/i.test(error.message)) break;
    }
    if (error) return setMsg({ kind: 'error', text: /row-level security/i.test(error.message) ? 'You can only add events to programmes you manage.' : error.message });
    setF({ title: '', description: '', location: '', event_url: '', starts_at: '', ends_at: '', capacity: '', programme_id: '', publish: true, is_public: false, mode: 'both' });
    setMsg({ kind: 'success', text: f.publish ? 'Event published. Programme members were notified.' : 'Saved as a draft.' }); await list.reload();
  }
  if (open) return <EventDesk eventId={open} onClose={() => setOpen(null)} onChanged={() => void list.reload()} />;
  return (
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      <GlassCard strong className="p-5"><form onSubmit={create} className="grid gap-3"><h2 className="t-label text-[var(--muted)] ">New event</h2>
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => set('title', e.target.value)} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="evd">Description</label><textarea id="evd" rows={3} className="field" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="grid gap-3 sm:grid-cols-2"><TextField label="Starts" type="datetime-local" value={f.starts_at} onChange={(e) => set('starts_at', e.target.value)} /><TextField label="Ends (optional)" type="datetime-local" value={f.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></div>
        <TextField label="Location (optional)" value={f.location} onChange={(e) => set('location', e.target.value)} />
        <TextField label="Event link (optional, https)" type="url" value={f.event_url} onChange={(e) => set('event_url', e.target.value)} />
        <TextField label="Capacity (optional)" type="number" min={1} value={f.capacity} onChange={(e) => set('capacity', e.target.value)} />
        <ProgrammeSelect value={f.programme_id} onChange={(v) => set('programme_id', v)} admin={admin} progs={progs.data ?? []} />
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={f.publish} onChange={(e) => set('publish', e.target.checked)} />Publish now and notify programme members</label>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={f.is_public} onChange={(e) => set('is_public', e.target.checked)} />Public event page: anyone can find it and register</label>
        <SelectField label="Who can register" value={f.mode} onChange={(e) => set('mode', e.target.value)} options={[{ value: 'both', label: 'Guests and DAIRA members' }, { value: 'guest', label: 'Guests only (no account needed)' }, { value: 'member', label: 'DAIRA members only' }, { value: 'restricted', label: 'Programme members only' }]} />
        <p className="text-xs text-[var(--muted)]">Open the event desk afterwards for the registration form, capacity, deadline, page text and joining details.</p>
        <Button type="submit">Create event</Button></form></GlassCard>
      <GlassCard className="p-2">
        {list.loading && !list.data ? <Skeleton className="m-2 h-16" /> : list.data?.length === 0 ? <p className="p-6 text-sm text-[var(--muted)]">No events yet.</p> : list.data?.map((ev) => (
          <div key={ev.id} className="rounded-xl px-3 py-2 hover:bg-black/5">
            <div className="flex min-h-[48px] items-center justify-between gap-3">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{ev.title}</p><p className="text-xs text-[var(--muted)]">{ev.start_time_tbd ? `${new Date(ev.starts_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' })} · time TBA` : fmtDateTime(ev.starts_at)} · {ev.programmes?.name ?? 'Open to all'}{ev.is_public ? ' · public' : ''}{!ev.is_published && ' · draft'}</p></div>
              <div className="flex shrink-0 items-center gap-1">
                <button className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium hover:bg-black/5" aria-label={`Open event desk for ${ev.title}`} onClick={() => setOpen(ev.id)}><Settings2 className="h-4 w-4" aria-hidden />{ev.counts.guest + ev.counts.member}{ev.capacity ? `/${ev.capacity}` : ''}{ev.counts.guest > 0 ? ` (${ev.counts.guest} guest${ev.counts.guest === 1 ? '' : 's'})` : ''}</button>
                <Button variant="ghost" className="!min-h-[36px] !px-3" onClick={async () => { await supabase.from('events').update({ is_published: !ev.is_published }).eq('id', ev.id); await list.reload(); }}>{ev.is_published ? 'Unpublish' : 'Publish'}</Button>
                <button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label={`Delete ${ev.title}`} onClick={async () => { if (await confirmDialog('Delete this event and its registrations?')) { await supabase.from('events').delete().eq('id', ev.id); await list.reload(); } }}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </div>))}
      </GlassCard>
    </div>
  );
}
