import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, BarChart3, BookOpen, CalendarClock, GraduationCap, Image, Inbox, KeyRound, Landmark, Megaphone, ScrollText, Search, ShieldCheck, UserPlus, Users, Palette, HeartHandshake, Handshake, Building2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { GlassCard } from '@/ui/primitives';
import { supabase } from '@/lib/supabase';

type Item = { to: string; label: string; text: string; icon: LucideIcon };
const M = (tab: string) => `/app/manage?tab=${encodeURIComponent(tab)}`;
const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'People', items: [
    { to: '/app/admin/users', label: 'Users', text: 'Search accounts, change role or status with a reason, export.', icon: Users },
    { to: '/app/accounts', label: 'Account creator', text: 'Create adult staff, mentor, volunteer and student accounts. They work straight away.', icon: UserPlus },
    { to: '/app/manage?tab=team', label: 'Team & leadership', text: 'Add and order the people on the public Our team page, then publish.', icon: Users },
    { to: '/app/accounts/registry', label: 'Accounts & access', text: 'Every account, how it was created, resets, suspensions and who may manage them.', icon: ShieldCheck },
    { to: M('Mentorship'), label: 'Mentor management', text: 'Mentors, services, bookings and reports.', icon: Handshake },
    { to: M('Mentors page'), label: 'Public mentors page', text: 'Choose which mentors visitors see, with consent.', icon: GraduationCap },
    { to: M('Volunteers'), label: 'Volunteers', text: 'Roles, applications, tasks and hours.', icon: HeartHandshake },
  ] },
  { title: 'Programmes and sessions', items: [
    { to: M('Programmes'), label: 'Programmes', text: 'Create and run programmes and cohorts.', icon: Building2 },
    { to: '/app/live', label: 'Live sessions', text: 'Schedule, host and review live classes.', icon: CalendarClock },
    { to: M('Learning'), label: 'Courses', text: 'Courses, lessons, quizzes and certificates.', icon: BookOpen },
    { to: M('Events'), label: 'Events', text: 'Community events and registrations.', icon: CalendarClock },
  ] },
  { title: 'Content', items: [
    { to: M('Opportunities'), label: 'Opportunities', text: 'Scholarships, programmes and listings.', icon: Landmark },
    { to: M('Universities'), label: 'University data', text: 'Universities, fees, deadlines and reports of errors.', icon: GraduationCap },
    { to: M('Blog'), label: 'Blog', text: 'Write, review and publish posts.', icon: ScrollText },
    { to: M('Brand studio'), label: 'Brand studio', text: 'Logos, favicon and social image with draft, publish and restore.', icon: Palette },
    { to: M('Media library'), label: 'Media library', text: 'Every uploaded image, with usage and alt text.', icon: Image },
    { to: M('SEO'), label: 'Search settings', text: 'Titles, descriptions, redirects and verification.', icon: Search },
  ] },
  { title: 'Applications and communication', items: [
    { to: M('Applications'), label: 'Programme applications', text: 'Review and decide applications.', icon: ScrollText },
    { to: '/app/assistance/review', label: 'Financial assistance', text: 'Review assistance applications.', icon: Landmark },
    { to: M('Inbox'), label: 'Messages to the team', text: 'Contact form messages.', icon: Inbox },
    { to: M('Donations'), label: 'Donations', text: 'Verify and record donations.', icon: Landmark },
    { to: '/app/moderation', label: 'Moderation', text: 'Reported messages and safeguarding.', icon: ShieldCheck },
    { to: M('Assistant'), label: 'Assistant', text: 'What the AI assistant may say and its limits.', icon: Megaphone },
  ] },
  { title: 'Platform and security', items: [
    { to: '/app/admin/animations', label: 'Animation Center', text: 'Site-wide animation defaults, per-effect switches and live preview.', icon: Sparkles },
    { to: '/app/admin/audit', label: 'Audit log', text: 'Permanent record of sensitive administrator actions.', icon: ScrollText },
    { to: '/app/admin/database', label: 'Database workspace', text: 'Explore tables and security, run read-only queries.', icon: Search },
    { to: '/app/vault', label: 'Credential vault', text: 'Shared organisation logins, encrypted and logged.', icon: KeyRound },
    { to: M('Membership'), label: 'Membership', text: 'Plans, entitlements and member subscriptions.', icon: Landmark },
    { to: M('Analytics'), label: 'Analytics', text: 'Usage and engagement.', icon: BarChart3 },
  ] },
];

