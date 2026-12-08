import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Logo, GlassCard, useMotionSafe } from '@/ui/primitives';

const MESSAGES = [
  { h: 'Every circle starts with one invitation.', b: 'Scholarships, mentors and programmes, gathered in one place and open to everyone.' },
  { h: 'Potential travels further together.', b: 'Learn alongside a community that shares what it knows.' },
  { h: 'Opportunity should never depend on where you were born.', b: 'DAIRA connects students to the doors that matter.' },
];

function Geometry() {
  return (
    <svg className="drift pointer-events-none absolute inset-0 h-full w-full opacity-[0.16]" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {[120, 200, 290, 390].map((r, i) => <circle key={r} cx="300" cy="420" r={r} fill="none" stroke="#649BE8" strokeWidth={i === 1 ? 1.5 : 0.8} />)}
      <circle cx="300" cy="300" r="7" fill="#649BE8" /><circle cx="470" cy="470" r="5" fill="#D8E8FF" /><circle cx="170" cy="520" r="5" fill="#D8E8FF" />
    </svg>
  );
}

export default function AuthLayout({ children, title, subtitle, badge, message }: { children: ReactNode; title: string; subtitle?: string; badge?: ReactNode; message?: { h: string; b: string } }) {
  const [i, setI] = useState(0);
  const MSGS = message ? [message] : MESSAGES;
  const { reduce } = useMotionSafe();
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setI((n) => (n + 1) % MSGS.length), 6500);
    return () => clearInterval(id);
  }, [reduce, MSGS.length]);

  return (
    <div className="ambient grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-forest p-12 text-ivory lg:flex lg:flex-col lg:justify-between">
        <Geometry />
        <div className="relative"><Logo light /></div>
        <div className="relative max-w-md">
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -10 }} transition={{ duration: 0.45 }} aria-live="polite">
              <h2 className="text-4xl leading-tight">{MSGS[i].h}</h2>
              <p className="mt-4 text-sage/90">{MSGS[i].b}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-8 flex gap-2" aria-hidden>
            {MSGS.length > 1 && MSGS.map((_, n) => <span key={n} className={`h-1 rounded-full transition-all ${n === i ? 'w-8 bg-gold' : 'w-3 bg-sage/40'}`} />)}
          </div>
        </div>
        <p className="relative text-sm text-sage/80">DAIRA — The Circle of Opportunity. Connecting Potential. Creating Possibilities.</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden"><Logo /></div>
          <motion.div initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.4, ease: 'easeOut' }}>
            <GlassCard strong className="p-6 sm:p-8">
              {badge && <div className="mb-3">{badge}</div>}
              <h1 className="text-3xl">{title}</h1>
              {subtitle && <p className="mt-1.5 text-sm text-[var(--muted)]">{subtitle}</p>}
              <div className="mt-6">{children}</div>
            </GlassCard>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
