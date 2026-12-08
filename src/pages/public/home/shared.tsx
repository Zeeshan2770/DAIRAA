import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useMotion } from '@/ui/motion';

/** Fade/slide in once when a block scrolls into view. Without motion (reduced-motion or off) content is simply there. */
export function InView({ children, className = '', delay = 0, as: Tag = 'div' }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'section' | 'li' | 'article' }) {
  const { m } = useMotion(); const ref = useRef<HTMLElement | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!m.enabled || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el); return () => io.disconnect();
  }, [m.enabled]);
  const T = Tag as 'div';
  return <T ref={ref as React.RefObject<HTMLDivElement>} className={`${m.enabled ? 'reveal' : ''} ${seen ? 'reveal-in' : ''} ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>{children}</T>;
}

export function SectionHead({ id, eyebrow, title, lead, center }: { id: string; eyebrow?: string; title: string; lead?: string; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}>
      {eyebrow && <p className="t-label text-accent">{eyebrow}</p>}
      <h2 id={id} className="t-section mt-2 text-[var(--heading)]">{title}</h2>
      {lead && <p className="mt-3 text-lg text-[var(--muted)]">{lead}</p>}
    </div>
  );
}

export type SpotUni = { slug: string; name: string; city: string | null; province: string | null; sector: string | null; programs_public: number; deadline_status: string | null };
export type SpotSch = { name: string; kind: string | null; eligibility: string | null; amount_text: string | null; deadline_text: string | null; open_status: string; source_type: string; university_slug: string; university_name: string };
export type Spotlight = { universities: SpotUni[]; scholarships: SpotSch[] };

/** One live read of the homepage spotlight; the sections show plain empty states when nothing is published. */
export function useSpotlight() {
  const [s, setS] = useState<{ data: Spotlight | null; loading: boolean }>({ data: null, loading: true });
  useEffect(() => {
    let off = false;
    void (async () => { try { const { data, error } = await supabase.rpc('public_home_spotlight'); if (!off) setS({ data: error ? null : (data as Spotlight), loading: false }); } catch { if (!off) setS({ data: null, loading: false }); } })();
    return () => { off = true; };
  }, []);
  return s;
}
