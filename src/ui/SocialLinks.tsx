import type { CSSProperties, PointerEvent } from 'react';
import { Facebook, Github, Instagram, MessageCircle } from 'lucide-react';
import { useSeoSettings } from '@/lib/seo';
import { socialLinks, type SocialKey } from '@/lib/social';

/** The X logo (lucide has no X icon). Decorative: the link carries the label. */
function XIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" /></svg>;
}
const ICON: Record<SocialKey, (p: { className?: string }) => JSX.Element> = {
  x: XIcon,
  facebook: ({ className }) => <Facebook className={className} aria-hidden />,
  instagram: ({ className }) => <Instagram className={className} aria-hidden />,
  github: ({ className }) => <Github className={className} aria-hidden />,
  whatsapp: ({ className }) => <MessageCircle className={className} aria-hidden />,
};
const BRAND: Record<SocialKey, string> = { x: '#0F1419', facebook: '#1877F2', instagram: 'linear-gradient(45deg, #F9A825, #EE2A7B 55%, #6228D7)', github: '#6E40C9', whatsapp: '#25D366' };

/** Pulls the button a few pixels toward the mouse; goes back on leave. Mouse only. */
function magnet(e: PointerEvent<HTMLAnchorElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget; const r = el.getBoundingClientRect();
  el.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 8}px`); el.style.setProperty('--ty', `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
}
function unmagnet(e: PointerEvent<HTMLAnchorElement>) { e.currentTarget.style.removeProperty('--tx'); e.currentTarget.style.removeProperty('--ty'); }

/** Animated, interactive social buttons from a list of links. Shows nothing when there are none. */
export function SocialRow({ links, tone = 'dark', name = 'DAIRA' }: { links: { key: SocialKey; label: string; url: string }[]; tone?: 'dark' | 'light'; name?: string }) {
  if (links.length === 0) return null;
  return (
    <ul className={'social-row ' + (tone === 'light' ? 'social-light' : 'social-dark')} aria-label="Follow DAIRA">
      {links.map((l, i) => { const Icon = ICON[l.key]; return (
        <li key={l.key}>
          <a href={l.url} target="_blank" rel="noopener noreferrer me" aria-label={`${name} on ${l.label} (opens in a new tab)`} data-label={l.label} className="social-btn" style={{ '--i': i, '--brand': BRAND[l.key] } as CSSProperties} onPointerMove={magnet} onPointerLeave={unmagnet}>
            <Icon className="social-icon h-[18px] w-[18px]" />
          </a>
        </li>); })}
    </ul>
  );
}

/** The site's saved social profiles (set in Manage → SEO → Site settings). */
export default function SocialLinks({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const s = useSeoSettings();
  return <SocialRow links={socialLinks(s)} tone={tone} />;
}
