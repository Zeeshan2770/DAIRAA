import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, ExternalLink, Plus, Video } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, hasStaffRole } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync, useRealtimeReload } from '@/lib/hooks';
import { Banner, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';
import { StatusPill, providerLabel, type Session } from './common';

const TABS = [['live', 'Live now'], ['upcoming', 'Upcoming'], ['recorded', 'Recordings'], ['completed', 'Completed']] as const;

export default function LiveClasses() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('upcoming');
  const staff = hasStaffRole(profile);
  const list = useAsync(async () => {
    const sessions = unwrap(await supabase.from('live_sessions').select('*, programmes(name)').order('scheduled_at', { ascending: false }).limit(200)) as Session[];
    const mine = unwrap(await supabase.from('live_session_participants').select('session_id').eq('user_id', profile!.id)) as { session_id: string }[];
    return { sessions, mine: new Set(mine.map((m) => m.session_id)) };
  }, [profile?.id]);
  // RLS filters the stream, so a user only receives changes to sessions they may already see.
  useRealtimeReload('live-sessions', 'live_sessions', undefined, list.reload);

  const all = list.data?.sessions ?? [];
  const groups = {
    live: all.filter((s) => s.status === 'live'),
    upcoming: all.filter((s) => s.status === 'scheduled' || (staff && s.status === 'draft')).sort((a, b) => +new Date(a.scheduled_at) - +new Date(b.scheduled_at)),
    recorded: all.filter((s) => s.status === 'completed' && s.recording_published && s.recording_url),
    completed: all.filter((s) => s.status === 'completed' || s.status === 'cancelled'),
  };
  const shown = groups[tab];
  const mine = list.data?.mine;
  const next = groups.live.find((x) => mine?.has(x.id)) ?? groups.live[0] ?? groups.upcoming.filter((x) => x.status === 'scheduled' && mine?.has(x.id) && +new Date(x.scheduled_at) - Date.now() < 7 * 86400000)[0];

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Live classes</h1><p className="text-sm text-[var(--muted)]">Workshops and sessions hosted on Microsoft Teams, Zoom and Google Meet.</p></div>
        {staff && <Link to="/app/live/new" className="btn-primary"><Plus className="h-4 w-4" />New session</Link>}
      </div>
      {next && <Link to={`/app/live/${next.id}`} className="block"><GlassCard strong className="flex flex-wrap items-center justify-between gap-3 border-forest/30 p-4 transition hover:-translate-y-0.5">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-forest">{next.status === 'live' ? 'Live now' : 'Your next class'}</p><p className="text-lg font-semibold text-[var(--heading)]">{next.title}</p>
          <p className="text-sm text-[var(--muted)]">{fmtDateTime(next.scheduled_at)} · {providerLabel(next.provider)}</p></div>
        <span className="btn-primary">{next.status === 'live' ? 'Join now' : 'Open'}</span></GlassCard></Link>}
      <div className="glass-solid flex w-full gap-1 overflow-x-auto rounded-xl p-1 sm:w-fit" role="tablist">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] whitespace-nowrap rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{label}{groups[k].length > 0 && k === 'live' && <span className="ml-1.5 rounded-full bg-[#B3303A] px-1.5 text-xs text-white">{groups[k].length}</span>}</button>)}
      </div>
      {list.error && <Banner kind="error">{list.error}</Banner>}
      {list.loading && !list.data ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
        : shown.length === 0 ? <EmptyState icon={<Video className="h-5 w-5" />} title="Nothing here yet" body={tab === 'upcoming' ? 'When a coordinator publishes a session for one of your programmes, it will appear here.' : 'No sessions in this list.'} />
        : <div className="grid gap-3 md:grid-cols-2">{shown.map((s) => (
          <Link key={s.id} to={`/app/live/${s.id}`} className="block">
            <GlassCard className="h-full p-5 transition hover:-translate-y-0.5 hover:border-gold">
              <div className="flex items-start justify-between gap-3"><h2 className="font-sans text-lg font-semibold leading-snug">{s.title}</h2><StatusPill s={s} /></div>
              <p className="mt-1 text-sm text-[var(--muted)]">{[s.instructor_name && `Hosted by ${s.instructor_name}`, s.programmes?.name].filter(Boolean).join(' · ') || ' '}</p>
              <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
                <dt className="flex items-center gap-1.5 text-[var(--muted)]"><Clock className="h-3.5 w-3.5" />When</dt><dd>{fmtDateTime(s.scheduled_at)}</dd>
                <dt className="text-[var(--muted)]">Duration</dt><dd>{s.duration_minutes} min</dd>
                <dt className="text-[var(--muted)]">Provider</dt><dd className="flex items-center gap-1">{providerLabel(s.provider)} <ExternalLink className="h-3 w-3 opacity-60" aria-label="opens externally" /></dd>
                <dt className="text-[var(--muted)]">Registration</dt><dd>{list.data!.mine.has(s.id) ? <span className="font-medium text-forest">Registered</span> : s.requires_registration ? 'Not registered' : 'Not required'}</dd>
              </dl>
            </GlassCard>
          </Link>))}</div>}
    </div>
  );
}
