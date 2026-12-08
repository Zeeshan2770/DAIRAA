import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Search, Sparkles, X } from 'lucide-react';
import { useSeo } from '@/lib/seo';
import pages from '@/content/publicPages.json';
import { CountUp, Reveal, useMotion } from '@/ui/motion';
import { PublicShell } from './PublicPages';

export type TeamLink = { label: string; url: string };
export type TeamDept = { id: string; name: string; head?: boolean };
export type TeamPerson = { id: string; slug: string; name: string; bio: string; responsibilities: string; photo_path: string | null; photo_alt: string | null; links: TeamLink[]; featured: boolean; designations: string[]; departments: TeamDept[]; photo_src?: string };
export type TeamSnapshot = { headline: string; subtitle?: string; intro: string; mission?: string; approach?: string; seo_title?: string | null; seo_description?: string | null; leaders: TeamPerson[]; groups: { id: string; name: string; description?: string; members: TeamPerson[] }[]; ungrouped: TeamPerson[]; departments: { id: string; name: string }[] };

export function teamPhotoUrl(path: string | null): string | null {
  if (!path) return null;
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/$/, '')}/storage/v1/object/public/team-photos/${path}` : null;
}
const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
const TONES = ['from-[#3478D4] to-[#8B7CF6]', 'from-[#2058A5] to-[#3FA9F5]', 'from-[#6D5BD0] to-[#C084FC]', 'from-[#0E7C86] to-[#3478D4]', 'from-[#1B4B8C] to-[#649BE8]', 'from-[#7C4DDB] to-[#3478D4]'];
const tone = (name: string) => TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const mainTitle = (p: TeamPerson) => p.designations[0] ?? 'Team Member';
const deptLine = (p: TeamPerson) => p.departments.map((d) => (d.head ? `Head of ${d.name}` : d.name)).join(' · ');

/** Cursor-following light and a gentle 3D tilt. Does nothing on touch, or when animation is off. */
function useHover(tilt: number) {
  const { m, effects } = useMotion();
  const live = m.enabled && effects.tilt;
  const onPointerMove = useCallback((e: RPointerEvent<HTMLElement>) => {
    if (!live || e.pointerType !== 'mouse') return;
    const el = e.currentTarget; const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
    if (tilt) { el.style.setProperty('--ry', `${(x - 0.5) * tilt}deg`); el.style.setProperty('--rx', `${(0.5 - y) * tilt}deg`); }
  }, [live, tilt]);
  const onPointerLeave = useCallback((e: RPointerEvent<HTMLElement>) => { e.currentTarget.style.setProperty('--rx', '0deg'); e.currentTarget.style.setProperty('--ry', '0deg'); }, []);
  return { onPointerMove, onPointerLeave };
}

/** Fades up as it scrolls into view. Plain content when animation is off. */
function InView({ children, delay = 0, className, as = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'li' | 'section' }) {
  const { m, effects } = useMotion();
  const Tag = motion[as];
  if (!m.enabled || !effects.reveals) { const Plain = as; return <Plain className={className}>{children}</Plain>; }
  return <Tag className={className} initial={{ opacity: 0, y: m.distance }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -8% 0px' }} transition={{ duration: m.duration + 0.15, delay, ease: 'easeOut' }}>{children}</Tag>;
}

/** A person's photo, or their initials on a soft gradient. Sized to its content, never a big empty frame. */
function Avatar({ p, size, className = '' }: { p: TeamPerson; size: number; className?: string }) {
  const src = p.photo_src ?? teamPhotoUrl(p.photo_path);
  const box = { width: size, height: size } as const;
  return (
    <span className={`team-ring relative inline-grid shrink-0 place-items-center rounded-full p-[2.5px] ${className}`} style={box}>
      {src ? <img src={src} alt={p.photo_alt || `Photo of ${p.name}`} width={size} height={size} loading="lazy" decoding="async" className="relative h-full w-full rounded-full border-2 border-[var(--card)] object-cover" />
        : <span aria-hidden className={`relative grid h-full w-full place-items-center rounded-full border-2 border-[var(--card)] bg-gradient-to-br font-bold text-white ${tone(p.name)}`} style={{ fontSize: size * 0.34 }}>{initials(p.name)}</span>}
    </span>
  );
}

function Links({ links, name }: { links: TeamLink[]; name: string }) {
  if (!links.length) return null;
  return <ul className="flex flex-wrap gap-2" aria-label={`Links for ${name}`}>{links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--heading)] transition hover:-translate-y-0.5 hover:border-azure/60 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0">{l.label}<ExternalLink className="h-3 w-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span></a></li>)}</ul>;
}

function Chips({ items }: { items: string[] }) {
  if (!items.length) return null;
  return <ul className="flex flex-wrap gap-1.5" aria-label="Other designations">{items.map((r) => <li key={r} className="rounded-full bg-[var(--bg-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--heading)]">{r}</li>)}</ul>;
}

/** Profile pop-up with previous / next. Esc closes, arrow keys move, focus stays inside and returns on close. */
function ProfileDialog({ list, index, onIndex, onClose }: { list: TeamPerson[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { m } = useMotion();
  const p = list[index]; const ref = useRef<HTMLDivElement>(null); const closeBtn = useRef<HTMLButtonElement>(null);
  const many = list.length > 1;
  const go = useCallback((d: number) => onIndex((index + d + list.length) % list.length), [index, list.length, onIndex]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => { document.body.style.overflow = prev; back?.focus?.(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowRight' && many && !(e.target instanceof HTMLInputElement)) go(1);
      else if (e.key === 'ArrowLeft' && many && !(e.target instanceof HTMLInputElement)) go(-1);
      else if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])'); if (!f.length) return;
        const first = f[0]; const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  }, [go, many, onClose]);
  if (!p) return null;
  const rest = p.designations.slice(1);
  return (
    <motion.div className="fixed inset-0 z-[80] grid place-items-center p-4" initial={m.enabled ? { opacity: 0 } : false} animate={{ opacity: 1 }} exit={m.enabled ? { opacity: 0 } : undefined} transition={{ duration: m.duration * 0.7 }}>
      <button type="button" tabIndex={-1} aria-label="Close profile" onClick={onClose} className="absolute inset-0 cursor-default bg-[#0F2744]/55 backdrop-blur-sm" />
      <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby="tp-name" className="relative max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-[var(--glass-border)] bg-[var(--card)] shadow-[0_40px_90px_-30px_rgba(15,39,68,.65)]"
        initial={m.enabled ? { opacity: 0, y: 24, scale: 0.96 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} exit={m.enabled ? { opacity: 0, y: 12, scale: 0.97 } : undefined} transition={{ duration: m.duration, ease: 'easeOut' }}>
        <div aria-hidden className={`h-24 bg-gradient-to-br ${tone(p.name)} opacity-90`} />
        <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/85 text-[#183B63] transition hover:rotate-90 hover:bg-white motion-reduce:hover:rotate-0"><X className="h-5 w-5" aria-hidden /></button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={p.id} className="-mt-12 grid gap-4 px-6 pb-6" initial={m.enabled ? { opacity: 0, x: 16 } : false} animate={{ opacity: 1, x: 0 }} exit={m.enabled ? { opacity: 0, x: -16 } : undefined} transition={{ duration: m.duration * 0.7 }}>
            <Avatar p={p} size={96} className="bg-[var(--card)]" />
            <div className="grid gap-1.5">
              <h2 id="tp-name" className="text-2xl font-bold leading-tight text-[var(--heading)]">{p.name}</h2>
              <p className="font-semibold text-[var(--team-accent)]">{mainTitle(p)}</p>
              <Chips items={rest} />
              {p.departments.length > 0 && <p className="text-xs font-medium text-[var(--muted)]">{deptLine(p)}</p>}
            </div>
            {p.responsibilities && <p className="rounded-2xl bg-[var(--bg-2)] p-3 text-sm font-medium text-[var(--heading)]">{p.responsibilities}</p>}
            {p.bio && <p className="text-sm leading-relaxed text-[var(--fg)]">{p.bio}</p>}
            <Links links={p.links} name={p.name} />
          </motion.div>
        </AnimatePresence>
        {many && <div className="flex items-center justify-between border-t border-[var(--glass-border)] px-4 py-3">
          <button type="button" onClick={() => go(-1)} className="inline-flex min-h-[40px] items-center gap-1 rounded-full px-3 text-sm font-medium text-[var(--heading)] hover:bg-[var(--bg-2)]"><ChevronLeft className="h-4 w-4" aria-hidden />Previous</button>
          <span className="text-xs text-[var(--muted)]" aria-live="polite">{index + 1} of {list.length}</span>
          <button type="button" onClick={() => go(1)} className="inline-flex min-h-[40px] items-center gap-1 rounded-full px-3 text-sm font-medium text-[var(--heading)] hover:bg-[var(--bg-2)]">Next<ChevronRight className="h-4 w-4" aria-hidden /></button>
        </div>}
      </motion.div>
    </motion.div>
  );
}

/** Leadership card: compact, lights up under the cursor, tilts slightly, and the bio opens in place. */
export function LeaderCard({ p, first: _first }: { p: TeamPerson; first: boolean }) {
  const [open, setOpen] = useState(false);
  const { m } = useMotion(); const h = useHover(5);
  const rest = p.designations.slice(1);
  return (
    <article {...h} className="team-spot team-tilt relative h-full overflow-hidden rounded-[24px] border border-[var(--glass-border)] bg-[var(--card)] p-5 shadow-[0_18px_44px_-28px_rgba(15,39,68,.5)] transition-shadow duration-300 hover:shadow-[0_28px_60px_-26px_rgba(52,120,212,.55)]">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${tone(p.name)}`} />
      <div className="flex items-center gap-4">
        <Avatar p={p} size={80} />
        <div className="grid min-w-0 gap-1">
          <h3 className="text-xl font-bold leading-tight text-[var(--heading)]">{p.name}</h3>
          <p className="text-sm font-semibold text-[var(--team-accent)]">{mainTitle(p)}</p>
          {p.departments.length > 0 && <p className="text-xs text-[var(--muted)]">{deptLine(p)}</p>}
        </div>
      </div>
      {rest.length > 0 && <div className="mt-3"><Chips items={rest} /></div>}
      {p.responsibilities && <p className="mt-3 text-sm font-medium text-[var(--heading)]">{p.responsibilities}</p>}
      {p.bio && <>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-3 inline-flex min-h-[36px] items-center gap-1 rounded-full text-sm font-semibold text-[var(--team-accent)] hover:underline">{open ? 'Show less' : 'Read more'}<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /></button>
        <AnimatePresence initial={false}>{open && <motion.div key="bio" initial={m.enabled ? { height: 0, opacity: 0 } : false} animate={{ height: 'auto', opacity: 1 }} exit={m.enabled ? { height: 0, opacity: 0 } : undefined} transition={{ duration: m.duration }} className="overflow-hidden"><p className="pt-1 text-sm leading-relaxed text-[var(--fg)]">{p.bio}</p></motion.div>}</AnimatePresence>
      </>}
      {p.links.length > 0 && <div className="mt-4"><Links links={p.links} name={p.name} /></div>}
    </article>
  );
}

