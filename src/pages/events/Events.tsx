import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ExternalLink, Globe2, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, logActivity, unwrap, useAsync } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { eventIsOver, formatEventDate } from '@/lib/eventCalendar';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

export type Ev = { id: string; title: string; description: string | null; location: string | null; event_url: string | null; starts_at: string; ends_at: string | null; capacity: number | null; is_published: boolean; programmes: { name: string } | null; is_public?: boolean; slug?: string | null; start_time_tbd?: boolean; form_key?: string; registration_mode?: string; timezone?: string };
export const isPast = (e: Pick<Ev, 'starts_at' | 'ends_at'> & { start_time_tbd?: boolean }) => eventIsOver({ starts_at: e.starts_at, ends_at: e.ends_at, start_time_tbd: !!e.start_time_tbd });
const ACTIVE = ['registered', 'confirmed', 'attended'];

export default function Events() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const data = useAsync(async () => {
    const events = unwrap(await supabase.from('events').select('*, programmes(name)').order('starts_at', { ascending: true }).limit(200)) as unknown as Ev[];
    const mine = unwrap(await supabase.from('event_registrations').select('event_id,status').eq('user_id', profile!.id)) as { event_id: string; status: string }[];
    const counts = new Map<string, number>();
    await Promise.all(events.filter((e) => e.is_published).map(async (e) => { const { data: c } = await supabase.rpc('event_registration_count', { e: e.id }); if (typeof c === 'number') counts.set(e.id, c); }));
    return { events, mine: new Set(mine.filter((m) => ACTIVE.includes(m.status)).map((m) => m.event_id)), counts };
  }, [profile?.id]);

  async function act(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string, log?: string) {
    setBusy(id); setMsg(null);
    const { error } = await fn();
    setBusy(null);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok });
    if (!error && log) void logActivity(log, 'event', id);
    await data.reload();
  }

  const list = (data.data?.events ?? []).filter((e) => (tab === 'past' ? isPast(e) : !isPast(e))).sort((a, b) => (tab === 'past' ? +new Date(b.starts_at) - +new Date(a.starts_at) : +new Date(a.starts_at) - +new Date(b.starts_at)));

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Events</h1><p className="text-sm text-[var(--muted)]">Workshops, fairs and meet-ups for your programmes.</p></div>
        <div className="glass-solid flex rounded-xl p-1" role="tablist">{(['upcoming', 'past'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium capitalize', tab === t && 'bg-forest text-ivory')}>{t}</button>)}</div>
      </div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {data.error && <Banner kind="error">{data.error}</Banner>}
      {data.loading && !data.data ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
        : list.length === 0 ? <EmptyState icon={<Calendar className="h-5 w-5" />} title={tab === 'upcoming' ? 'No upcoming events' : 'No past events'} body={tab === 'upcoming' ? 'When a coordinator publishes an event for your programme, it will appear here.' : undefined} />
        : <div className="grid gap-3 md:grid-cols-2">{list.map((e) => {
          const registered = data.data!.mine.has(e.id); const count = data.data!.counts.get(e.id); const full = e.capacity != null && (count ?? 0) >= e.capacity && !registered;
          const link = e.event_url ? validateExternalLink(e.event_url) : null;
          return (
            <GlassCard key={e.id} className="flex flex-col gap-2 p-5">
              <div className="flex items-start justify-between gap-3"><h2 className="font-sans text-lg font-semibold leading-snug">{e.title}</h2>
                {!e.is_published && <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-semibold">Draft</span>}</div>
              <p className="text-sm font-medium text-forest">{e.start_time_tbd ? `${formatEventDate(e.starts_at, e.timezone)} · time to be announced` : fmtDateTime(e.starts_at)}</p>
              <p className="text-xs text-[var(--muted)]">{[e.programmes?.name ?? 'Open to all members', e.capacity != null ? `${count ?? 0} / ${e.capacity} registered` : count != null ? `${count} registered` : null].filter(Boolean).join(' · ')}</p>
              {e.location && <p className="flex items-center gap-1.5 text-sm"><MapPin className="h-3.5 w-3.5" aria-hidden />{e.location}</p>}
              {e.is_public && <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><Globe2 className="h-3.5 w-3.5" aria-hidden />Public event · guests can register too</p>}
              {e.description && <p className="line-clamp-3 text-sm text-[var(--muted)]">{e.description}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                {tab === 'upcoming' && e.is_published && (registered
                  ? <Button variant="ghost" loading={busy === e.id} onClick={() => act(e.id, async () => { const { data, error } = await supabase.rpc('cancel_my_event_registration', { p_event: e.id }); return { error: error ?? (data && (data as { ok?: boolean }).ok === false ? { message: (data as { message?: string }).message ?? 'Could not cancel.' } : null) }; }, 'Registration cancelled.')}>Cancel registration</Button>
                  : e.slug && (e.is_public || (e.form_key ?? 'basic') !== 'basic')
                    ? <Link to={`/events/${e.slug}`} className="btn-gold">{full ? 'Event full' : 'Register'}</Link>
                    : <Button variant="gold" loading={busy === e.id} disabled={full} onClick={() => act(e.id, async () => supabase.rpc('register_for_event', { e: e.id }), 'You are registered.', 'registered_event')}>{full ? 'Event full' : 'Register'}</Button>)}
                {registered && tab === 'upcoming' && <span className="text-sm font-medium text-forest">You are registered{e.slug && e.is_public ? <> · <Link to={`/events/${e.slug}`} className="underline">view event page</Link></> : null}</span>}
                {link?.ok && <a href={link.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-semibold text-forest hover:underline">Event link <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
              </div>
            </GlassCard>);
        })}</div>}
    </div>
  );
}
