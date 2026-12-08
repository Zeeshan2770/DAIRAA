import { Link } from 'react-router-dom';
import { CalendarCheck, Crown, HandHeart, Landmark, Route } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, useAsync } from '@/lib/hooks';
import { describeFeature, type FeatureState } from '@/lib/entitlements';
import { GlassCard, Skeleton } from '@/ui/primitives';

type Mem = { free: boolean; plan_name: string; duration_label?: string; expires_at?: string | null };
type Ent = { key: string; name: string; kind: string; state: FeatureState };
type Asst = { reference: string; status: string; decision: string | null; approved_percent: number | null; grant: { status: string } | null; can_appeal: boolean };
type Book = { id: string; service_title: string; mentor_name: string; starts_at: string; status: string };
type Step = { to: string; text: string };

const ASST: Record<string, string> = { draft: 'Draft — not submitted yet', submitted: 'Submitted', initial_review: 'Being reviewed', info_required: 'We need more information from you', financial_assessment: 'Being assessed', awaiting_approval: 'Waiting for a decision', approved: 'Approved', partially_approved: 'Partly approved', rejected: 'Not approved this time', withdrawn: 'Withdrawn', expired: 'Expired' };

/** The member's own DAIRA services in one place. Everything shown is read from the database; nothing is estimated. */
export default function MyDaira({ profileComplete }: { profileComplete: boolean }) {
  const { profile } = useAuth();
  const d = useAsync(async () => {
    const [m, e, a, b, sv, ap] = await Promise.all([
      supabase.rpc('my_membership'), supabase.rpc('my_entitlements'), supabase.rpc('my_dfap'),
      supabase.from('mentorship_bookings').select('id,service_title,mentor_name,starts_at,status').eq('participant_id', profile!.id).in('status', ['pending', 'awaiting_payment', 'payment_verification', 'confirmed']).gte('starts_at', new Date().toISOString()).order('starts_at').limit(3), supabase.from('saved_universities').select('university_id'), supabase.from('user_applications').select('status')]);
    return { saved: sv.data?.length ?? 0, apps: (ap.data ?? []) as { status: string }[], mem: (m.data ?? null) as Mem | null, ents: (e.data ?? []) as Ent[], asst: ((a.data ?? []) as Asst[])[0] ?? null, books: (b.data ?? []) as Book[] };
  }, [profile?.id]);

  if (d.loading && !d.data) return <Skeleton className="h-40" />;
  const { mem, ents, asst, books, saved, apps } = d.data ?? { mem: null, ents: [], asst: null, books: [], saved: 0, apps: [] };
  const usage = ents.filter((x) => x.kind === 'usage' && x.state.enabled && x.state.limit != null).slice(0, 4);
  const steps: Step[] = [];
  if (!profileComplete) steps.push({ to: '/app/profile', text: 'Finish your profile so recommendations fit you.' });
  if (asst?.status === 'info_required') steps.push({ to: '/app/assistance', text: 'Your assistance reviewer needs more information.' });
  if (asst?.status === 'draft') steps.push({ to: '/app/assistance', text: 'Finish your financial assistance application.' });
  if (asst?.grant?.status === 'active') steps.push({ to: '/app/membership', text: 'Use your approved assistance discount on Membership.' });
  if (books.length === 0) steps.push({ to: '/app/mentors', text: 'Book a mentor for guidance on your next step.' });
  steps.push({ to: '/app/courses', text: 'Continue or start a course.' });
  steps.push({ to: '/app/opportunities', text: 'Check opportunities with upcoming deadlines.' });

  return (
    <section aria-label="My DAIRA" className="grid gap-4 md:grid-cols-2">
      <GlassCard className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><Crown className="h-4 w-4" aria-hidden />Membership</h2>
        <p className="text-lg font-medium">{mem?.plan_name ?? 'DAIRA Free'}{mem?.duration_label && !mem.free ? ` · ${mem.duration_label}` : ''}</p>
        <p className="text-sm text-[var(--muted)]">{mem?.free || !mem ? 'Free forever, with real learning and community access.' : mem.expires_at ? `Active until ${fmtDate(mem.expires_at)}` : 'Active, with no end date'}</p>
        {usage.length > 0 && (
          <ul className="mt-3 grid gap-2" aria-label="Usage">
            {usage.map((u) => { const lim = u.state.limit ?? 0; const used = u.state.used ?? 0; return (
              <li key={u.key} className="text-sm"><div className="flex justify-between gap-2"><span>{u.name}</span><span className="text-[var(--muted)]">{describeFeature(u.state)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sage" role="progressbar" aria-label={`${u.name} used`} aria-valuemin={0} aria-valuemax={lim} aria-valuenow={Math.min(used, lim)}><div className="h-full rounded-full bg-forest" style={{ width: `${lim ? Math.min(100, (used / lim) * 100) : 0}%` }} /></div></li>); })}
          </ul>)}
        <p className="mt-3 text-sm"><Link to="/app/membership" className="underline">{mem?.free || !mem ? 'See what other plans include' : 'Manage membership'}</Link></p>
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><Route className="h-4 w-4" aria-hidden />Recommended next steps</h2>
        <ul className="grid gap-1">{steps.slice(0, 4).map((s) => <li key={s.text}><Link to={s.to} className="flex min-h-[44px] items-center rounded-xl px-3 py-2 text-sm hover:bg-black/5">{s.text}</Link></li>)}</ul>
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><CalendarCheck className="h-4 w-4" aria-hidden />Mentoring bookings</h2>
        {books.length === 0 ? <p className="text-sm text-[var(--muted)]">No upcoming sessions. <Link to="/app/mentors" className="underline">Find a mentor</Link></p> : (
          <ul className="grid gap-1">{books.map((b) => <li key={b.id}><Link to="/app/bookings" className="flex min-h-[44px] flex-col justify-center rounded-xl px-3 py-2 hover:bg-black/5"><span className="text-sm font-medium">{b.service_title}</span><span className="text-xs text-[var(--muted)]">with {b.mentor_name} · {fmtDateTime(b.starts_at)} · {b.status.replace('_', ' ')}</span></Link></li>)}</ul>)}
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><HandHeart className="h-4 w-4" aria-hidden />Financial assistance</h2>
        {asst ? (
          <div><p className="text-sm font-medium">{asst.reference}</p><p className="text-sm text-[var(--muted)]">{ASST[asst.status] ?? asst.status}{asst.decision && asst.decision !== 'rejected' ? ` · ${asst.approved_percent}%` : ''}</p><p className="mt-2 text-sm"><Link to="/app/assistance" className="underline">Open my application</Link></p></div>
        ) : <p className="text-sm text-[var(--muted)]">Help with membership costs is available based on need. <Link to="/app/assistance" className="underline">Learn more</Link></p>}
      </GlassCard>

      <GlassCard className="p-5 md:col-span-2">
        <h2 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><Landmark className="h-4 w-4" aria-hidden />Universities and scholarships</h2>
        <p className="text-sm">{saved} saved {saved === 1 ? 'university' : 'universities'} · {apps.length} {apps.length === 1 ? 'application' : 'applications'} tracked.</p>
        <p className="mt-1 text-sm text-[var(--muted)]"><Link to="/app/universities" className="underline">Explore universities</Link> · <Link to="/app/universities?tab=scholarships" className="underline">Scholarships</Link> · <Link to="/app/universities?tab=matcher" className="underline">Matcher</Link> · <Link to="/app/universities?tab=tracker" className="underline">My applications</Link>. Information is partly verified, so always confirm on the official website.</p>
      </GlassCard>
    </section>
  );
}