/** One compact row per person. Opens the profile pop-up (its own, when used alone in the admin preview). */
export function MemberCard({ p, onOpen }: { p: TeamPerson; level?: 2 | 3 | 4; onOpen?: () => void }) {
  const [local, setLocal] = useState(false); const h = useHover(0);
  const rest = p.designations.length - 1;
  return (
    <>
      <button type="button" {...h} aria-haspopup="dialog" onClick={onOpen ?? (() => setLocal(true))} className="team-spot group relative flex h-full w-full items-center gap-3.5 overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--card)] p-3.5 text-left shadow-[0_8px_24px_-20px_rgba(15,39,68,.5)] transition duration-300 hover:-translate-y-1 hover:border-azure/50 hover:shadow-[0_18px_36px_-22px_rgba(52,120,212,.6)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <Avatar p={p} size={60} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-base font-semibold text-[var(--heading)]">{p.name}</span>
          <span className="truncate text-sm text-[var(--team-accent)]">{mainTitle(p)}{rest > 0 && <span className="text-[var(--muted)]"> +{rest}</span>}</span>
          {p.departments.length > 0 && <span className="truncate text-xs text-[var(--muted)]">{deptLine(p)}</span>}
        </span>
        <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[var(--muted)] transition duration-300 group-hover:translate-x-1 group-hover:text-[var(--team-accent)] motion-reduce:transition-none" />
        <span className="sr-only">View profile</span>
      </button>
      {!onOpen && <AnimatePresence>{local && <ProfileDialog list={[p]} index={0} onIndex={() => {}} onClose={() => setLocal(false)} />}</AnimatePresence>}
    </>
  );
}

