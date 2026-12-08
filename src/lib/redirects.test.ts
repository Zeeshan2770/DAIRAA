import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const rules = readFileSync(join(__dirname, '../../public/_redirects'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => { const [from, to, status] = l.split(/\s+/); return { from, to, status }; });

describe('public/_redirects (Netlify)', () => {
  it('has no catch-all that answers 200: unknown addresses would be a Soft 404', () => {
    expect(rules.find((r) => r.from === '/*' && r.status.startsWith('200'))).toBeUndefined();
  });
  it('ends with a real 404 for everything else', () => {
    expect(rules.at(-1)).toEqual({ from: '/*', to: '/404.html', status: '404' });
  });
  it('does not rely on a "/" rewrite: a rewrite never shadows index.html on Netlify, so the home page is written to index.html', () => {
    expect(rules.find((r) => r.from === '/')).toBeUndefined();
  });
  it('serves the app shell for every screen that only exists in the single-page app', () => {
    const shell = new Set(rules.filter((r) => r.to === '/app-shell.html' && r.status === '200').map((r) => r.from));
    for (const p of ['/app/*', '/login', '/login/*', '/register', '/forgot-password', '/reset-password', '/verify', '/sign-out', '/session-expired', '/suspended', '/unauthorized', '/events', '/events/*', '/verify-certificate', '/verify-certificate/*']) expect(shell.has(p), p).toBe(true);
  });
});
