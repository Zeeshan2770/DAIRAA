import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type SeoSettings = { site_name: string; site_url: string | null; default_description: string | null; default_og_image: string | null; logo_url: string | null; organization_name: string | null; twitter_handle: string | null; facebook_url?: string | null; instagram_url?: string | null; github_url?: string | null; whatsapp_url?: string | null };
export type SeoPage = { path: string; title: string | null; description: string | null; og_image: string | null; canonical_path: string | null; noindex: boolean; json_ld: Record<string, unknown> | null; updated_at?: string };
export type SeoInput = { path: string; title: string; description: string; noindex?: boolean; jsonLd?: Record<string, unknown> | null };

let cache: Promise<{ settings: SeoSettings | null; pages: SeoPage[] }> | null = null;
function load() {
  cache ??= Promise.all([supabase.from('seo_settings').select('*').maybeSingle(), supabase.from('seo_pages').select('path,title,description,og_image,canonical_path,noindex,json_ld')])
    .then(([s, p]) => ({ settings: (s.data as SeoSettings | null) ?? null, pages: (p.data as SeoPage[] | null) ?? [] }))
    .catch(() => ({ settings: null, pages: [] }));
  return cache;
}
export function resetSeoCache() { cache = null; }

/** The saved site-wide search/social settings (null until loaded or if none). Shared with useSeo, so it costs no extra request. */
export function useSeoSettings(): SeoSettings | null {
  const [s, setS] = useState<SeoSettings | null>(null);
  useEffect(() => { let live = true; void load().then((x) => { if (live) setS(x.settings); }); return () => { live = false; }; }, []);
  return s;
}

function setMeta(attr: 'name' | 'property', key: string, value: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!value) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', value);
}

/** Keeps the document head right while people move around. Search engines read the static HTML written at build time. */
export function useSeo(input: SeoInput) {
  useEffect(() => {
    let live = true;
    void load().then(({ settings, pages }) => {
      if (!live) return;
      const o = pages.find((p) => p.path === input.path);
      const title = o?.title || input.title; const desc = o?.description || input.description || settings?.default_description || '';
      const noindex = input.noindex || !!o?.noindex; const base = settings?.site_url ?? '';
      document.title = title;
      setMeta('name', 'description', desc);
      setMeta('name', 'robots', noindex ? 'noindex, nofollow' : null);
      setMeta('property', 'og:title', title); setMeta('property', 'og:description', desc); setMeta('property', 'og:type', 'website'); setMeta('property', 'og:site_name', settings?.site_name ?? 'DAIRA');
      setMeta('property', 'og:image', o?.og_image || settings?.default_og_image || null);
      setMeta('name', 'twitter:card', (o?.og_image || settings?.default_og_image) ? 'summary_large_image' : 'summary');
      let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      const canon = base && !noindex ? base + (o?.canonical_path || input.path) : null;
      if (!canon) link?.remove(); else { if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); } link.href = canon; }
      document.head.querySelector('script[data-seo-ld]')?.remove();
      const ld = o?.json_ld ?? input.jsonLd ?? null;
      if (ld) { const s = document.createElement('script'); s.type = 'application/ld+json'; s.setAttribute('data-seo-ld', ''); s.textContent = JSON.stringify(ld).replace(/</g, '\\u003c'); document.head.appendChild(s); }
    });
    return () => { live = false; };
  }, [input.path, input.title, input.description, input.noindex, input.jsonLd ? JSON.stringify(input.jsonLd) : '']);
}

/** Pages behind sign-in are never indexed. */
export function PrivateSeo({ title }: { title: string }) { useSeo({ path: '/app', title, description: '', noindex: true }); return null; }
