import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('../index.css');
const html = read('../../index.html');
const tailwind = read('../../tailwind.config.js');

describe('typography system', () => {
  it('uses one self-hosted family with swap and a metric-matched fallback', () => {
    expect(css).toContain("--font-primary: 'Plus Jakarta Sans'");
    expect(css).toMatch(/font-display: swap/);
    expect(css).toContain("'Plus Jakarta Sans Fallback'");
    expect(css).toMatch(/size-adjust:/);
    expect(css).toContain('plus-jakarta-sans-latin-wght-normal.woff2');
  });
  it('makes no third-party font request', () => {
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
  it('has no competing font declaration', () => {
    expect(css).not.toMatch(/font-family:\s*Inter/i);
    expect(tailwind).not.toMatch(/'Inter'/);
    expect(tailwind).toContain("var(--font-primary)");
  });
  it('defines the type scale, weights and leading tokens', () => {
    for (const t of ['--text-xs', '--text-4xl', '--weight-regular', '--weight-bold', '--leading-tight', '--leading-reading', '--size-hero', '--size-page']) expect(css).toContain(t + ':');
    for (const c of ['.t-hero', '.t-page', '.t-section', '.t-card', '.t-meta', '.t-admin-title', '.t-metric', '.prose-reading']) expect(css).toContain(c);
  });
  it('keeps small text at 12px or larger', () => {
    expect(css).toContain('--text-xs: 0.75rem');
    expect(css).not.toMatch(/font-size:\s*(1[01]|[0-9])px/);
  });
});
