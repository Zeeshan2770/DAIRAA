import { memo, useCallback, useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useInView, useMotionTemplate, useMotionValue, useSpring, useTransform, type Variants } from 'framer-motion';
import { ArrowRight, Award, Compass, GraduationCap, Users, type LucideIcon } from 'lucide-react';
import { useMotion } from '@/ui/motion';
import { CATEGORIES, CENTER, HUB_R, MOTES, ORBIT_R, nextIndex, polar, resolveFocus, reverseSpokePath, spokePath, stateOf, toPct, type Category, type CategoryId, type NodeState } from './model';
import { CareerCard, MentorCard, ScholarshipCard, UniversityCard, type EcosystemFeatured } from './EcoCards';
import './ecosystem.css';

export type { EcosystemFeatured } from './EcoCards';
export interface DairaOpportunityEcosystemProps { featured?: EcosystemFeatured; className?: string }

const ICONS: Record<CategoryId, LucideIcon> = { universities: GraduationCap, scholarships: Award, mentorship: Users, careers: Compass };
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const AUTO_MS = 4800;
const vars = (o: Record<string, string | number>) => o as CSSProperties;

/* ---- entrance choreography (parent drives; children inherit the 'show' label) ---- */
const root: Variants = { hidden: {}, show: {} };
const pop: Variants = {
  hidden: { opacity: 0, scale: 0.82 },
  show: (i: number) => ({ opacity: 1, scale: 1, transition: { delay: 0.35 + i * 0.12, duration: 0.7, ease: EASE } }),
};
const rise: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.96 },
  show: (i: number) => ({ opacity: 1, y: 0, scale: 1, transition: { delay: 0.9 + i * 0.14, duration: 0.8, ease: EASE } }),
};
const hubIn: Variants = { hidden: { opacity: 0, scale: 0.6 }, show: { opacity: 1, scale: 1, transition: { duration: 0.9, ease: EASE } } };
const draw: Variants = { hidden: { pathLength: 0, opacity: 0 }, show: (i: number) => ({ pathLength: 1, opacity: 1, transition: { delay: 0.45 + i * 0.12, duration: 0.9, ease: EASE } }) };
const fade: Variants = { hidden: { opacity: 0 }, show: (i: number) => ({ opacity: 1, transition: { delay: 1.1 + i * 0.12, duration: 0.6 } }) };

/* ---- the connecting spokes, particles and decorative rings (SVG, no interaction) ---- */
const Lines = memo(function Lines({ states, particles, svgRef }: { states: Record<CategoryId, NodeState>; particles: boolean; svgRef: React.RefObject<SVGSVGElement> }) {
  return (
    <svg ref={svgRef} viewBox="0 0 600 600" className="eco-svg" aria-hidden focusable="false">
      {CATEGORIES.map((c, i) => (
        <g key={c.id} className="eco-spoke" data-state={states[c.id]}>
          <motion.path d={spokePath(c.angle)} className="eco-spoke-base" fill="none" strokeLinecap="round" variants={draw} custom={i} />
          <motion.path d={spokePath(c.angle)} className="eco-spoke-flow" fill="none" variants={fade} custom={i} />
          {particles && [0, 1].map((k) => (
            <circle key={k} r={k ? 2 : 2.8} fill="#F4F7FF">
              <animateMotion dur={`${3.4 + i * 0.35 + k}s`} begin={`${-(i * 0.9 + k * 1.7)}s`} repeatCount="indefinite" path={k ? reverseSpokePath(c.angle) : spokePath(c.angle)} />
              <animate attributeName="opacity" values="0;0.95;0.95;0" keyTimes="0;0.15;0.85;1" dur={`${3.4 + i * 0.35 + k}s`} begin={`${-(i * 0.9 + k * 1.7)}s`} repeatCount="indefinite" />
            </circle>
          ))}
        </g>
      ))}
    </svg>
  );
});

