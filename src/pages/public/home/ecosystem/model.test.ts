import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CATEGORIES, HUB_R, MOTES, ORBIT_R, nextIndex, polar, resolveFocus, spokePath, stateOf, toPct } from './model';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('ecosystem model', () => {
  it('has the four categories, once each, with three points and a real internal link', () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual(['universities', 'scholarships', 'mentorship', 'careers']);
    for (const c of CATEGORIES) { expect(c.points).toHaveLength(3); expect(c.href).toMatch(/^\/[a-z]/); }
    expect(new Set(CATEGORIES.map((c) => c.slot)).size).toBe(4);
  });
  it('places nodes at the four compass points of the orbit', () => {
    const at = Object.fromEntries(CATEGORIES.map((c) => [c.id, polar(c.angle, ORBIT_R)]));
    expect(at.universities).toEqual({ x: 300, y: 300 - ORBIT_R });
    expect(at.scholarships).toEqual({ x: 300 + ORBIT_R, y: 300 });
    expect(at.mentorship).toEqual({ x: 300, y: 300 + ORBIT_R });
    expect(at.careers).toEqual({ x: 300 - ORBIT_R, y: 300 });
    expect(toPct(300)).toBe('50%');
  });
  it('draws each spoke from outside the hub to the node', () => {
    expect(spokePath(0)).toBe(`M${300 + HUB_R + 2} 300L${300 + ORBIT_R} 300`);
  });
  it('lets hover beat selection and selection beat the idle tour', () => {
    expect(resolveFocus('careers', 'mentorship', 'universities')).toBe('careers');
    expect(resolveFocus(null, 'mentorship', 'universities')).toBe('mentorship');
    expect(resolveFocus(null, null, 'universities')).toBe('universities');
    expect(resolveFocus(null, null, null)).toBeNull();
  });
  it('marks the focused item active and the rest dim, or all idle with no focus', () => {
    expect(stateOf('careers', null)).toBe('idle');
    expect(stateOf('careers', 'careers')).toBe('active');
    expect(stateOf('careers', 'mentorship')).toBe('dim');
  });
  it('wraps the idle tour around', () => { expect(nextIndex(3, 4)).toBe(0); expect(nextIndex(0, 4)).toBe(1); });
  it('uses fixed particle positions (no randomness)', () => { expect(MOTES.length).toBeGreaterThan(6); });
});

describe('ecosystem component source', () => {
  const comp = read('./DairaOpportunityEcosystem.tsx'); const cards = read('./EcoCards.tsx'); const css = read('./ecosystem.css');
  it('never uses Math.random or browser storage', () => { for (const f of [comp, cards]) { expect(f).not.toMatch(/Math\.random|localStorage|sessionStorage/); } });
  it('labels every placeholder card as an example and never links it', () => {
    expect(cards.match(/Example/g)!.length).toBeGreaterThanOrEqual(4);
    expect(cards).toMatch(/href \? <Link/);
  });
  it('honours the site motion setting and keeps small text at 12px or larger', () => {
    expect(comp).toContain('useMotion');
    expect(css).toContain("html[data-motion='on']");
    expect(css).toContain('prefers-reduced-motion');
    expect(css).not.toMatch(/font-size:\s*(1[01]|[0-9])px/);
  });
});