/** Compact, softly lit header with live counts and a Mission / Approach switcher. */
function TeamHeader({ headline, intro, subtitle, mission, approach, stats }: { headline: string; intro: string; subtitle?: string; mission?: string; approach?: string; stats?: { label: string; value: number }[] }) {
  const tabs = [mission ? { id: 'mission', label: 'Our mission', text: mission } : null, approach ? { id: 'approach', label: 'Our approach', text: approach } : null].filter(Boolean) as { id: string; label: string; text: string }[];
  const [tab, setTab] = useState(tabs[0]?.id ?? '');
  const { m, effects } = useMotion();
  const cur = tabs.find((t) => t.id === tab) ?? tabs[0];
  const onMove = (e: RPointerEvent<HTMLElement>) => { if (!m.enabled || !effects.ambient || e.pointerType !== 'mouse') return; const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--px', String((e.clientX - r.left) / r.width - 0.5)); e.currentTarget.style.setProperty('--py', String((e.clientY - r.top) / r.height - 0.5)); };
  return (
    <header onPointerMove={onMove} className="team-hero relative isolate overflow-hidden rounded-[28px] border border-[var(--glass-border)] bg-[var(--card)] px-5 py-8 sm:px-10 sm:py-10">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(60%_90%_at_85%_0%,rgba(139,124,246,.16),transparent_70%),radial-gradient(50%_80%_at_0%_100%,rgba(52,120,212,.14),transparent_70%)]" />
        <div className="team-dots absolute inset-0 opacity-60" />
        <span className="team-orb team-par absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[#8B7CF6]/25 blur-3xl" />
        <span className="team-orb team-par absolute -bottom-12 left-1/4 h-40 w-40 rounded-full bg-azure/25 blur-3xl [animation-delay:-5s]" />
      </div>
      <div className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-2)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--team-accent)]"><Sparkles className="h-3.5 w-3.5" aria-hidden />DAIRA · The Circle of Opportunity</p>
          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-[var(--heading)] sm:text-4xl lg:text-5xl">{headline}</h1>
          {subtitle && <p className="mt-2 text-lg font-medium text-[var(--team-accent)]">{subtitle}</p>}
          <p className="mt-3 max-w-xl text-base text-[var(--muted)]">{intro}</p>
          {stats && stats.length > 0 && <dl className="mt-6 flex flex-wrap gap-3">{stats.map((s) => <div key={s.label} className="min-w-[96px] rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-2)]/70 px-4 py-2.5"><dd className="text-2xl font-bold leading-none text-[var(--heading)]"><CountUp value={s.value} /></dd><dt className="mt-1 text-xs font-medium text-[var(--muted)]">{s.label}</dt></div>)}</dl>}
        </div>
        {cur && (
          <div className="rounded-3xl border border-[var(--glass-border)] bg-[var(--bg-2)]/70 p-4 backdrop-blur">
            {tabs.length > 1 && <div role="tablist" aria-label="Mission and approach" className="relative mb-3 inline-flex rounded-full bg-[var(--card)] p-1">
              {tabs.map((t) => <button key={t.id} role="tab" type="button" id={`tt-${t.id}`} aria-selected={tab === t.id} aria-controls="tt-panel" onClick={() => setTab(t.id)} className={`relative z-10 min-h-[36px] rounded-full px-4 text-sm font-semibold transition-colors ${tab === t.id ? 'text-ivory' : 'text-[var(--heading)]'}`}>
                {tab === t.id && (m.enabled ? <motion.span layoutId="team-tab" className="absolute inset-0 -z-10 rounded-full bg-forest" transition={{ type: 'spring', stiffness: 420, damping: 34 }} /> : <span className="absolute inset-0 -z-10 rounded-full bg-forest" />)}{t.label}</button>)}
            </div>}
            {tabs.length === 1 && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--team-accent)]">{cur.label}</p>}
            <div id="tt-panel" role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? `tt-${cur.id}` : undefined}>
              <AnimatePresence mode="wait" initial={false}><motion.p key={cur.id} className="text-base font-medium leading-relaxed text-[var(--heading)]" initial={m.enabled ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} exit={m.enabled ? { opacity: 0, y: -8 } : undefined} transition={{ duration: m.duration * 0.6 }}>{cur.text}</motion.p></AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