const Rings = memo(function Rings() {
  const gid = useId();
  return (
    <svg viewBox="0 0 600 600" className="eco-svg eco-rings" aria-hidden focusable="false">
      <defs><radialGradient id={`${gid}g`} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#4A9BFF" stopOpacity=".28" /><stop offset="1" stopColor="#4A9BFF" stopOpacity="0" /></radialGradient></defs>
      <circle cx={CENTER} cy={CENTER} r="290" fill={`url(#${gid}g)`} />
      <circle cx={CENTER} cy={CENTER} r={ORBIT_R} fill="none" stroke="#4A9BFF" strokeOpacity=".2" strokeWidth="1.2" />
      <g className="eco-ring-a"><circle cx={CENTER} cy={CENTER} r={HUB_R + 34} fill="none" stroke="#F4F7FF" strokeOpacity=".28" strokeWidth="1.2" strokeDasharray="2 9" strokeLinecap="round" /></g>
      <g className="eco-ring-b"><circle cx={CENTER} cy={CENTER} r="282" fill="none" stroke="#4A9BFF" strokeOpacity=".3" strokeWidth="1.2" strokeDasharray="14 22" strokeLinecap="round" /></g>
      <g className="eco-ring-a"><circle cx={polar(-35, HUB_R + 34).x} cy={polar(-35, HUB_R + 34).y} r="3.5" fill="#4A9BFF" /><circle cx={polar(145, HUB_R + 34).x} cy={polar(145, HUB_R + 34).y} r="2.5" fill="#F4F7FF" /></g>
    </svg>
  );
});

interface NodeProps { cat: Category; index: number; state: NodeState; selected: boolean; panelId: string; onHover: (id: CategoryId | null) => void; onPick: (id: CategoryId) => void }
const Node = memo(function Node({ cat, index, state, selected, panelId, onHover, onPick }: NodeProps) {
  const p = polar(cat.angle, ORBIT_R); const Icon = ICONS[cat.id];
  return (
    <div className="eco-slot" style={{ left: toPct(p.x), top: toPct(p.y) }}>
      <motion.div variants={pop} custom={index}>
        <div className="eco-counter">
          <button type="button" className="eco-node" data-state={state} data-side={cat.side} aria-pressed={selected} aria-controls={panelId}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') onHover(cat.id); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') onHover(null); }}
            onFocus={() => onHover(cat.id)} onBlur={() => onHover(null)} onClick={() => onPick(cat.id)}>
            <span className="eco-node-icon"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="eco-node-label">{cat.nodeLabel}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
});

