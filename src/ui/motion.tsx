import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { DEFAULT_PREFS, DEFAULT_SITE, EFFECT_KEYS, MOTION_KEY, countAt, parsePrefs, parseSite, resolveMotion, type Effects, type MotionPrefs, type ResolvedMotion, type SiteMotion } from '@/lib/motion';
import { supabase } from '@/lib/supabase';

type Ctx = { prefs: MotionPrefs; setPrefs: (p: Partial<MotionPrefs>) => void; m: ResolvedMotion; systemReduced: boolean; effects: Effects; site: SiteMotion; userChose: boolean; resetToSite: () => void; reloadSite: () => Promise<void> };
const MotionCtx = createContext<Ctx>({ prefs: DEFAULT_PREFS, setPrefs: () => {}, m: resolveMotion(DEFAULT_PREFS, false), systemReduced: false, effects: DEFAULT_SITE.effects, site: DEFAULT_SITE, userChose: false, resetToSite: () => {}, reloadSite: async () => {} });

function hasStored(): boolean { try { return localStorage.getItem(MOTION_KEY) !== null; } catch { return false; } }
function load(): MotionPrefs { try { return parsePrefs(localStorage.getItem(MOTION_KEY)); } catch { return { ...DEFAULT_PREFS }; } }

/** Holds the person's animation settings; mirrors them on <html data-motion> so CSS micro-interactions obey too. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const systemReduced = !!useReducedMotion();
  const [prefs, setState] = useState<MotionPrefs>(load);
  const [userChose, setUserChose] = useState(hasStored);
  const [site, setSite] = useState<SiteMotion>(DEFAULT_SITE);
  const chose = useRef(userChose); chose.current = userChose;
  // The administrator's site-wide defaults (Animation Center). A visitor's own saved choice always wins.
  const reloadSite = useCallback(async () => {
    try { const { data } = await supabase.rpc('public_motion_settings'); const next = parseSite(data); setSite(next); if (!chose.current) setState(next.prefs); } catch { /* keep built-in defaults */ }
  }, []);
  useEffect(() => { void reloadSite(); }, [reloadSite]);
  const setPrefs = useCallback((p: Partial<MotionPrefs>) => {
    setUserChose(true);
    setState((cur) => { const next = { ...cur, ...p }; try { localStorage.setItem(MOTION_KEY, JSON.stringify(next)); } catch { /* storage blocked: setting lasts for this visit only */ } return next; });
  }, []);
  const resetToSite = useCallback(() => { try { localStorage.removeItem(MOTION_KEY); } catch { /* ignore */ } setUserChose(false); setState(site.prefs); }, [site]);
  const m = useMemo(() => resolveMotion(prefs, systemReduced), [prefs, systemReduced]);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.motion = m.enabled ? 'on' : 'off';
    el.style.setProperty('--motion-scale', String(m.enabled ? m.scale : 0));
    el.style.setProperty('--motion-distance', `${m.distance}px`);
    for (const k of EFFECT_KEYS) el.dataset[`fx${k[0].toUpperCase()}${k.slice(1)}`] = site.effects[k] ? 'on' : 'off';
  }, [m, site.effects]);
  return <MotionCtx.Provider value={{ prefs, setPrefs, m, systemReduced, effects: site.effects, site, userChose, resetToSite, reloadSite }}>{children}</MotionCtx.Provider>;
}
export const useMotion = () => useContext(MotionCtx);

/** Fade and rise on mount. With motion off it renders plain content with no wrapper animation. */
export function Reveal({ children, delay = 0, className, as = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'section' | 'li' }) {
  const { m: base, effects } = useMotion(); const m = effects.reveals ? base : { ...base, enabled: false };
  const Tag = motion[as];
  if (!m.enabled) { const Plain = as; return <Plain className={className}>{children}</Plain>; }
  return <Tag className={className} initial={{ opacity: 0, y: m.distance }} animate={{ opacity: 1, y: 0 }} transition={{ duration: m.duration, delay, ease: 'easeOut' }}>{children}</Tag>;
}

/** Wraps children in Reveal with a growing delay. Children are shown immediately when motion is off. */
export function Stagger({ children, className, as = 'div', itemAs = 'div', max = 12 }: { children: ReactNode[] | ReactNode; className?: string; as?: 'div' | 'ul'; itemAs?: 'div' | 'li'; max?: number }) {
  const { m } = useMotion();
  const Outer = as;
  const items = Array.isArray(children) ? children : [children];
  return <Outer className={className}>{items.map((c, i) => <Reveal as={itemAs} key={i} delay={Math.min(i, max) * m.stagger}>{c}</Reveal>)}</Outer>;
}

/** Counts up to a real number. Text is the final value at once for screen readers and when motion is off. */
export function CountUp({ value }: { value: number }) {
  const { m: base, effects } = useMotion(); const m = effects.counters ? base : { ...base, enabled: false };
  const [shown, setShown] = useState(m.enabled ? 0 : value);
  const raf = useRef(0);
  useEffect(() => {
    if (!m.enabled || value === 0) { setShown(value); return; }
    const total = Math.max(0.4, m.duration * 2) * 1000; const t0 = performance.now();
    const tick = (now: number) => { const t = (now - t0) / total; setShown(countAt(value, t)); if (t < 1) raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, m.enabled, m.duration]);
  return <><span aria-hidden>{shown}</span><span className="sr-only">{value}</span></>;
}