function Group({ g, onOpen, query }: { g: { id: string; name: string; description?: string; members: TeamPerson[] }; onOpen: (p: TeamPerson) => void; query: string }) {
  const [shut, setShut] = useState(false);
  const { m } = useMotion();
  const open = !shut || !!query;
  return (
    <div className="grid gap-4">
      <button type="button" aria-expanded={open} onClick={() => setShut((v) => !v)} className="group flex w-full items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-2 text-left">
        <span className="text-lg font-semibold text-[var(--heading)]">{g.name} <span className="ml-1 rounded-full bg-[var(--bg-2)] px-2 py-0.5 text-xs font-medium text-[var(--muted)]">{g.members.length}</span></span>
        <ChevronDown className={`h-5 w-5 text-[var(--muted)] transition-transform duration-300 ${open ? '' : '-rotate-90'}`} aria-hidden />
      </button>
      {g.description && open && <p className="-mt-2 text-sm text-[var(--muted)]">{g.description}</p>}
      {open && (m.enabled
        ? <motion.ul layout className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><AnimatePresence mode="popLayout" initial={false}>{g.members.map((x, i) => <motion.li layout key={x.id} initial={{ opacity: 0, scale: 0.94, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: m.duration, delay: Math.min(i, 8) * 0.03 }}><MemberCard p={x} onOpen={() => onOpen(x)} /></motion.li>)}</AnimatePresence></motion.ul>
        : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{g.members.map((x) => <li key={x.id}><MemberCard p={x} onOpen={() => onOpen(x)} /></li>)}</ul>)}
    </div>
  );
}

