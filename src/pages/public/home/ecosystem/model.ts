// Pure data and geometry for the DAIRA Opportunity Ecosystem. No React here, so it is unit-tested in model.test.ts.
// Everything is laid out in a 600 x 600 space that scales to whatever size the component is rendered at.

export const VIEW = 600;
export const CENTER = VIEW / 2;
/** Distance from the hub centre to the middle of each category node. */
export const ORBIT_R = 210;
/** Radius of the central hub. Spokes start just outside it. */
export const HUB_R = 100;

export type CategoryId = 'universities' | 'scholarships' | 'mentorship' | 'careers';
export type NodeSide = 'top' | 'right' | 'bottom' | 'left';
export type CardSlot = 'tl' | 'tr' | 'br' | 'bl';
export type NodeState = 'idle' | 'active' | 'dim';

export interface Category {
  id: CategoryId;
  /** Full name, used in the info panel. */
  label: string;
  /** Name shown on the node. */
  nodeLabel: string;
  /** Angle of the node around the hub, in degrees (-90 = top, 0 = right, 90 = bottom, 180 = left). */
  angle: number;
  side: NodeSide;
  summary: string;
  points: readonly [string, string, string];
  href: string;
  cta: string;
  /** Corner where this category's floating card sits (large screens). */
  slot: CardSlot;
}

export const CATEGORIES: readonly Category[] = [
  { id: 'universities', label: 'Universities', nodeLabel: 'Universities', angle: -90, side: 'top', slot: 'tl', summary: 'Find institutions and programs that fit you.', points: ['University discovery', 'Academic programs', 'Admissions information'], href: '/universities', cta: 'Browse universities' },
  { id: 'scholarships', label: 'Scholarships', nodeLabel: 'Scholarships', angle: 0, side: 'right', slot: 'tr', summary: 'Look for ways to fund your education.', points: ['Merit scholarships', 'Financial assistance', 'Funding opportunities'], href: '/scholarships', cta: 'Browse scholarships' },
  { id: 'mentorship', label: 'Mentorship', nodeLabel: 'Mentorship', angle: 90, side: 'bottom', slot: 'br', summary: 'Learn from people who have walked the path.', points: ['Experienced mentors', 'One-to-one guidance', 'Academic support'], href: '/mentors', cta: 'Meet mentors' },
  { id: 'careers', label: 'Career Pathways', nodeLabel: 'Career Pathways', angle: 180, side: 'left', slot: 'bl', summary: 'Turn your studies into a direction.', points: ['Career exploration', 'Skill development', 'Future planning'], href: '/programs', cta: 'Explore programs' },
];

const round = (n: number) => Math.round(n * 100) / 100;

export interface Point { x: number; y: number }
export const polar = (angleDeg: number, r: number): Point => {
  const a = (angleDeg * Math.PI) / 180;
  return { x: round(CENTER + r * Math.cos(a)), y: round(CENTER + r * Math.sin(a)) };
};
export const toPct = (v: number) => `${round((v / VIEW) * 100)}%`;

/** Straight line from just outside the hub to the node centre. */
export const spokePath = (angleDeg: number): string => {
  const a = polar(angleDeg, HUB_R + 2); const b = polar(angleDeg, ORBIT_R);
  return `M${a.x} ${a.y}L${b.x} ${b.y}`;
};
export const reverseSpokePath = (angleDeg: number): string => {
  const a = polar(angleDeg, ORBIT_R); const b = polar(angleDeg, HUB_R + 2);
  return `M${a.x} ${a.y}L${b.x} ${b.y}`;
};

/** Which element is in the spotlight. Hover beats selection, selection beats the idle auto-tour. */
export const resolveFocus = (hovered: CategoryId | null, selected: CategoryId | null, auto: CategoryId | null): CategoryId | null => hovered ?? selected ?? auto;
export const stateOf = (id: CategoryId, focus: CategoryId | null): NodeState => (focus === null ? 'idle' : focus === id ? 'active' : 'dim');
export const nextIndex = (i: number, n: number) => (n <= 0 ? 0 : (i + 1) % n);

/** Floating particles in the background: fixed values (no randomness) so every render and every visitor sees the same calm scene. */
export const MOTES: ReadonlyArray<{ x: string; y: string; s: string; d: string; dl: string }> = [
  { x: '8%', y: '62%', s: '3px', d: '11s', dl: '-2s' }, { x: '16%', y: '28%', s: '2px', d: '9s', dl: '-5s' },
  { x: '24%', y: '80%', s: '2px', d: '13s', dl: '-8s' }, { x: '33%', y: '14%', s: '3px', d: '12s', dl: '-1s' },
  { x: '41%', y: '90%', s: '2px', d: '10s', dl: '-6s' }, { x: '52%', y: '7%', s: '2px', d: '14s', dl: '-9s' },
  { x: '61%', y: '84%', s: '3px', d: '9s', dl: '-3s' }, { x: '70%', y: '20%', s: '2px', d: '12s', dl: '-7s' },
  { x: '78%', y: '70%', s: '2px', d: '11s', dl: '-4s' }, { x: '86%', y: '38%', s: '3px', d: '13s', dl: '-10s' },
  { x: '92%', y: '86%', s: '2px', d: '10s', dl: '-2s' }, { x: '5%', y: '44%', s: '2px', d: '12s', dl: '-6s' },
];
