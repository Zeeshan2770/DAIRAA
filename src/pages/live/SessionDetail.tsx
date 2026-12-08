import { promptDialog } from '@/ui/enterprise';
import { Rich } from '@/ui/RichText';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExternalLink, FileText, Link2, Pencil, Users, Video, Webcam, Youtube } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, logActivity, unwrap, useAsync, useRealtimeReload } from '@/lib/hooks';
import { joinVerb, validateExternalLink, validatePlatformUrl, type PlatformKind } from '@/lib/meetingUrl';
import { Banner, Button, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import { StatusPill, providerLabel, type Session } from './common';
import { CalendarLinks, JoinHelp } from './JoinHelp';
import { parseAttendanceReport } from '@/lib/attendanceCsv';

type Option = { id: string | null; platform_kind: PlatformKind; platform_name: string; label: string | null; is_primary: boolean; has_instructions: boolean };
const ICON: Record<PlatformKind, typeof Video> = { zoom: Video, google_meet: Webcam, teams: Users, youtube: Youtube, other: Link2 };
type Material = { id: string; title: string; url: string };
type Ann = { id: string; body: string; created_at: string };
type Attendee = { user_id: string; source: string; verified: boolean; profiles: { full_name: string } | null };

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return <span>Start time reached. Waiting for the host to open the session.</span>;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return <span className="tabular-nums">Starts in {d > 0 && `${d}d `}{h}h {m}m {s % 60}s</span>;
}

