import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, Sparkles } from 'lucide-react';
import { cx, useMotionSafe } from '@/ui/primitives';
import CreditCard, { attributionText } from './CreditCard';
import { useCredits } from './useCredits';

/** Public, admin-configured attribution. It renders nothing until an admin has enabled it and added real contributors. */
export default function CreditBox() {
  const cfg = useCredits();
  const { pathname } = useLocation();
  const { reduce } = useMotionSafe();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (cfg) setOpen(cfg.display.default_mode === 'expanded'); }, [cfg]);
  if (!cfg || !cfg.display.enabled) return null;
  const list = cfg.contributors.filter((c) => c.enabled);
  if (list.length === 0) return null;
  const pages = cfg.display.visible_pages;
  if (!pages.includes('*') && !pages.some((p) => pathname.startsWith(p))) return null;

  const pos = cfg.display.placement === 'bottom_left' ? 'left-3 lg:left-[288px]' : 'right-3';
  const footer = cfg.display.placement === 'footer';

  return (
    <aside aria-label="Credits" className={cx(footer ? 'mx-auto mb-24 mt-6 w-full max-w-md px-3 lg:mb-6' : cx('fixed bottom-24 z-20 w-[min(92vw,360px)] lg:bottom-4', pos))}>
      <div className="glass-strong relative overflow-hidden rounded-2xl">
        <span className="credit-border pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden />
        <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gold/25 blur-2xl" aria-hidden />
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="relative flex min-h-[44px] w-full items-center gap-2 px-3.5 py-2.5 text-left">
          <Sparkles className="h-4 w-4 shrink-0 text-gold-dark" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-xs"><span className="text-[var(--muted)]">{cfg.profile.attribution_prefix}</span> <span className="font-semibold">{list.map((c) => c.display_name).join(', ')}</span></span>
          <ChevronUp className={cx('h-4 w-4 transition-transform', open ? 'rotate-180' : '')} aria-hidden />
          <span className="sr-only">{open ? 'Collapse credits' : 'Expand credits'}. {attributionText(cfg)}</span>
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={reduce ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
              <div className="relative border-t border-[var(--glass-border)] p-3.5"><CreditCard cfg={cfg} expanded /></div>
            </motion.div>)}
        </AnimatePresence>
      </div>
    </aside>
  );
}