export function DairaOpportunityEcosystem({ featured, className = '' }: DairaOpportunityEcosystemProps) {
  const { m, effects } = useMotion(); const enabled = m.enabled && effects.ecosystem;
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null); const stageRef = useRef<HTMLDivElement>(null); const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(rootRef, { amount: 0.15 }); const entered = useInView(rootRef, { once: true, amount: 0.2 });

  const [hovered, setHovered] = useState<CategoryId | null>(null);
  const [selected, setSelected] = useState<CategoryId | null>(null);
  const [autoIdx, setAutoIdx] = useState(0);
  const [engaged, setEngaged] = useState(false); // once the visitor interacts, the idle tour stops for good

  const auto = enabled && !engaged ? CATEGORIES[autoIdx].id : null;
  const focus = resolveFocus(hovered, selected, auto);
  const states = { universities: stateOf('universities', focus), scholarships: stateOf('scholarships', focus), mentorship: stateOf('mentorship', focus), careers: stateOf('careers', focus) } as Record<CategoryId, NodeState>;
  const live = enabled && inView;

  // Idle tour: gently spotlights each category in turn until the visitor takes over. Off for reduced motion and when scrolled away.
  useEffect(() => {
    if (!live || engaged) return;
    const t = setInterval(() => setAutoIdx((i) => nextIndex(i, CATEGORIES.length)), AUTO_MS);
    return () => clearInterval(t);
  }, [live, engaged]);

  // SMIL particles are paused with the rest when the visual is off screen or motion is reduced.
  useEffect(() => { const s = svgRef.current; if (!s) return; try { if (live) s.unpauseAnimations(); else s.pauseAnimations(); } catch { /* older engines: harmless */ } }, [live]);

  const onHover = useCallback((id: CategoryId | null) => { if (id) setEngaged(true); setHovered(id); }, []);
  const onPick = useCallback((id: CategoryId) => { setEngaged(true); setSelected((cur) => (cur === id ? null : id)); }, []);

  /* pointer depth: tilt + parallax on fine pointers only, never on touch and never with reduced motion */
  const px = useMotionValue(0); const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 90, damping: 18, mass: 0.6 }); const sy = useSpring(py, { stiffness: 90, damping: 18, mass: 0.6 });
  const rotateY = useTransform(sx, [-0.5, 0.5], [-5, 5]); const rotateX = useTransform(sy, [-0.5, 0.5], [4, -4]);
  const bgX = useTransform(sx, [-0.5, 0.5], [-10, 10]); const bgY = useTransform(sy, [-0.5, 0.5], [-10, 10]);
  const fgX = useTransform(sx, [-0.5, 0.5], [6, -6]); const fgY = useTransform(sy, [-0.5, 0.5], [6, -6]);
  const gx = useTransform(sx, [-0.5, 0.5], [0, 100]); const gy = useTransform(sy, [-0.5, 0.5], [0, 100]);
  const light = useMotionTemplate`radial-gradient(300px circle at ${gx}% ${gy}%, rgba(74,155,255,0.2), transparent 70%)`;
  const onMove = (e: RPointerEvent) => {
    if (!live || e.pointerType !== 'mouse' || !stageRef.current) return;
    const r = stageRef.current.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5); py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => { px.set(0); py.set(0); };

  const active = focus ? CATEGORIES.find((c) => c.id === focus)! : null;
  const t = enabled ? { duration: 0.28, ease: EASE } : { duration: 0 };

  return (
    <div ref={rootRef} className={`eco ${className}`} data-live={live ? 'true' : 'false'} data-focus={focus ?? 'none'} role="group" aria-label="DAIRA opportunity ecosystem: universities, scholarships, mentorship and career pathways"
      onKeyDown={(e) => { if (e.key === 'Escape') setSelected(null); }}>
      <div className="eco-shell">
        <motion.div ref={stageRef} className="eco-stage" variants={root} initial={enabled ? 'hidden' : false} animate={entered || !enabled ? 'show' : 'hidden'} onPointerMove={onMove} onPointerLeave={onLeave} style={{ rotateX, rotateY, transformPerspective: 1100 }}>
          <motion.div className="eco-layer" style={{ x: bgX, y: bgY }} aria-hidden>
            <div className="eco-atmos" />
            <motion.div className="eco-light" style={{ background: light }} />
            {MOTES.map((mt, i) => <span key={i} className="eco-mote" style={vars({ '--x': mt.x, '--y': mt.y, '--s': mt.s, '--d': mt.d, '--dl': mt.dl })} />)}
          </motion.div>

          <Rings />

          <div className="eco-orbit">
            <Lines states={states} particles={enabled} svgRef={svgRef} />
            {CATEGORIES.map((c, i) => <Node key={c.id} cat={c} index={i} state={states[c.id]} selected={selected === c.id} panelId={panelId} onHover={onHover} onPick={onPick} />)}
          </div>

          <motion.div className="eco-hub" variants={hubIn} data-active={focus ? 'true' : 'false'}>
            {focus && <span key={focus} className="eco-ripple" aria-hidden />}
            <span className="eco-hub-name">DAIRA</span>
            <span className="eco-hub-tag">The Circle of Opportunity</span>
          </motion.div>

          <motion.div className="eco-layer eco-cards" style={{ x: fgX, y: fgY }}>
            {([
              ['tl', 0, <UniversityCard key="u" data={featured?.university} state={states.universities} onHover={onHover} />],
              ['tr', 1, <ScholarshipCard key="s" data={featured?.scholarship} state={states.scholarships} onHover={onHover} />],
              ['br', 2, <MentorCard key="m" data={featured?.mentor} state={states.mentorship} onHover={onHover} />],
              ['bl', 3, <CareerCard key="c" state={states.careers} onHover={onHover} />],
            ] as const).map(([slot, i, card]) => (
              <div key={slot} className="eco-cardslot" data-slot={slot}>
                <motion.div variants={rise} custom={i}><div className={`eco-float eco-float-${i}`}>{card}</div></motion.div>
              </div>
            ))}
          </motion.div>
        </motion.div>

        <div id={panelId} className="eco-panel" aria-live={engaged ? 'polite' : 'off'}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={active?.id ?? 'idle'} initial={enabled ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} exit={enabled ? { opacity: 0, y: -6 } : { opacity: 0 }} transition={t}>
              {active ? (
                <>
                  <div className="eco-panel-head">
                    <span className="eco-panel-icon" aria-hidden>{(() => { const I = ICONS[active.id]; return <I className="h-4 w-4" />; })()}</span>
                    <div className="min-w-0"><h2 className="eco-panel-title">{active.label}</h2><p className="eco-panel-sum">{active.summary}</p></div>
                  </div>
                  <ul className="eco-points">{active.points.map((p) => <li key={p}>{p}</li>)}</ul>
                  <div className="eco-cta-row">{selected === active.id && <Link to={active.href} className="eco-cta">{active.cta}<ArrowRight className="h-4 w-4" aria-hidden /></Link>}</div>
                </>
              ) : <p className="eco-panel-idle">Select a category to explore.</p>}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export default DairaOpportunityEcosystem;
