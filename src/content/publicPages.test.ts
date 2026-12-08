import { describe, expect, it } from 'vitest';
import pages from './publicPages.json';

type Page = { title: string; description: string; h1: string; lead: string; sections: { h2: string; body?: string[]; bullets?: string[] }[] };
const P = pages as unknown as Record<string, Page>;

describe('public pages content', () => {
  it('has the legal pages the footer links to, with real sections', () => {
    for (const k of ['/privacy', '/terms']) { expect(P[k], k).toBeTruthy(); expect(P[k].sections.length).toBeGreaterThanOrEqual(5); }
  });
  it('flags the legal drafts as needing legal review', () => { for (const k of ['/privacy', '/terms']) expect(P[k].lead).toMatch(/not been reviewed by a lawyer/i); });
  it('contains no placeholder text and no unfilled brackets', () => {
    const all = JSON.stringify(P);
    expect(all).not.toMatch(/lorem ipsum|TODO|TBD|\[[A-Z][^\]]*\]/);
  });
  it('keeps titles and descriptions search-friendly', () => {
    for (const [k, v] of Object.entries(P)) { expect(v.title.length, k).toBeLessThanOrEqual(70); expect(v.description.length, k).toBeGreaterThan(40); expect(v.description.length, k).toBeLessThanOrEqual(200); }
  });
  it('makes no promise of self-service deletion', () => { expect(JSON.stringify(P['/privacy'])).not.toMatch(/delete (it|your (data|account)) (at any time|from your profile)/i); });
});
