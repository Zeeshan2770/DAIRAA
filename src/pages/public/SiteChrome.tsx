import { useEffect, useRef, useState } from 'react';
import SocialLinks from '@/ui/SocialLinks';
import { Link } from 'react-router-dom';
import { Award, BookOpen, ChevronDown, Compass, GraduationCap, HeartHandshake, Menu, Sparkles, University, X, Briefcase, Users } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { useMotion } from '@/ui/motion';
import { Logo } from '@/ui/primitives';

type Item = { to: string; label: string; desc: string; icon: typeof Compass; app?: boolean };
// Every destination is a real route. App routes need an account: signed-out visitors are sent to registration.
export const EXPLORE: Item[] = [
  { to: '/universities', label: 'Universities', desc: 'Admission links, entry tests, deadlines and programmes for each university.', icon: University },
  { to: '/scholarships', label: 'Scholarships', desc: 'Funding opportunities with the source and status shown for each.', icon: Award },
  { to: '/app/opportunities', label: 'Opportunities', desc: 'Competitions, programmes and internships.', icon: Briefcase, app: true },
  { to: '/resources', label: 'Resources', desc: 'Preparation material, guides and study links.', icon: BookOpen },
  { to: '/app/universities?tab=matcher', label: 'University Matcher', desc: 'Turn your interests into a shortlist.', icon: Sparkles, app: true },
  { to: '/programs', label: 'Programs', desc: 'Plain-language guides to fields of study.', icon: GraduationCap },
];
const LINKS = [['/mentors', 'Our mentors'], ['/events', 'Events'], ['/for-students', 'Students'], ['/for-mentors', 'Become a mentor'], ['/blog', 'Blog'], ['/our-team', 'Our team'], ['/about', 'About DAIRA']] as const;

