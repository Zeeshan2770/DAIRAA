import { useMemo, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, Search, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import { downloadCsv, toCsv } from '@/lib/csv';
import { isoToZonedInput, zonedToIso } from '@/lib/eventCalendar';
import { validateExternalLink } from '@/lib/meetingUrl';
import { confirmDialog } from '@/ui/enterprise';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success' | 'info'; text: string } | null;
type Row = { id: string; reference: string; registration_type: 'guest' | 'member'; status: string; full_name: string; email: string; phone: string | null; city: string | null; details: Record<string, unknown>; registered_at: string };
type Stats = { active: number; capacity: number | null; spots_left: number | null; guests: number; members: number; by_status: Record<string, number>; nop_interested: number; named_questions: number; anonymous_questions: number; by_education_level: { label: string; count: number }[]; by_institution: { label: string; count: number }[]; by_city: { label: string; count: number }[] };
type Qs = { named: { name: string; reference: string; question: string }[]; anonymous: { id: string; question: string; status: string; on: string }[] };
const STATUSES = ['registered', 'confirmed', 'attended', 'no_show', 'cancelled', 'removed'];
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const str = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join('; ') : '');

/** Everything an organiser does for one event: numbers, people, questions and the public-page settings. */
export default function EventDesk({ eventId, onClose, onChanged }: { eventId: string; onClose: () => void; onChanged: () => void }) {
  const [tab, setTab] = useState<'overview' | 'people' | 'questions' | 'settings'>('overview');
  const ev = useAsync(async () => unwrap(await supabase.from('events').select('*').eq('id', eventId).single()) as Record<string, unknown>, [eventId]);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost !min-h-[40px]" onClick={onClose}><ArrowLeft className="h-4 w-4" aria-hidden /> All events</button>
        <h2 className="text-xl font-semibold">{(ev.data?.title as string) ?? 'Event'}</h2>
        {ev.data?.slug && ev.data?.is_public ? <a className="flex items-center gap-1 text-sm underline" href={`/events/${ev.data.slug as string}`} target="_blank" rel="noopener noreferrer">Public page <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : null}
      </div>
      <div role="tablist" aria-label="Event desk" className="glass-solid flex w-fit flex-wrap rounded-xl p-1">
        {([['overview', 'Overview'], ['people', 'Registrations'], ['questions', 'Questions'], ['settings', 'Settings']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium', tab === k ? 'bg-forest text-ivory' : 'hover:bg-black/5')}>{l}</button>)}
      </div>
      {ev.loading && !ev.data ? <Skeleton className="h-40" /> : ev.error ? <Banner kind="error">{ev.error}</Banner> : <>
        {tab === 'overview' && <Overview eventId={eventId} />}
        {tab === 'people' && <People eventId={eventId} title={ev.data!.title as string} />}
        {tab === 'questions' && <Questions eventId={eventId} />}
        {tab === 'settings' && <Settings ev={ev.data!} onSaved={async () => { await ev.reload(); onChanged(); }} />}
      </>}
    </div>
  );
}

function Bars({ title, rows }: { title: string; rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return <GlassCard className="p-4"><h3 className="text-sm font-semibold">{title}</h3>{rows.length === 0 ? <p className="mt-2 text-sm text-[var(--muted)]">No data yet.</p> : <ul className="mt-3 grid gap-2">{rows.map((r) => <li key={r.label} className="text-sm"><div className="flex justify-between gap-3"><span className="truncate">{r.label}</span><span className="tabular-nums">{r.count}</span></div><div className="mt-1 h-1.5 rounded-full bg-black/10" aria-hidden><div className="h-full rounded-full bg-forest" style={{ width: `${(r.count / max) * 100}%` }} /></div></li>)}</ul>}</GlassCard>;
}

function Overview({ eventId }: { eventId: string }) {
  const st = useAsync(async () => unwrap(await supabase.rpc('admin_event_stats', { p_event: eventId })) as Stats, [eventId]);
  if (st.loading && !st.data) return <Skeleton className="h-40" />;
  if (st.error || !st.data) return <Banner kind="error">{st.error || 'Could not load the numbers.'}</Banner>;
  const s = st.data; const pct = s.capacity ? Math.min(100, Math.round((s.active / s.capacity) * 100)) : null;
  const tiles: [string, string | number][] = [['Registered', s.active], ['Guests', s.guests], ['DAIRA members', s.members], ['Interested in LUMS NOP', s.nop_interested], ['Questions from people', s.named_questions], ['Anonymous questions', s.anonymous_questions]];
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{tiles.map(([k, v]) => <GlassCard key={k} className="p-4"><p className="text-2xl font-semibold tabular-nums">{v}</p><p className="text-xs text-[var(--muted)]">{k}</p></GlassCard>)}</div>
      <GlassCard className="p-4"><h3 className="text-sm font-semibold">Capacity</h3>
        {s.capacity == null ? <p className="mt-1 text-sm text-[var(--muted)]">No limit set. {s.active} registered.</p> : <><p className="mt-1 text-sm">{s.active} of {s.capacity} places taken · {s.spots_left} left</p><div className="mt-2 h-2 rounded-full bg-black/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? 0} aria-label="Capacity used"><div className={cx('h-full rounded-full', (pct ?? 0) >= 90 ? 'bg-[#DC5B64]' : 'bg-forest')} style={{ width: `${pct}%` }} /></div></>}
        <p className="mt-2 text-xs text-[var(--muted)]">{Object.entries(s.by_status).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`).join(' · ') || 'No registrations yet'}</p></GlassCard>
      <div className="grid gap-4 lg:grid-cols-3"><Bars title="By education level" rows={s.by_education_level} /><Bars title="By institution (top 20)" rows={s.by_institution} /><Bars title="By city (top 20)" rows={s.by_city} /></div>
    </div>
  );
}

function People({ eventId, title }: { eventId: string; title: string }) {
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState(''); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState<string | null>(null);
  const list = useAsync(async () => unwrap(await supabase.rpc('admin_event_registrations', { p_event: eventId, p_search: q || null, p_type: type || null, p_status: status || null, p_limit: 500, p_offset: 0, p_export: false })) as { total: number; rows: Row[] }, [eventId, q, type, status]);
  async function setSt(r: Row, to: string) {
    setBusy(r.id); setMsg(null);
    try { const { error } = await supabase.rpc('admin_set_registration_status', { p_id: r.id, p_status: to, p_note: null }); if (error) throw error; await list.reload(); } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(null); }
  }
  async function del(r: Row) {
    if (!(await confirmDialog(`Permanently delete the registration of ${r.full_name}? This cannot be undone.`, { title: 'Delete registration', confirmLabel: 'Delete', danger: true }))) return;
    const { error } = await supabase.rpc('admin_delete_event_registration', { p_id: r.id }); if (error) setMsg({ kind: 'error', text: error.message }); else await list.reload();
  }
  async function exportCsv() {
    setMsg(null);
    try {
      const out = unwrap(await supabase.rpc('admin_event_registrations', { p_event: eventId, p_search: q || null, p_type: type || null, p_status: status || null, p_limit: 10000, p_offset: 0, p_export: true })) as { rows: Row[] };
      const head = ['Reference', 'Type', 'Status', 'Name', 'Email', 'Phone', 'City', 'School or college', 'Education level', 'Academic year', 'Study group', 'Interested in', 'Considering LUMS NOP SCS', 'Universities or programmes', 'Questions for speakers', 'Registered at'];
      const rows = out.rows.map((r) => [r.reference, r.registration_type, r.status, r.full_name, r.email, r.phone ?? '', r.city ?? '', str(r.details.institution), str(r.details.education_level), str(r.details.academic_year), str(r.details.study_group), str(r.details.interests), str(r.details.considering_nop), str(r.details.university_interests), str(r.details.questions_for_speakers), r.registered_at]);
      downloadCsv(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'}-registrations-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(head, rows));
      setMsg({ kind: 'success', text: `Exported ${rows.length} registration${rows.length === 1 ? '' : 's'}. The export was recorded in the audit log. It contains personal data: store it safely.` });
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); }
  }
  return (
    <GlassCard className="p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1"><label htmlFor="ed-q" className="mb-1.5 block text-sm font-medium">Search</label><div className="relative"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--muted)]" aria-hidden /><input id="ed-q" className="field !pl-9" placeholder="Name, email, city, school, reference" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
        <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: 'guest', label: 'Guests' }, { value: 'member', label: 'DAIRA members' }]} placeholder="All" />
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={STATUSES.map((s) => ({ value: s, label: s.replace('_', ' ') }))} placeholder="All" />
        <Button variant="ghost" onClick={() => void exportCsv()}><Download className="h-4 w-4" aria-hidden /> Export CSV</Button>
      </div>
      {msg && <div className="mt-3"><Banner kind={msg.kind}>{msg.text}</Banner></div>}
      {list.error && <div className="mt-3"><Banner kind="error">{list.error}</Banner></div>}
      <p className="mt-3 text-xs text-[var(--muted)]" role="status">{list.data ? `${list.data.total} registration${list.data.total === 1 ? '' : 's'}${list.data.total > list.data.rows.length ? ` (showing the latest ${list.data.rows.length}; narrow the search)` : ''}` : 'Loading…'}</p>
      <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm">
        <caption className="sr-only">Registrations</caption>
        <thead><tr className="text-xs text-[var(--muted)]"><th className="p-2">Person</th><th className="p-2">Type</th><th className="p-2">Details</th><th className="p-2">Registered</th><th className="p-2">Status</th><th className="p-2"><span className="sr-only">Delete</span></th></tr></thead>
        <tbody>{(list.data?.rows ?? []).map((r) => (
          <tr key={r.id} className="border-t border-black/10 align-top">
            <td className="p-2"><p className="font-medium">{r.full_name}</p><p className="break-all text-xs text-[var(--muted)]">{r.email}{r.phone ? ` · ${r.phone}` : ''}</p><p className="text-xs text-[var(--muted)]">{r.reference}</p></td>
            <td className="p-2"><span className="rounded-full bg-black/5 px-2 py-0.5 text-xs">{r.registration_type === 'guest' ? 'Guest' : 'Member'}</span></td>
            <td className="p-2 text-xs">{[r.city, str(r.details.institution), str(r.details.education_level), r.details.considering_nop ? `NOP: ${str(r.details.considering_nop)}` : ''].filter(Boolean).join(' · ') || '—'}</td>
            <td className="p-2 whitespace-nowrap text-xs">{fmtDateTime(r.registered_at)}</td>
            <td className="p-2"><select aria-label={`Status for ${r.full_name}`} className="field !min-h-[36px] !py-1 text-xs" value={r.status} disabled={busy === r.id} onChange={(e) => void setSt(r, e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select></td>
            <td className="p-2"><button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label={`Delete registration of ${r.full_name}`} onClick={() => void del(r)}><Trash2 className="h-4 w-4" aria-hidden /></button></td>
          </tr>))}</tbody></table>
        {list.data && list.data.rows.length === 0 && <p className="p-6 text-center text-sm text-[var(--muted)]">No registrations match.</p>}</div>
    </GlassCard>
  );
}

function Questions({ eventId }: { eventId: string }) {
  const qs = useAsync(async () => unwrap(await supabase.rpc('admin_event_questions', { p_event: eventId })) as Qs, [eventId]); const [msg, setMsg] = useState<Msg>(null);
  async function mark(id: string, status: string) { const { error } = await supabase.rpc('admin_set_question_status', { p_id: id, p_status: status }); if (error) setMsg({ kind: 'error', text: error.message }); else await qs.reload(); }
  if (qs.loading && !qs.data) return <Skeleton className="h-40" />;
  if (qs.error || !qs.data) return <Banner kind="error">{qs.error || 'Could not load questions.'}</Banner>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {msg && <div className="lg:col-span-2"><Banner kind={msg.kind}>{msg.text}</Banner></div>}
      <GlassCard className="p-4"><h3 className="text-sm font-semibold">Questions with a name ({qs.data.named.length})</h3>
        <ul className="mt-3 grid gap-3">{qs.data.named.map((q) => <li key={q.reference} className="rounded-xl bg-black/5 p-3 text-sm"><p className="whitespace-pre-line">{q.question}</p><p className="mt-1 text-xs text-[var(--muted)]">{q.name} · {q.reference}</p></li>)}{qs.data.named.length === 0 && <li className="text-sm text-[var(--muted)]">None yet.</li>}</ul></GlassCard>
      <GlassCard className="p-4"><h3 className="text-sm font-semibold">Anonymous questions ({qs.data.anonymous.length})</h3><p className="mt-1 text-xs text-[var(--muted)]">Not linked to any registration. Only the day is recorded, never who sent it.</p>
        <ul className="mt-3 grid gap-3">{qs.data.anonymous.map((q) => <li key={q.id} className={cx('rounded-xl bg-black/5 p-3 text-sm', q.status === 'hidden' && 'opacity-50')}><p className="whitespace-pre-line">{q.question}</p>
          <div className="mt-2 flex items-center gap-2"><label className="sr-only" htmlFor={`qs-${q.id}`}>Status</label><select id={`qs-${q.id}`} className="field !min-h-[34px] !py-1 text-xs" value={q.status} onChange={(e) => void mark(q.id, e.target.value)}>{['new', 'selected', 'answered', 'hidden'].map((s) => <option key={s} value={s}>{s}</option>)}</select><span className="text-xs text-[var(--muted)]">{q.on}</span></div></li>)}{qs.data.anonymous.length === 0 && <li className="text-sm text-[var(--muted)]">None yet.</li>}</ul></GlassCard>
    </div>
  );
}

/* ---------- settings ---------- */
type Access = { join_url: string; instructions: string; released: boolean; release_at: string };
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
function Settings({ ev, onSaved }: { ev: Record<string, unknown>; onSaved: () => Promise<void> }) {
  const d = (ev.public_details ?? {}) as Record<string, unknown>; const tz = (ev.timezone as string) || 'Asia/Karachi';
  const acc = useAsync(async () => { const { data } = await supabase.from('event_access').select('*').eq('event_id', ev.id as string).maybeSingle(); return data as Record<string, unknown> | null; }, [ev.id]);
  const [f, setF] = useState(() => ({
    title: ev.title as string, description: (ev.description as string) ?? '', location: (ev.location as string) ?? '', timezone: tz,
    tbd: !!ev.start_time_tbd, starts: ev.start_time_tbd ? isoToZonedInput(ev.starts_at as string, tz).slice(0, 10) : isoToZonedInput(ev.starts_at as string, tz), ends: isoToZonedInput(ev.ends_at as string | null, tz),
    capacity: ev.capacity ? String(ev.capacity) : '', published: !!ev.is_published, is_public: !!ev.is_public, slug: (ev.slug as string) ?? '', mode: ev.registration_mode as string, open: !!ev.registration_open,
    deadline: isoToZonedInput(ev.registration_deadline as string | null, tz), form_key: ev.form_key as string, event_type: ev.event_type as string,
    kicker: (d.kicker as string) ?? '', headline: (d.headline as string) ?? '', tagline: (d.tagline as string) ?? '', purpose: (d.purpose as string) ?? '', format_label: (d.format_label as string) ?? '', duration_label: (d.duration_label as string) ?? '', platform_label: (d.platform_label as string) ?? '', timing_label: (d.timing_label as string) ?? '', footer_note: (d.footer_note as string) ?? '',
    people: ((d.people as { role: string; name: string }[]) ?? []).map((p) => `${p.role}: ${p.name}`).join('\n'), topics: ((d.topics as string[]) ?? []).join('\n'),
  }));
  const [a, setA] = useState<Access | null>(null); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const access = useMemo<Access>(() => a ?? { join_url: (acc.data?.join_url as string) ?? '', instructions: (acc.data?.instructions as string) ?? '', released: !!acc.data?.released, release_at: isoToZonedInput(acc.data?.release_at as string | null, tz) }, [a, acc.data, tz]);

  async function save() {
    setMsg(null);
    if (f.title.trim().length < 3) return setMsg({ kind: 'error', text: 'Give the event a title.' });
    if (!f.starts) return setMsg({ kind: 'error', text: 'Choose a start.' });
    if (f.is_public && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) return setMsg({ kind: 'error', text: 'The page address needs 3 or more lowercase letters, numbers and single hyphens, e.g. beyond-the-classroom.' });
    if (f.mode === 'restricted' && !ev.programme_id) return setMsg({ kind: 'error', text: 'Restricted registration needs the event to belong to a programme.' });
    let joinUrl: string | null = null;
    if (access.join_url.trim()) { const v = validateExternalLink(access.join_url); if (!v.ok || !v.url.startsWith('https://')) return setMsg({ kind: 'error', text: 'The joining link must be a valid https link.' }); joinUrl = v.url; }
    setBusy(true);
    try {
      const startsIso = zonedToIso(f.tbd ? `${f.starts.slice(0, 10)}T00:00` : f.starts, f.timezone);
      const people = lines(f.people).map((l) => { const i = l.indexOf(':'); return i > 0 ? { role: l.slice(0, i).trim(), name: l.slice(i + 1).trim() } : { role: 'Speaker', name: l }; });
      const details = { ...d, kicker: f.kicker, headline: f.headline, tagline: f.tagline, purpose: f.purpose, format_label: f.format_label, duration_label: f.duration_label, platform_label: f.platform_label, timing_label: f.timing_label, footer_note: f.footer_note, people, topics: lines(f.topics) };
      const { error } = await supabase.from('events').update({
        title: f.title.trim(), description: f.description.trim() || null, location: f.location.trim() || null, timezone: f.timezone, start_time_tbd: f.tbd, starts_at: startsIso, ends_at: f.ends && !f.tbd ? zonedToIso(f.ends, f.timezone) : null,
        capacity: f.capacity ? Number(f.capacity) : null, is_published: f.published, is_public: f.is_public, slug: f.slug || null, registration_mode: f.mode, registration_open: f.open,
        registration_deadline: f.deadline ? zonedToIso(f.deadline, f.timezone) : null, form_key: f.form_key, event_type: f.event_type, public_details: details,
      }).eq('id', ev.id as string);
      if (error) throw new Error(/events_slug_key|duplicate key/i.test(error.message) ? 'That page address is already used by another event.' : /events_public_needs_slug/.test(error.message) ? 'A public event needs a page address.' : error.message);
      const { error: e2 } = await supabase.from('event_access').upsert({ event_id: ev.id as string, join_url: joinUrl, instructions: access.instructions.trim() || null, released: access.released, release_at: access.release_at ? zonedToIso(access.release_at, f.timezone) : null, updated_at: new Date().toISOString() });
      if (e2) throw e2;
      setMsg({ kind: 'success', text: 'Saved.' }); await onSaved(); await acc.reload();
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }
  const chk = (k: 'tbd' | 'published' | 'is_public' | 'open', label: string) => <label key={k}  className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />{label}</label>;
  const area = (id: string, label: string, k: keyof typeof f, rows = 2) => <div key={id}><label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label><textarea id={id} rows={rows} className="field" value={f[k] as string} onChange={(e) => set(k, e.target.value as never)} /></div>;
  return (
    <div className="grid gap-4">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-3 p-4 md:grid-cols-2"><h3 className="text-sm font-semibold md:col-span-2">Event</h3>
        <TextField label="Title" value={f.title} onChange={(e) => set('title', e.target.value)} /><TextField label="Location or format (optional)" value={f.location} onChange={(e) => set('location', e.target.value)} />
        <div className="md:col-span-2">{area('s-desc', "Short description", 'description')}</div>
        <TextField label="Time zone (IANA name)" value={f.timezone} onChange={(e) => set('timezone', e.target.value)} hint="Dates below are entered in this time zone. Pakistan: Asia/Karachi." />
        <SelectField label="Type" value={f.event_type} onChange={(e) => set('event_type', e.target.value)} options={['event', 'webinar', 'workshop', 'live_session', 'mentorship_session'].map((x) => ({ value: x, label: x.replace('_', ' ') }))} />
        {chk('tbd', "Only the date is known (show “Session timing to be announced”)")}
        <div />
        <TextField label={f.tbd ? 'Date' : 'Starts'} type={f.tbd ? 'date' : 'datetime-local'} value={f.tbd ? f.starts.slice(0, 10) : f.starts} onChange={(e) => set('starts', e.target.value)} />
        {!f.tbd && <TextField label="Ends (optional)" type="datetime-local" value={f.ends} onChange={(e) => set('ends', e.target.value)} />}
        {chk('published', "Published")}
      </GlassCard>
      <GlassCard className="grid gap-3 p-4 md:grid-cols-2"><h3 className="text-sm font-semibold md:col-span-2">Registration</h3>
        {chk('is_public', "Public event page (anyone can find it and, if allowed, register)")}<TextField label="Page address" value={f.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} hint={f.slug ? `/events/${f.slug}` : 'e.g. beyond-the-classroom'} />
        <SelectField label="Who can register" value={f.mode} onChange={(e) => set('mode', e.target.value)} options={[{ value: 'both', label: 'Both: guests and DAIRA members' }, { value: 'guest', label: 'Guests only (no account)' }, { value: 'member', label: 'DAIRA members only' }, { value: 'restricted', label: 'Restricted: programme members only' }]} />
        <SelectField label="Registration form" value={f.form_key} onChange={(e) => set('form_key', e.target.value)} options={[{ value: 'basic', label: 'Basic (name, email, city)' }, { value: 'student_guidance', label: 'Student guidance (4 steps, questions)' }]} />
        <TextField label="Capacity (optional)" type="number" min={1} value={f.capacity} onChange={(e) => set('capacity', e.target.value)} /><TextField label="Registration deadline (optional)" type="datetime-local" value={f.deadline} onChange={(e) => set('deadline', e.target.value)} />
        {chk('open', "Registration is open")}
      </GlassCard>
      <GlassCard className="grid gap-3 p-4 md:grid-cols-2"><h3 className="text-sm font-semibold md:col-span-2">Public page text</h3>
        <TextField label="Small heading above the title" value={f.kicker} onChange={(e) => set('kicker', e.target.value)} /><TextField label="Supporting headline" value={f.headline} onChange={(e) => set('headline', e.target.value)} />
        <div className="md:col-span-2">{area('s-tag', "One-sentence summary", 'tagline')}</div><div className="md:col-span-2">{area('s-purpose', "About the session", 'purpose', 4)}</div>
        <TextField label="Format label" value={f.format_label} onChange={(e) => set('format_label', e.target.value)} /><TextField label="Duration label" value={f.duration_label} onChange={(e) => set('duration_label', e.target.value)} />
        <TextField label="Meeting platform label" value={f.platform_label} onChange={(e) => set('platform_label', e.target.value)} /><TextField label="Timing label (when time is not set)" value={f.timing_label} onChange={(e) => set('timing_label', e.target.value)} />
        {area('s-people', "People (one per line, “Role: Name”)", 'people', 4)}{area('s-topics', "Topics (one per line)", 'topics', 4)}
        <div className="md:col-span-2"><TextField label="Footer note" value={f.footer_note} onChange={(e) => set('footer_note', e.target.value)} /></div>
      </GlassCard>
      <GlassCard className="grid gap-3 p-4 md:grid-cols-2"><h3 className="text-sm font-semibold md:col-span-2">Joining details (private)</h3>
        <p className="text-xs text-[var(--muted)] md:col-span-2">Registered people see these only after you release them, on their private confirmation page. They never appear on the public page.</p>
        <TextField label="Meeting link (https)" value={access.join_url} onChange={(e) => setA({ ...access, join_url: e.target.value })} />
        <TextField label="Release automatically at (optional)" type="datetime-local" value={access.release_at} onChange={(e) => setA({ ...access, release_at: e.target.value })} />
        <div className="md:col-span-2"><label htmlFor="s-ins" className="mb-1.5 block text-sm font-medium">Instructions</label><textarea id="s-ins" rows={3} className="field" maxLength={2000} value={access.instructions} onChange={(e) => setA({ ...access, instructions: e.target.value })} /></div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm md:col-span-2"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={access.released} onChange={(e) => setA({ ...access, released: e.target.checked })} />Release joining details to registered people now</label>
      </GlassCard>
      <div><Button loading={busy} onClick={() => void save()}>Save changes</Button></div>
    </div>
  );
}
