import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Award, BadgeCheck, Compass, GraduationCap, MapPin, Users } from 'lucide-react';
import type { CategoryId, NodeState } from './model';

/** Real records, when the homepage has them. Anything missing falls back to a card labelled "Example". */
export interface EcosystemFeatured {
  university?: { name: string; place?: string; status?: string; programCount?: number; href?: string } | null;
  scholarship?: { name: string; org?: string; category?: string; href?: string } | null;
  mentor?: { name: string; headline?: string; photoUrl?: string | null; photoAlt?: string; href?: string } | null;
}

interface ShellProps { id: CategoryId; state: NodeState; href?: string; children: ReactNode; onHover: (id: CategoryId | null) => void }

/** A card is a link only when it points at a real record; example cards are plain, so nothing decorative looks clickable. */
function Shell({ id, state, href, children, onHover }: ShellProps) {
  const common = {
    className: 'eco-card', 'data-state': state, 'data-link': href ? 'true' : 'false',
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') onHover(id); },
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') onHover(null); },
  };
  return href ? <Link to={href} {...common}>{children}</Link> : <div {...common}>{children}</div>;
}

const Kind = ({ icon, label, tag }: { icon: ReactNode; label: string; tag: ReactNode }) => (
  <span className="eco-card-head"><span className="eco-card-kind">{icon}{label}</span>{tag}</span>
);
const Example = () => <span className="eco-chip" title="Illustrative example, not a real listing">Example</span>;

export interface CardCommon { state: NodeState; onHover: (id: CategoryId | null) => void }

export function UniversityCard({ data, state, onHover }: CardCommon & { data?: EcosystemFeatured['university'] }) {
  const real = !!data;
  return (
    <Shell id="universities" state={state} href={data?.href} onHover={onHover}>
      <Kind icon={<GraduationCap className="h-4 w-4" aria-hidden />} label="University" tag={real ? (data.status ? <span className="eco-chip eco-chip-live"><i aria-hidden />{data.status}</span> : null) : <Example />} />
      <span className="eco-card-title">{real ? data.name : 'Example University'}</span>
      <span className="eco-card-meta"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />{real ? data.place || 'Pakistan' : 'City, Province'}</span>
      <span className="eco-card-meta eco-card-sub">{real ? (data.programCount ? `${data.programCount} programs listed` : 'Programs and admissions') : 'Computer Science · Business'}</span>
    </Shell>
  );
}

export function ScholarshipCard({ data, state, onHover }: CardCommon & { data?: EcosystemFeatured['scholarship'] }) {
  const real = !!data;
  return (
    <Shell id="scholarships" state={state} href={data?.href} onHover={onHover}>
      <Kind icon={<Award className="h-4 w-4" aria-hidden />} label="Scholarship" tag={real ? null : <Example />} />
      <span className="eco-card-title">{real ? data.name : 'Merit Scholarship'}</span>
      <span className="eco-card-meta">{real ? data.org || '' : 'Funding organization'}</span>
      <span className="eco-card-meta eco-card-sub">{real ? data.category || 'Funding opportunity' : 'Merit-based funding'}</span>
    </Shell>
  );
}

export function MentorCard({ data, state, onHover }: CardCommon & { data?: EcosystemFeatured['mentor'] }) {
  const real = !!data;
  return (
    <Shell id="mentorship" state={state} href={data?.href} onHover={onHover}>
      <Kind icon={<Users className="h-4 w-4" aria-hidden />} label="Mentor" tag={real ? null : <Example />} />
      <span className="eco-card-person">
        {real && data.photoUrl ? <img src={data.photoUrl} alt={data.photoAlt || ''} loading="lazy" className="eco-avatar" /> : <span className="eco-avatar eco-avatar-ph" aria-hidden><Users className="h-4 w-4" /></span>}
        <span className="min-w-0"><span className="eco-card-title eco-clamp1">{real ? data.name : 'Mentor name'}</span><span className="eco-card-meta eco-clamp1">{real ? data.headline || '' : 'Academic background'}</span></span>
      </span>
      <span className="eco-card-meta eco-card-sub"><BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />{real ? 'Verified mentor' : 'Mentors are verified'}</span>
    </Shell>
  );
}

/** Career pathways have no live record on the homepage, so this card is always an example. */
export function CareerCard({ state, onHover }: CardCommon) {
  return (
    <Shell id="careers" state={state} onHover={onHover}>
      <Kind icon={<Compass className="h-4 w-4" aria-hidden />} label="Career" tag={<Example />} />
      <span className="eco-card-title">Technology &amp; Computing</span>
      <span className="eco-card-meta">Skills to build</span>
      <span className="eco-card-meta eco-card-sub">Problem solving · Communication</span>
    </Shell>
  );
}
