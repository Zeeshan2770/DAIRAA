import { describe, expect, it } from 'vitest';
import { blocksToHtml, parseBlocks } from './mdlite.mjs';
import sql from '../../supabase/content/daira_articles_batch02.sql?raw';

const bodies = [...sql.matchAll(/\$daira_body\$([\s\S]*?)\$daira_body\$/g)].map((m) => m[1]);
const slugs = [...sql.matchAll(/values \(\n {2}'([a-z0-9-]+)'/g)].map((m) => m[1]);

describe('batch 02 articles (generated SQL)', () => {
  it('contains Articles 12 to 40 with unique slugs, all imported as drafts', () => {
    expect(bodies).toHaveLength(29);
    expect(new Set(slugs).size).toBe(29);
    expect((sql.match(/'', 'draft'/g) ?? []).length).toBe(29);
    expect((sql.match(/on conflict \(slug\) do nothing/g) ?? []).length).toBe(29);
  });
  it('does not invent authors or dates', () => {
    expect(sql).not.toMatch(/published_at|author_name\s*=\s*'[^']/);
  });
  it('every body renders through the safe renderer: real headings, no leaked markdown, no raw HTML', () => {
    for (const b of bodies) {
      const blocks = parseBlocks(b);
      expect(blocks.some((x) => x.k === 'h' && x.level === 2)).toBe(true);
      const html = blocksToHtml(blocks);
      expect(html).not.toMatch(/<script|onerror=|javascript:/i);
      expect(html).not.toMatch(/\|---/);
      expect(html).not.toMatch(/\*\*Q\d/); // FAQ questions are bold inline, not literal asterisks
    }
  });
  it('comparison tables become table blocks', () => {
    const withTables = bodies.filter((b) => b.includes('|---'));
    expect(withTables.length).toBeGreaterThanOrEqual(3);
    for (const b of withTables) expect(parseBlocks(b).some((x) => x.k === 'table')).toBe(true);
  });
  it('keeps the real official reference links', () => {
    expect(sql).toContain('https://satsuite.collegeboard.org/sat');
    expect(sql).toContain('https://www.hec.gov.pk/');
  });
});
