import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';
import { Award, Compass, GraduationCap, Users, type LucideIcon } from 'lucide-react';
import { useBrand, mediaUrl } from '@/lib/brand';
import { useMotion } from '@/ui/motion';
import './hero-portrait.css';

const CHIPS: { label: string; to: string; Icon: LucideIcon; cls: string }[] = [
  { label: 'Universities', to: '/universities', Icon: GraduationCap, cls: 'hp-chip-1' },
  { label: 'Scholarships', to: '/scholarships', Icon: Award, cls: 'hp-chip-2' },
  { label: 'Mentors', to: '/mentors', Icon: Users, cls: 'hp-chip-3' },
  { label: 'Programmes', to: '/programs', Icon: Compass, cls: 'hp-chip-4' },
];

/** The portrait frame: shows the photo set in Admin → Brand Studio → "Hero portrait", or a designed placeholder until one is published. */
export function HeroPortrait() {
  const photo = useBrand().slots?.hero;
  const { m, effects } = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(useMotionValue(0), { stiffness: 140, damping: 16 });
  const ry = useSpring(useMotionValue(0), { stiffness: 140, damping: 16 });
  const gx = useMotionValue(50); const gy = useMotionValue(30);
  const glare = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,.28), transparent 55%)`;

  const move = (e: React.PointerEvent) => {
    if (!m.enabled || !effects.tilt || e.pointerType !== 'mouse' || !ref.current) return;
    const r = ref.current.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    ry.set((x - 0.5) * 14); rx.set((0.5 - y) * 12); gx.set(x * 100); gy.set(y * 100);
  };
  const leave = () => { rx.set(0); ry.set(0); gx.set(50); gy.set(30); };

  return (
    <div className="hp mx-auto w-full max-w-md" onPointerMove={move} onPointerLeave={leave}>
      <div className="hp-aura" aria-hidden />
      <div className="hp-ring hp-ring-a" aria-hidden /><div className="hp-ring hp-ring-b" aria-hidden />
      <motion.div ref={ref} className="hp-frame" style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}>
        {photo ? (
          <img src={mediaUrl(photo.path)} alt={photo.alt || ''} width={photo.width ?? undefined} height={photo.height ?? undefined} className="hp-img" fetchPriority="high" />
        ) : (
          <div className="hp-placeholder" role="img" aria-label="Portrait placeholder">
            <svg viewBox="0 0 200 250" className="hp-sil" aria-hidden>
              <defs><linearGradient id="hpg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8FC2FF" /><stop offset="1" stopColor="#2463B5" /></linearGradient></defs>
              <circle cx="100" cy="88" r="42" fill="url(#hpg)" opacity=".9" />
              <path d="M22 250c0-52 34-86 78-86s78 34 78 86z" fill="url(#hpg)" opacity=".75" />
            </svg>
            <p className="hp-ph-title">Your portrait goes here</p>
            <p className="hp-ph-sub">Admin → Brand Studio → Homepage portrait</p>
          </div>
        )}
        <motion.span className="hp-glare" style={{ background: glare }} aria-hidden />
        <div className="hp-caption"><span className="hp-dot" aria-hidden />DAIRA · The Circle of Opportunity</div>
      </motion.div>
      {CHIPS.map(({ label, to, Icon, cls }) => (
        <Link key={label} to={to} className={`hp-chip ${cls}`}><Icon className="h-4 w-4" aria-hidden />{label}</Link>
      ))}
    </div>
  );
}

/** Its own homepage section, so the hero keeps its animation. Left: the portrait. Right: a short, editable-in-code introduction. */
export function PortraitSection() {
  return (
    <section aria-labelledby="portrait-h" className="py-16 lg:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-2">
        <HeroPortrait />
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">The face behind DAIRA</p>
          <h2 id="portrait-h" className="mt-3 text-3xl font-bold text-[var(--heading)] sm:text-4xl">Built to open doors for students.</h2>
          <p className="mt-4 max-w-xl text-lg text-[var(--muted)]">DAIRA exists so that talent is never held back by a lack of information, guidance or connections. Every university, scholarship and mentor here is part of one circle of opportunity.</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link to="/about" className="btn-primary">Our story</Link><Link to="/mentors" className="btn-ghost">Meet the mentors</Link></div>
        </div>
      </div>
    </section>
  );
}