/** The whole page body. The admin preview renders this same component with an unpublished snapshot. */
export function TeamPageView({ snap, preview }: { snap: TeamSnapshot; preview?: boolean }) {
  const [dept, setDept] = useState<string>('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const query = q.trim().toLowerCase();
  const match = useCallback((m: TeamPerson) => (dept === 'all' || m.departments.some((d) => d.id === dept)) && (!query || [m.name, m.responsibilities, m.bio, ...m.designations, ...m.departments.map((d) => d.name)].join(' ').toLowerCase().includes(query)), [dept, query]);
  const groups = useMemo(() => {
    const g = snap.groups.map((x) => ({ ...x }));
    if (snap.ungrouped.length) g.push({ id: 'ungrouped', name: g.length ? 'Team members' : 'Our team', members: snap.ungrouped });
    return g.map((x) => ({ ...x, members: x.members.filter(match) })).filter((x) => x.members.length > 0);
  }, [snap, match]);
  const flat = useMemo(() => groups.flatMap((g) => g.members), [groups]);
  const all = useMemo(() => { const seen = new Set<string>(); return [...snap.leaders, ...snap.groups.flatMap((g) => g.members), ...snap.ungrouped].filter((x) => !seen.has(x.id) && !!seen.add(x.id)); }, [snap]);
  const deptCount = useCallback((id: string) => all.filter((x) => x.departments.some((d) => d.id === id)).length, [all]);
  useEffect(() => { if (dept !== 'all' && !snap.departments.some((d) => d.id === dept)) setDept('all'); }, [snap, dept]);
  const idx = openId ? flat.findIndex((x) => x.id === openId) : -1;
  const hasOrg = snap.groups.length > 0 || snap.ungrouped.length > 0;
  const stats = [{ label: all.length === 1 ? 'Person' : 'People', value: all.length }, ...(snap.departments.length ? [{ label: snap.departments.length === 1 ? 'Department' : 'Departments', value: snap.departments.length }] : [])];
  const nLead = snap.leaders.length;
  return (
    <div className="grid gap-12">
      <TeamHeader headline={snap.headline} intro={snap.intro} subtitle={snap.subtitle} mission={snap.mission} approach={snap.approach} stats={all.length ? stats : undefined} />
      {nLead > 0 && (
        <section aria-labelledby="lead-h" className="grid gap-6">
          <InView><div><h2 id="lead-h" className="text-2xl font-bold text-[var(--heading)] sm:text-3xl">Leadership</h2><p className="mt-1 text-[var(--muted)]">The people who set DAIRA&rsquo;s direction.</p></div></InView>
          <ul className={`grid items-start gap-5 ${nLead === 1 ? 'max-w-xl' : nLead === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'}`}>
            {snap.leaders.map((p, i) => <InView as="li" key={p.id} delay={i * 0.08} className="h-full"><LeaderCard p={p} first={i === 0} /></InView>)}
          </ul>
        </section>)}
      {hasOrg && (
        <section aria-labelledby="org-h" className="grid gap-6">
          <div className="grid gap-4">
            <InView><div><h2 id="org-h" className="text-2xl font-bold text-[var(--heading)] sm:text-3xl">Our team</h2><p className="mt-1 text-[var(--muted)]">The wider team that keeps DAIRA running. Tap a card to read more.</p></div></InView>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, role or department" aria-label="Search the team" className="min-h-[44px] w-full rounded-full border border-[var(--glass-border)] bg-[var(--card)] pl-10 pr-10 text-sm text-[var(--heading)] outline-none transition focus:border-azure focus:ring-2 focus:ring-[var(--ring)]" />
                {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--bg-2)]"><X className="h-4 w-4" aria-hidden /></button>}
              </div>
              {snap.departments.length > 0 && (
                <div role="group" aria-label="Filter by department" className="flex flex-wrap gap-2">
                  {[{ id: 'all', name: 'Everyone', n: all.length }, ...snap.departments.map((d) => ({ ...d, n: deptCount(d.id) }))].map((d) => <button key={d.id} type="button" aria-pressed={dept === d.id} onClick={() => setDept(d.id)} className={`min-h-[40px] rounded-full border px-4 text-sm font-medium transition active:scale-95 ${dept === d.id ? 'border-transparent bg-forest text-ivory shadow-md' : 'border-[var(--glass-border)] bg-[var(--card)] text-[var(--heading)] hover:border-azure/50'}`}>{d.name} <span className={dept === d.id ? 'opacity-80' : 'text-[var(--muted)]'}>{d.n}</span></button>)}
                </div>)}
            </div>
          </div>
          <p role="status" aria-live="polite" className={flat.length === 0 ? 'rounded-2xl border border-dashed border-[var(--glass-border)] p-6 text-center text-[var(--muted)]' : 'sr-only'}>{flat.length === 0 ? (query ? `No one matches “${q.trim()}”.` : 'No one is listed in this department yet.') : `Showing ${flat.length} ${flat.length === 1 ? 'person' : 'people'}`}</p>
          {groups.map((g) => <Group key={g.id} g={g} query={query} onOpen={(x) => setOpenId(x.id)} />)}
        </section>)}
      <AnimatePresence>{idx >= 0 && <ProfileDialog list={flat} index={idx} onIndex={(i) => setOpenId(flat[i].id)} onClose={() => setOpenId(null)} />}</AnimatePresence>
      {preview && !nLead && !hasOrg && <p className="text-center text-[var(--muted)]">Nobody is set to visible yet, so there is nothing to show.</p>}
    </div>
  );
}

