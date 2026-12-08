import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type BrandSlot = { path: string; alt: string; mime: string; width: number | null; height: number | null };
export type Brand = { site_name?: string; tagline?: string; slots?: Partial<Record<'logo_light' | 'logo_dark' | 'icon' | 'favicon' | 'social' | 'hero', BrandSlot>> };

export const mediaUrl = (path: string) => supabase.storage.from('site-media').getPublicUrl(path).data.publicUrl;

let cache: Promise<Brand> | null = null;
export function resetBrandCache() { cache = null; }
function load(): Promise<Brand> {
  cache ??= Promise.resolve(supabase.rpc('brand_current')).then(({ data }) => (data && typeof data === 'object' && !Array.isArray(data) ? (data as Brand) : {})).catch(() => ({}));
  return cache;
}

function applyFavicon(b: Brand) {
  const f = b.slots?.favicon ?? b.slots?.icon; if (!f) return;
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!el) { el = document.createElement('link'); el.rel = 'icon'; document.head.appendChild(el); }
  el.href = mediaUrl(f.path); if (f.mime) el.type = f.mime;
}

/** The published brand (logos, favicon). Empty until loaded or when nothing is published; callers must have a fallback. */
export function useBrand(): Brand {
  const [b, setB] = useState<Brand>({});
  useEffect(() => { let live = true; void load().then((x) => { if (live) { setB(x); applyFavicon(x); } }); return () => { live = false; }; }, []);
  return b;
}
