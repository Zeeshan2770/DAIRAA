import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Github, Globe, Instagram, Linkedin, Facebook, Youtube, Link2, Music2, Palette, BookOpen, MapPin, Building2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { platformLabel } from '@/lib/profileLinks';
import { useProfilePhoto } from '@/lib/profilePhoto';
import { Avatar } from '@/dashboards/ui';
import { Banner, GlassCard } from '@/ui/primitives';

export type MemberCardData = {
  id: string; full_name: string; role: string; headline: string | null; bio: string | null; city: string | null; country: string | null;
  institution: string | null; skills: string[]; photo_path: string | null; visibility: 'private' | 'members'; links: { platform: string; url: string }[];
};

const ICONS: Record<string, typeof Globe> = { linkedin: Linkedin, github: Github, x: Link2, instagram: Instagram, facebook: Facebook, youtube: Youtube, tiktok: Music2, behance: Palette, medium: BookOpen, website: Globe };

/** A row of link buttons; each opens in a new tab with no referrer or opener. */
export function SocialLinks({ links }: { links: { platform: string; url: string }[] }) {
  if (!links?.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Links">
      {links.map((l) => {
        const Icon = ICONS[l.platform] ?? Globe;
        return (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-medium hover:bg-black/5">
              <Icon className="h-4 w-4" aria-hidden />{platformLabel(l.platform)}<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Presentational card: used for the live preview on the profile page and for other members' cards. */
export function MemberCardView({ card, photoUrl }: { card: MemberCardData; photoUrl?: string | null }) {
  const own = useProfilePhoto(photoUrl === undefined ? card.photo_path : null);
  const src = photoUrl === undefined ? own : photoUrl;
  const skills = card.skills ?? []; const links = card.links ?? [];
  const place = [card.city, card.country].filter(Boolean).join(', ');
  return (
    <GlassCard strong className="grid gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={card.full_name || '?'} src={src} size={84} />
        <div className="min-w-0">
          <h2 className="break-words text-2xl">{card.full_name || 'Your name'}</h2>
          <p className="text-sm capitalize text-[var(--muted)]">{card.role}</p>
          {card.headline && <p className="mt-1 text-[var(--heading)]">{card.headline}</p>}
        </div>
      </div>
      {(place || card.institution) && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--muted)]">
          {place && <li className="flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden />{place}</li>}
          {card.institution && <li className="flex items-center gap-1.5"><Building2 className="h-4 w-4" aria-hidden />{card.institution}</li>}
        </ul>
      )}
      {card.bio && <p className="whitespace-pre-line break-words text-sm leading-relaxed">{card.bio}</p>}
      {skills.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Skills">
          {skills.map((s) => <li key={s} className="rounded-full bg-[var(--bg-2)] px-3 py-1 text-xs font-medium text-[var(--heading)]">{s}</li>)}
        </ul>
      )}
      <SocialLinks links={links} />
    </GlassCard>
  );
}

/** /app/members/:id — another member's card, only when they chose to share it. */
export default function MemberCard() {
  const { id } = useParams();
  const { session } = useAuth();
  const [state, setState] = useState<{ loading: boolean; card: MemberCardData | null; error: boolean }>({ loading: true, card: null, error: false });
  useEffect(() => {
    let alive = true;
    setState({ loading: true, card: null, error: false });
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { setState({ loading: false, card: null, error: false }); return; }
    void supabase.rpc('get_member_card', { p_user: id }).then(({ data, error }) => { if (alive) setState({ loading: false, card: data && !Array.isArray(data) && typeof data === 'object' ? (data as MemberCardData) : null, error: !!error }); });
    return () => { alive = false; };
  }, [id]);
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <h1 className="text-3xl">Member profile</h1>
      {state.loading ? <p role="status" className="text-sm text-[var(--muted)]">Loading…</p>
        : state.error ? <Banner kind="error">This profile could not be loaded. Please try again.</Banner>
        : state.card ? <MemberCardView card={state.card} />
        : <Banner kind="info">This profile is private or does not exist. Members choose whether to share their profile.</Banner>}
      {state.card && session?.user.id === state.card.id && <Link to="/app/profile" className="w-fit text-sm font-medium text-forest hover:underline">Edit your profile →</Link>}
    </div>
  );
}
