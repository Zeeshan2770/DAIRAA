import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { validateExternalLink } from '@/lib/meetingUrl';
import { CATEGORY_LABEL, type CreditConfig } from './useCredits';

/** Safe external link: validated, new tab, no opener/referrer leakage. Invalid links are simply not rendered. */
function Ext({ href, children }: { href: string | null | undefined; children: React.ReactNode }) {
  const r = href ? validateExternalLink(href) : null;
  if (!r?.ok) return null;
  return <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-forest hover:bg-black/5">{children}<ExternalLink className="h-3 w-3" aria-hidden /></a>;
}

export function attributionText(cfg: CreditConfig) {
  const names = cfg.contributors.filter((c) => c.enabled).map((c) => c.display_name).join(', ');
  return `${cfg.profile.attribution_prefix} ${names}${cfg.profile.copyright_text ? ` — ${cfg.profile.copyright_text}` : ''}`.trim();
}

export default function CreditCard({ cfg, expanded }: { cfg: CreditConfig; expanded: boolean }) {
  const [copied, setCopied] = useState(false);
  const list = cfg.contributors.filter((c) => c.enabled);
  async function copy() {
    try { await navigator.clipboard.writeText(attributionText(cfg)); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard unavailable */ }
  }
  return (
    <div className="grid gap-3">
      {expanded && cfg.profile.project_description && <p className="text-sm text-[var(--muted)]">{cfg.profile.project_description}</p>}
      <ul className="grid gap-3">
        {list.map((c) => (
          <li key={c.id} className="flex gap-3">
            {c.avatar_url && /^https:\/\//.test(c.avatar_url)
              ? <img src={c.avatar_url} alt="" loading="lazy" decoding="async" width={44} height={44} className="h-11 w-11 shrink-0 rounded-full object-cover" />
              : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-forest font-semibold text-ivory">{c.display_name[0]?.toUpperCase()}</span>}
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-tight">{c.display_name}</p>
              {c.headline && <p className="text-xs text-[var(--muted)]">{c.headline}</p>}
              {expanded && c.credit_contributions.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-1.5">{c.credit_contributions.map((k) => <li key={k.id} title={k.description ?? undefined} className="rounded-full bg-sage px-2.5 py-0.5 text-xs font-medium text-forest">{CATEGORY_LABEL[k.category] ?? k.category}</li>)}</ul>}
              {expanded && <div className="-ml-2 mt-1 flex flex-wrap"><Ext href={c.profile_url}>Profile</Ext><Ext href={c.portfolio_url}>Portfolio</Ext><Ext href={c.website_url}>Website</Ext>{c.social_links.map((s, i) => <Ext key={i} href={s.url}>{s.label}</Ext>)}</div>}
            </div>
          </li>))}
      </ul>
      {expanded && (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--glass-border)] pt-2">
          <p className="text-xs text-[var(--muted)]">{cfg.profile.copyright_text}</p>
          <button onClick={copy} className="flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest hover:bg-black/5" aria-live="polite">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy attribution'}</button>
        </div>)}
    </div>
  );
}