export default function SessionDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [opened, setOpened] = useState(false); const [instr, setInstr] = useState<{ name: string; text: string } | null>(null); const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const q = useAsync(async () => {
    const s = unwrap(await supabase.from('live_sessions').select('*, programmes(name)').eq('id', id!).maybeSingle()) as Session | null;
    if (!s) return null;
    const [mats, anns, me, att, cnt, canManage, opts] = await Promise.all([
      supabase.from('live_session_materials').select('id,title,url').eq('session_id', id!),
      supabase.from('live_session_announcements').select('id,body,created_at').eq('session_id', id!).order('created_at', { ascending: false }),
      supabase.from('live_session_participants').select('user_id').eq('session_id', id!).eq('user_id', profile!.id).maybeSingle(),
      supabase.from('live_session_attendance').select('user_id,source,verified,profiles(full_name)').eq('session_id', id!),
      supabase.from('live_session_participants').select('user_id', { count: 'exact', head: true }).eq('session_id', id!),
      supabase.rpc('can_manage_session', { s: id! }),
      supabase.rpc('get_session_join_options', { s: id! }),
    ]);
    return { manager: canManage.data === true, s, mats: (mats.data ?? []) as Material[], anns: (anns.data ?? []) as Ann[], registered: !!me.data, attendance: (att.data ?? []) as unknown as Attendee[], count: cnt.count ?? 0, options: (Array.isArray(opts.data) ? opts.data : []) as Option[] };
  }, [id]);
  useRealtimeReload(`session:${id}`, 'live_sessions', `id=eq.${id}`, q.reload);

  if (q.loading && !q.data) return <div className="grid gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-48" /></div>;
  if (q.error) return <Banner kind="error">{q.error}</Banner>;
  if (!q.data) return <Banner kind="info">This session does not exist, or you do not have access to it.</Banner>;
  const { s, mats, anns, registered, attendance, count, manager, options } = q.data; // manager comes from the server-side can_manage_session()
  const open = s.status === 'live' || (s.status === 'scheduled' && new Date(s.scheduled_at).getTime() - now <= 15 * 60000);

  async function act(fn: () => Promise<{ error: { message: string } | null }>, ok: string) {
    setBusy(true); setMsg(null);
    const { error } = await fn();
    setBusy(false);
    if (error) setMsg({ kind: 'error', text: error.message }); else { setMsg({ kind: 'success', text: ok }); await q.reload(); }
  }

  // Each address is fetched at click time through a server function that re-checks identity, access and status.
  async function join(o: Option) {
    setMsg(null); setInstr(null);
    // Open the tab now, while the click is still fresh, so pop-up blockers allow it. It is pointed at the meeting once the server has approved.
    const tab = window.open('', '_blank');
    if (!tab) return setMsg({ kind: 'error', text: 'Your browser blocked the new tab. Allow pop-ups for this site and press the button again.' });
    tab.opener = null;
    setBusy(true);
    const { data, error } = await supabase.rpc('get_session_join_link', { s: s.id, p_link: o.id });
    setBusy(false);
    if (error) { tab.close(); return setMsg({ kind: 'error', text: error.message }); }
    const r = data as { url: string; platform_kind: PlatformKind; platform_name: string; access_instructions: string | null };
    const check = validatePlatformUrl(r.platform_kind, String(r.url));
    if (!check.ok) { tab.close(); return setMsg({ kind: 'error', text: `The ${r.platform_name} link for this session looks invalid. Please try another option or contact the host.` }); }
    void logActivity('joined_live_session', 'live_session', s.id);
    if (r.access_instructions) setInstr({ name: r.platform_name, text: r.access_instructions });
    tab.location.href = check.url; setOpened(true);
  }

  const setStatus = (st: string, text: string, reason?: string) => act(async () => supabase.rpc('set_session_status', { s: s.id, new_status: st, reason: reason ?? null }), text);

  return (
    <div className="grid gap-5">
      <Link to="/app/live" className="text-sm font-medium text-forest hover:underline">← All live classes</Link>
      <GlassCard strong className="grid gap-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><StatusPill s={s} /><h1 className="mt-2 text-3xl">{s.title}</h1>
            <p className="text-sm text-[var(--muted)]">{[s.instructor_name && `Hosted by ${s.instructor_name}`, s.programmes?.name, s.cohort].filter(Boolean).join(' · ')}</p></div>
          {manager && <Link to={`/app/live/${s.id}/edit`} className="btn-ghost"><Pencil className="h-4 w-4" />Edit</Link>}
        </div>
        <p className="text-sm">{fmtDateTime(s.scheduled_at)} · {s.duration_minutes} minutes · {options.length ? options.map((o) => o.platform_name).join(', ') : providerLabel(s.provider)}{s.capacity ? ` · ${count}/${s.capacity} registered` : ` · ${count} registered`}</p>
        {s.description && <Rich text={s.description} className="text-[15px]" />}
        {s.status === 'scheduled' && <p className="rounded-xl bg-sage/60 px-4 py-3 text-sm font-medium text-forest"><Countdown to={s.scheduled_at} /></p>}
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

        {s.status !== 'cancelled' && s.status !== 'completed' && s.status !== 'draft' && (
          <div className="grid gap-3">
            {s.requires_registration && !registered && !manager && (
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={() => act(async () => supabase.rpc('register_for_session', { s: s.id }), 'You are registered. We will remind you before it starts.').then(() => logActivity('registered_live_session', 'live_session', s.id))} loading={busy}>Register for this session</Button>
                {options.length > 0 && <p className="text-xs text-[var(--muted)]">You will be able to join via {options.map((o) => o.platform_name).join(', ')}.</p>}
              </div>)}
            {(!s.requires_registration || registered || manager) && (
              <section aria-labelledby="join-h" className="grid gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-2)] p-4">
                <h2 id="join-h" className="text-lg font-semibold text-[var(--heading)]">Join live class</h2>
                {options.length === 0 ? <p className="text-sm text-[var(--muted)]">The host has not added a meeting link yet. Check back soon.</p> : (
                  <ul className="grid gap-2 sm:grid-cols-2">{options.map((o) => { const I = ICON[o.platform_kind] ?? Link2; return (
                    <li key={o.id ?? 'primary'}>
                      <Button variant={o.is_primary ? 'primary' : 'ghost'} onClick={() => void join(o)} loading={busy} disabled={!manager && !open} className="w-full justify-start">
                        <I className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 truncate">{joinVerb(o.platform_kind, o.platform_name)}</span>
                        {o.is_primary && <span className="ml-auto rounded-full bg-black/25 px-2 py-0.5 text-xs text-white">Primary</span>}<ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden /><span className="sr-only">(opens in a new tab)</span>
                      </Button>
                      {o.label && <p className="mt-1 px-1 text-xs text-[var(--muted)]">{o.label}</p>}
                    </li>); })}</ul>)}
                <p className="text-xs text-[var(--muted)]">Each option opens in a new tab or in its app. Use the primary option unless the host tells you otherwise.</p>
                {registered && !manager && <div><Button variant="ghost" onClick={() => act(async () => supabase.from('live_session_participants').delete().eq('session_id', s.id).eq('user_id', profile!.id), 'Registration cancelled.')}>Cancel registration</Button></div>}
              </section>)}
          </div>)}
        {instr && <div role="status" className="rounded-xl bg-gold/15 px-4 py-3 text-sm"><p className="font-semibold">How to get in via {instr.name}</p><p className="mt-1 whitespace-pre-line">{instr.text}</p></div>}
        {opened && !msg && <p role="status" className="rounded-xl bg-sage/60 px-4 py-3 text-sm text-forest">The class should now be open in a new tab. If it is not, press the join button again.</p>}
        {!open && s.status === 'scheduled' && !manager && <p className="text-xs text-[var(--muted)]">Joining opens at {new Date(new Date(s.scheduled_at).getTime() - 15 * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (15 minutes before the start), or when the host starts the session. Times are shown in your time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>}
        {(s.status === 'scheduled' || s.status === 'live') && <CalendarLinks s={s} />}
        {(s.status === 'scheduled' || s.status === 'live') && (options.length === 0 || options.some((o) => o.platform_kind === s.provider)) && <JoinHelp provider={s.provider} />}
        {s.instructions && <div className="rounded-xl glass-solid p-4 text-sm"><p className="mb-1 font-semibold">Instructions</p><Rich text={s.instructions} /></div>}
        {s.status === 'completed' && s.recording_published && s.recording_url && (() => { const r = validateExternalLink(s.recording_url!); return r.ok ? <a className="btn-primary w-fit" href={r.url} target="_blank" rel="noopener noreferrer">Watch recording</a> : null; })()}
      </GlassCard>

      {manager && (
        <GlassCard className="p-5">
          <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Host controls</h2>
          <div className="flex flex-wrap gap-2">
            {s.status === 'draft' && <Button onClick={() => setStatus('scheduled', 'Session published. Programme members were notified.')} loading={busy}>Publish</Button>}
            {s.status === 'scheduled' && <Button variant="gold" onClick={() => setStatus('live', 'Session is now live.')} loading={busy}>Start session</Button>}
            {s.status === 'live' && <Button onClick={() => setStatus('completed', 'Session ended.')} loading={busy}>End session</Button>}
            {(s.status === 'draft' || s.status === 'scheduled') && <Button variant="ghost" onClick={async () => { const r = await promptDialog('Shown to participants.', { title: 'Reason for cancelling', multiline: true, confirmLabel: 'Cancel session' }); if (r !== null) void setStatus('cancelled', 'Session cancelled.', r || undefined); }}>Cancel session</Button>}
            {s.status === 'completed' && !s.recording_published && s.recording_url && <Button variant="ghost" onClick={() => act(async () => supabase.from('live_sessions').update({ recording_published: true }).eq('id', s.id), 'Recording published.')}>Publish recording</Button>}
          </div>
        </GlassCard>)}

      {manager && (s.status === 'draft' || s.status === 'scheduled' || s.status === 'live') && <HostExtras s={s} onDone={q.reload} />}

      <div className="grid gap-5 md:grid-cols-2">
        <GlassCard className="p-5"><h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><FileText className="h-4 w-4" />Materials</h2>
          {mats.length === 0 ? <p className="text-sm text-[var(--muted)]">No materials yet.</p> : <ul className="grid gap-1">{mats.map((m) => { const l = validateExternalLink(m.url); return <li key={m.id}>{l.ok ? <a href={l.url} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-2 py-2 text-sm font-medium text-forest hover:bg-black/5">{m.title}</a> : <span className="px-2 text-sm">{m.title}</span>}</li>; })}</ul>}</GlassCard>
        <GlassCard className="p-5"><h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Announcements</h2>
          {anns.length === 0 ? <p className="text-sm text-[var(--muted)]">No announcements for this session.</p> : <ul className="grid gap-3">{anns.map((a) => <li key={a.id} className="text-sm">{a.body}<span className="block text-xs text-[var(--muted)]">{fmtDateTime(a.created_at)}</span></li>)}</ul>}</GlassCard>
      </div>

      {manager && <Attendance sessionId={s.id} rows={attendance} onChange={q.reload} />}
      <button className="sr-only" onClick={() => nav(-1)}>Back</button>
    </div>
  );
}

function Attendance({ sessionId, rows, onChange }: { sessionId: string; rows: Attendee[]; onChange: () => void }) {
  const { profile } = useAuth();
  const [err, setErr] = useState('');
  const byUser = new Map<string, Attendee[]>();
  rows.forEach((r) => byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]));
  async function confirm(uid: string, on: boolean) {
    setErr('');
    const res = on
      ? await supabase.from('live_session_attendance').upsert({ session_id: sessionId, user_id: uid, source: 'host_confirmed', recorded_by: profile!.id }, { onConflict: 'session_id,user_id,source' })
      : await supabase.from('live_session_attendance').delete().eq('session_id', sessionId).eq('user_id', uid).eq('source', 'host_confirmed');
    if (res.error) setErr(res.error.message); else onChange();
  }
  return (
    <GlassCard className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><Users className="h-4 w-4" />Participants and attendance</h2>
      <p className="mb-3 text-xs text-[var(--muted)]">Only host-confirmed or provider-reported attendance is verified. A join click is recorded but not counted. Every correction is kept in an audit history.</p>
      {err && <Banner kind="error">{err}</Banner>}
      <ImportReport sessionId={sessionId} onDone={onChange} />
      {byUser.size === 0 ? <p className="text-sm text-[var(--muted)]">No registrations yet.</p> : (
        <table className="w-full text-left text-sm"><thead className="text-xs text-[var(--muted)]"><tr><th className="py-2">Name</th><th>Signals</th><th className="text-right">Verified</th></tr></thead>
          <tbody>{[...byUser.entries()].map(([uid, list]) => { const verified = list.some((r) => r.verified); return (
            <tr key={uid} className="border-t border-[var(--glass-border)]"><td className="py-2.5">{list[0].profiles?.full_name || 'Member'}</td>
              <td className="text-xs text-[var(--muted)]">{list.map((r) => r.source.replace('_', ' ')).join(', ')}</td>
              <td className="text-right"><input type="checkbox" className="h-5 w-5 accent-[#2058A5]" checked={verified && list.some((r) => r.source === 'host_confirmed')} onChange={(e) => confirm(uid, e.target.checked)} aria-label={`Confirm attendance for ${list[0].profiles?.full_name ?? 'member'}`} /></td></tr>); })}</tbody></table>)}
    </GlassCard>
  );
}

function HostExtras({ s, onDone }: { s: Session; onDone: () => void }) {
  const [when, setWhen] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string, after?: () => void) {
    setBusy(true); setMsg(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: error.message });
    setMsg({ kind: 'success', text: ok }); after?.(); onDone();
  }
  return (
    <GlassCard className="grid gap-5 p-5 md:grid-cols-2">
      {msg && <div className="md:col-span-2"><Banner kind={msg.kind}>{msg.text}</Banner></div>}
      {s.status !== 'live' && (
        <form className="grid content-start gap-3" onSubmit={(e) => { e.preventDefault(); if (!when) return setMsg({ kind: 'error', text: 'Choose a new date and time.' }); void run(async () => supabase.rpc('reschedule_session', { s: s.id, new_time: new Date(when).toISOString() }), 'Rescheduled. Registered participants were notified.', () => setWhen('')); }}>
          <TextField label="Reschedule to" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <Button type="submit" variant="ghost" loading={busy} className="w-fit">Reschedule and notify</Button>
        </form>)}
      <form className="grid content-start gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => supabase.rpc('post_session_announcement', { s: s.id, b: note }), 'Announcement posted and participants notified.', () => setNote('')); }}>
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="ann">Announce to participants</label><textarea id="ann" rows={2} maxLength={1000} className="field" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <Button type="submit" variant="ghost" loading={busy} disabled={!note.trim()} className="w-fit">Post announcement</Button>
      </form>
    </GlassCard>
  );
}

function ImportReport({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = text.trim() ? parseAttendanceReport(text) : null;

  async function loadFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return setMsg({ kind: 'error', text: 'That file is too large (max 2 MB).' });
    setText(await f.text());
  }
  async function run() {
    if (!parsed?.rows.length) return;
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc('import_provider_attendance', { s: sessionId, rows: parsed.rows });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: error.message });
    const r = (data as { matched: number; unmatched: number }[])[0];
    setMsg({ kind: 'success', text: `${r.matched} registered participant${r.matched === 1 ? '' : 's'} matched and marked as verified. ${r.unmatched} row${r.unmatched === 1 ? '' : 's'} did not match a registered participant and ${r.unmatched === 1 ? 'was' : 'were'} ignored.` });
    setText(''); onDone();
  }
  return (
    <div className="mb-4 rounded-xl glass-solid p-3">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-[40px] text-sm font-semibold text-forest">Import attendance from a Zoom, Teams or Meet report {open ? '▴' : '▾'}</button>
      {open && (
        <div className="mt-2 grid gap-3">
          <p className="text-xs text-[var(--muted)]">Download the participant report from your meeting provider, then upload it or paste its rows. Only people registered for this session are matched, by email. Matched people are recorded as provider-verified, with their minutes in the meeting.</p>
          {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
          <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => void loadFile(e.target.files?.[0])} className="text-sm" aria-label="Upload participant report" />
          <textarea rows={4} className="field font-mono text-xs" placeholder={'Email,Duration (minutes)\nname@example.com,50'} value={text} onChange={(e) => setText(e.target.value)} aria-label="Participant report rows" />
          {parsed && <p className="text-xs text-[var(--muted)]">{parsed.rows.length} participant{parsed.rows.length === 1 ? '' : 's'} found{parsed.skipped ? `, ${parsed.skipped} line${parsed.skipped === 1 ? '' : 's'} skipped` : ''}.</p>}
          <Button type="button" variant="ghost" className="w-fit" onClick={run} loading={busy} disabled={!parsed?.rows.length}>Import and verify</Button>
        </div>)}
    </div>
  );
}