export default function OurTeam() {
  const page = (pages as Record<string, { title: string; description: string; h1: string; lead: string }>)['/our-team'];
  const [state, setState] = useState<{ snap: TeamSnapshot | null; loading: boolean; error: boolean }>({ snap: null, loading: true, error: false });
  useSeo({ path: '/our-team', title: state.snap?.seo_title || page.title, description: state.snap?.seo_description || page.description });
  useEffect(() => {
    let off = false;
    import('@/lib/supabase').then(async ({ supabase }) => {
      const { data, error } = await supabase.rpc('public_team_page');
      if (off) return;
      if (error) setState({ snap: null, loading: false, error: true }); else setState({ snap: (data as TeamSnapshot | null) ?? null, loading: false, error: false });
    }).catch(() => !off && setState({ snap: null, loading: false, error: true }));
    return () => { off = true; };
  }, []);
  const empty = !state.snap || (!state.snap.leaders?.length && !state.snap.groups?.length && !state.snap.ungrouped?.length);
  return (
    <PublicShell path="/our-team" xl>
      <div className="mx-auto max-w-7xl">
        {state.loading ? <div role="status" aria-label="Loading the team" className="grid gap-6"><div className="skeleton h-64 rounded-[32px]" /><div className="grid gap-6 md:grid-cols-2"><div className="skeleton h-80 rounded-[28px]" /><div className="skeleton h-80 rounded-[28px]" /></div></div>
          : state.error ? <p role="alert" className="mt-8">We could not load the team just now. Please try again shortly.</p>
          : empty ? <div className="grid gap-8"><TeamHeader headline={state.snap?.headline ?? page.h1} intro={state.snap?.intro ?? page.lead} subtitle={state.snap?.subtitle} mission={state.snap?.mission} approach={state.snap?.approach} /><p className="mx-auto max-w-xl rounded-glass border border-[var(--glass-border)] p-5 text-center">We are getting ready to introduce the people behind DAIRA. Please check back soon.</p></div>
          : <TeamPageView snap={state.snap!} />}
        <div className="mt-14 flex flex-wrap justify-center gap-3"><Link to="/for-mentors" className="btn-primary">Join as a mentor</Link><Link to="/contact" className="btn-ghost">Get in touch</Link></div>
      </div>
    </PublicShell>
  );
}
