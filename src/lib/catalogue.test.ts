import { describe, expect, it } from 'vitest';
import { breadcrumbLd, faqLd, graphLd, isHttpUrl, libraryFileUrl, linkStatus, sourceLabel } from './catalogue';

describe('catalogue helpers', () => {
  it('never labels a secondary source as official', () => {
    expect(sourceLabel('official')).toMatch(/Official/);
    expect(sourceLabel('news')).toMatch(/confirm/i);
    expect(sourceLabel(undefined)).toMatch(/confirm/i);
  });
  it('unchecked links are shown as not yet checked', () => {
    expect(linkStatus('unchecked').text).toBe('Link not yet checked');
    expect(linkStatus('link_ok', '2026-11-01').text).toContain('2026-11-01');
    expect(linkStatus('link_broken').tone).toBe('warn');
  });
  it('accepts only http(s) URLs', () => {
    expect(isHttpUrl('https://a.org/x')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
  });
  it('builds a download URL only for safe storage paths', () => {
    expect(libraryFileUrl('resources/a.pdf', 'https://x.supabase.co/')).toBe('https://x.supabase.co/storage/v1/object/public/library-files/resources/a.pdf');
    expect(libraryFileUrl('../secret', 'https://x.supabase.co')).toBeNull();
    expect(libraryFileUrl('resources/../x', 'https://x.supabase.co')).toBeNull();
    expect(libraryFileUrl('resources/a.pdf', '')).toBeNull();
    expect(libraryFileUrl(null, 'https://x.supabase.co')).toBeNull();
  });
  it('builds structured data without empty FAQ blocks', () => {
    expect(faqLd([])).toBeNull();
    expect(graphLd(null, breadcrumbLd('https://s.org', [['Home', '/']]))['@graph']).toHaveLength(1);
  });
});