type Attention = Record<string, number | boolean>;
const QUEUES: { key: string; label: (n: number) => string; to: string }[] = [
  { key: 'mentor_applications', label: (n) => `${n} mentor application${n === 1 ? '' : 's'} to review`, to: M('Mentorship') },
  { key: 'volunteer_applications', label: (n) => `${n} volunteer application${n === 1 ? '' : 's'} to review`, to: M('Volunteers') },
  { key: 'programme_applications', label: (n) => `${n} programme application${n === 1 ? '' : 's'} to decide`, to: M('Applications') },
  { key: 'donations_to_verify', label: (n) => `${n} donation${n === 1 ? '' : 's'} to verify`, to: M('Donations') },
  { key: 'contact_messages', label: (n) => `${n} new message${n === 1 ? '' : 's'} to the team`, to: M('Inbox') },
  { key: 'open_reports', label: (n) => `${n} open report${n === 1 ? '' : 's'} in moderation`, to: '/app/moderation' },
  { key: 'team_profile_requests', label: (n) => `${n} team page profile${n === 1 ? '' : 's'} to review`, to: M('team') },
  { key: 'university_reports', label: (n) => `${n} university data report${n === 1 ? '' : 's'}`, to: M('Universities') },
];

/** Real counts only: every number comes from the database; if it cannot be loaded the panel simply does not appear. */
function NeedsAttention() {
  const [a, setA] = useState<Attention | null | undefined>(undefined);
  useEffect(() => { let off = false; void supabase.rpc('admin_attention').then(({ data, error }) => { if (!off) setA(error || !data ? null : (data as Attention)); }); return () => { off = true; }; }, []);
  if (a === undefined) return <div className="skeleton h-24 rounded-glass" aria-hidden />;
  if (a === null) return null;
  const items = QUEUES.map((q) => ({ ...q, n: Number(a[q.key] ?? 0) })).filter((q) => q.n > 0);
  const team = a.team_unpublished === true;
  return (
    <section aria-labelledby="needs-h" className="grid gap-3">
      <h2 id="needs-h" className="t-card text-[var(--heading)]">Needs attention</h2>
      {items.length === 0 && !team ? <GlassCard className="p-4 text-sm text-[var(--muted)]" role="status">Nothing is waiting for you right now.</GlassCard> : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((q) => <li key={q.key}><Link to={q.to} className="glass flex min-h-[56px] items-center justify-between gap-3 rounded-glass p-3 text-sm font-medium text-[var(--heading)] hover:shadow-md"><span><span className="mr-2 inline-grid h-7 min-w-7 place-items-center rounded-full bg-forest px-2 text-xs font-bold text-white">{q.n}</span>{q.label(q.n).replace(/^\d+ /, '')}</span><ArrowRight className="h-4 w-4 shrink-0" aria-hidden /></Link></li>)}
          {team && <li><Link to="/app/manage?tab=team" className="glass flex min-h-[56px] items-center justify-between gap-3 rounded-glass p-3 text-sm font-medium text-[var(--heading)] hover:shadow-md"><span>Team page changes are not published yet</span><ArrowRight className="h-4 w-4 shrink-0" aria-hidden /></Link></li>}
        </ul>)}
    </section>
  );
}

export default function ControlCentre() {
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({ ...g, items: term ? g.items.filter((i) => `${i.label} ${i.text}`.toLowerCase().includes(term)) : g.items })).filter((g) => g.items.length);
  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6">
      <header><h1 className="t-admin-title text-[var(--heading)]">Control centre</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Everything an administrator manages, in one place. Sensitive changes ask for a reason and are written to the audit log.</p></header>
      <label className="relative block max-w-md"><span className="sr-only">Find a tool</span><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--muted)]" aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a tool…" className="field pl-9" /></label>
      {!term && <NeedsAttention />}
      {!groups.length && <p className="text-sm text-[var(--muted)]">Nothing matches “{q}”.</p>}
      {groups.map((g, gi) => (
        <section key={g.title} aria-labelledby={`g${gi}`}>
          <h2 id={`g${gi}`} className="t-card mb-2">{g.title}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((it) => { const Icon = it.icon; return (
              <li key={it.label}><Link to={it.to} className="block h-full rounded-2xl focus-visible:outline focus-visible:outline-2">
                <GlassCard className="flex h-full items-start gap-3 p-4 transition hover:border-[#649BE8]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#D8E8FF] text-[#2058A5]"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{it.label}</span><span className="block text-sm text-[var(--muted)]">{it.text}</span></span>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#2058A5]" aria-hidden />
                </GlassCard></Link></li>); })}
          </ul>
        </section>))}
    </div>
  );
}