export function SiteHeader({ path, overHero: _overHero }: { path: string; overHero?: boolean }) {
  const { session } = useAuth();
  const { m } = useMotion();
  const [open, setOpen] = useState(false); const [menu, setMenu] = useState(false); const [scrolled, setScrolled] = useState(false); const [hover, setHover] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(false); setMenu(false); }, [path]);
  useEffect(() => { const on = () => setScrolled(window.scrollY > 12); on(); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on); }, []);
  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [menu]);
  const go = (i: Item) => (i.app && !session ? '/register' : i.to);
  const exploreActive = EXPLORE.some((i) => path === i.to.split('?')[0]);
  const item = 'relative inline-flex min-h-[40px] items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-200';
  const fade = m.enabled ? { initial: { opacity: 0, y: -6, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6, scale: 0.98 }, transition: { duration: 0.16 } } : {};
  const hoverBg = (id: string) => (hover === id && m.enabled ? <motion.span layoutId="nav-hover" aria-hidden className="absolute inset-0 -z-10 rounded-full bg-[var(--bg-2)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} /> : null);
  return (
    <header className="pointer-events-none sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div className={'pointer-events-auto relative mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] py-1.5 pl-4 pr-1.5 backdrop-blur-xl transition-shadow duration-300 supports-[not(backdrop-filter:blur(1px))]:bg-[var(--card)] ' + (scrolled ? 'shadow-[0_14px_40px_-18px_rgba(15,39,68,.45)]' : 'shadow-[0_8px_28px_-20px_rgba(15,39,68,.35)]')}>
        <Link to="/" aria-label="DAIRA home" className="shrink-0"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex" onMouseLeave={() => setHover(null)}>
          <div ref={wrap} className="relative" onKeyDown={(e) => e.key === 'Escape' && setMenu(false)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(false); }}>
            <button aria-expanded={menu} aria-controls="explore-menu" onClick={() => setMenu(!menu)} onMouseEnter={() => setHover('explore')} onFocus={() => setHover('explore')} className={item + ' gap-1 ' + (exploreActive || menu ? 'text-forest' : 'text-[var(--fg)] hover:text-forest')}>
              {hoverBg('explore')}Explore <ChevronDown className={'h-4 w-4 transition-transform duration-200 ' + (menu ? 'rotate-180' : '')} aria-hidden />
              {exploreActive && <span aria-hidden className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-forest" />}
            </button>
            <AnimatePresence>
              {menu && (
                <motion.div key="explore" id="explore-menu" {...fade} className="absolute left-1/2 top-[calc(100%+14px)] z-50 w-[560px] -translate-x-1/2 rounded-3xl border border-[var(--glass-border)] p-3 shadow-glass-lg backdrop-blur-xl" style={{ background: 'var(--card)' }}>
                  <ul className="grid grid-cols-2 gap-1">{EXPLORE.map(({ to, label, desc, icon: I, app }) => (
                    <li key={to}><Link to={go({ to, label, desc, icon: I, app })} className="group flex gap-3 rounded-2xl p-3 transition-colors hover:bg-[var(--bg-2)]">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sage text-forest transition group-hover:scale-105"><I className="h-5 w-5" aria-hidden /></span>
                      <span><span className="block font-semibold text-[var(--heading)]">{label}{app && !session ? <span className="ml-1.5 text-xs font-normal text-[var(--muted)]">(free account)</span> : null}</span><span className="block text-xs text-[var(--muted)]">{desc}</span></span>
                    </Link></li>))}</ul>
                </motion.div>)}
            </AnimatePresence>
          </div>
          {LINKS.map(([to, l]) => (
            <Link key={to} to={to} aria-current={path === to ? 'page' : undefined} onMouseEnter={() => setHover(to)} onFocus={() => setHover(to)} className={item + ' ' + (path === to ? 'text-forest' : 'text-[var(--fg)] hover:text-forest')}>
              {hoverBg(to)}{l}
              {path === to && <span aria-hidden className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-forest" />}
            </Link>))}
        </nav>
        <div className="flex items-center gap-1 text-sm">
          {!session && <Link to="/login" className="hidden min-h-[40px] items-center rounded-full px-3.5 font-medium text-[var(--fg)] transition-colors hover:bg-[var(--bg-2)] hover:text-forest sm:inline-flex">Login</Link>}
          {session ? <Link to="/app" className="btn-primary !rounded-full">My dashboard</Link> : <Link to="/register" className="btn-primary !rounded-full">Get started</Link>}
          <button className="grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-[var(--bg-2)] lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
        <AnimatePresence>
          {open && (
            <motion.nav key="mobile" id="mobile-nav" aria-label="Mobile" {...fade} className="absolute left-0 right-0 top-[calc(100%+10px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-3xl border border-[var(--glass-border)] px-3 pb-5 shadow-glass-lg lg:hidden" style={{ background: 'var(--card)' }}>
              <p className="px-3 pt-4 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Explore</p>
              <ul className="mt-1 grid gap-1">{EXPLORE.map((i) => <li key={i.to}><Link to={go(i)} className="flex min-h-[48px] items-center gap-3 rounded-2xl px-3 hover:bg-[var(--bg-2)]"><i.icon className="h-5 w-5 text-accent" aria-hidden />{i.label}</Link></li>)}</ul>
              <p className="px-3 pt-4 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">DAIRA</p>
              <ul className="mt-1 grid gap-1">{LINKS.map(([to, l]) => <li key={to}><Link to={to} aria-current={path === to ? 'page' : undefined} className={'flex min-h-[48px] items-center rounded-2xl px-3 hover:bg-[var(--bg-2)] ' + (path === to ? 'bg-[var(--bg-2)] font-semibold text-forest' : '')}>{l}</Link></li>)}
                {!session && <li><Link to="/login" className="flex min-h-[48px] items-center rounded-2xl px-3 hover:bg-[var(--bg-2)]">Login</Link></li>}</ul>
            </motion.nav>)}
        </AnimatePresence>
      </div>
    </header>
  );
}

const COLS: Array<{ title: string; links: Array<[string, string]> }> = [
  { title: 'Explore', links: [['/universities', 'Universities'], ['/scholarships', 'Scholarships'], ['/programs', 'Programs'], ['/resources', 'Resources'], ['/app/universities?tab=matcher', 'University Matcher'], ['/app/opportunities', 'Opportunities']] },
  { title: 'Community', links: [['/for-students', 'For students'], ['/mentors', 'Our mentors'], ['/for-mentors', 'Become a mentor'], ['/our-team', 'Our team'], ['/support', 'Support DAIRA']] },
  { title: 'About', links: [['/about', 'About DAIRA'], ['/blog', 'Blog'], ['/contact', 'Contact']] },
  { title: 'Legal', links: [['/privacy', 'Privacy policy'], ['/terms', 'Terms of use']] },
];
export function SiteFooter() {
  const { session } = useAuth();
  return (
    <footer className="relative overflow-hidden bg-[#0F2744] text-white/80">
      <svg aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] opacity-[.12]" viewBox="0 0 200 200" fill="none" stroke="#649BE8" strokeWidth="1"><circle cx="100" cy="100" r="95" /><circle cx="100" cy="100" r="70" /><circle cx="100" cy="100" r="45" /><circle cx="100" cy="100" r="20" /></svg>
      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <Logo light />
          <p className="mt-4 text-base font-semibold text-white">Connecting Potential. Creating Possibilities.</p>
          <p className="mt-2 max-w-xs text-sm">DAIRA helps students discover universities, scholarships, guidance and mentors in one place. We do not guarantee admission, funding or outcomes.</p>
          <SocialLinks />
        </div>
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title}><h2 className="text-sm font-semibold uppercase tracking-wider text-white">{c.title}</h2>
            <ul className="mt-2 grid gap-0 text-sm">{c.links.map(([to, l]) => <li key={to}><Link to={!session && to.startsWith('/app') ? '/register' : to} className="inline-block rounded py-1.5 hover:text-white hover:underline">{l}</Link></li>)}</ul></nav>))}
      </div>
      <div className="relative border-t border-white/10"><p className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-white/70"><span>© {new Date().getFullYear()} DAIRA. All rights reserved.</span><span><Link to="/privacy" className="inline-block py-2 hover:underline">Privacy</Link> · <Link to="/terms" className="inline-block py-2 hover:underline">Terms</Link></span></p></div>
    </footer>
  );
}
