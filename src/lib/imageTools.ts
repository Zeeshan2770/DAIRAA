// Pure helpers for the image uploader (tested in imageTools.test.ts). The canvas work itself lives in the component.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml' | 'image/x-icon';
export const MIME_EXT: Record<ImageMime, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/x-icon': 'ico' };

/** Look at the first bytes, not the file name or the type the browser reports. */
export function sniffMime(b: Uint8Array, textHead = ''): ImageMime | null {
  const eq = (o: number, ...v: number[]) => v.every((x, i) => b[o + i] === x);
  if (b.length >= 8 && eq(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (b.length >= 3 && eq(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (b.length >= 12 && eq(0, 0x52, 0x49, 0x46, 0x46) && eq(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (b.length >= 4 && eq(0, 0x00, 0x00, 0x01, 0x00)) return 'image/x-icon';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(textHead)) return 'image/svg+xml';
  return null;
}

export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: 1, h: 1 };
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

export function rotatedSize(w: number, h: number, quarterTurns: number): { w: number; h: number } {
  return Math.abs(quarterTurns) % 2 === 1 ? { w: h, h: w } : { w, h };
}

/** The crop window inside the (already rotated) source. aspect = width/height or null for the whole image.
 *  zoom >= 1 narrows the window; ox/oy in [-1, 1] move it within the free space. */
export function cropRect(srcW: number, srcH: number, aspect: number | null, zoom = 1, ox = 0, oy = 0): { sx: number; sy: number; sw: number; sh: number } {
  let bw = srcW, bh = srcH;
  if (aspect && aspect > 0) { if (srcW / srcH > aspect) bw = srcH * aspect; else bh = srcW / aspect; }
  const z = Math.max(1, zoom);
  const sw = Math.max(1, Math.round(bw / z)), sh = Math.max(1, Math.round(bh / z));
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const sx = Math.round((srcW - sw) / 2 + clamp(ox) * ((srcW - sw) / 2));
  const sy = Math.round((srcH - sh) / 2 + clamp(oy) * ((srcH - sh) / 2));
  return { sx: Math.max(0, Math.min(srcW - sw, sx)), sy: Math.max(0, Math.min(srcH - sh, sy)), sw, sh };
}

export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s.-]/g, '').replace(/\.[a-z0-9]+$/, '').trim().replace(/[\s_.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'file';

/** Storage path inside the site-media bucket. A random suffix means a new upload never overwrites an old one. */
export function makePath(area: 'brand' | 'media', name: string, mime: ImageMime, rand: string): string {
  return `${area}/${slug(name)}-${rand.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 10)}.${MIME_EXT[mime]}`;
}

export function formatBytes(n: number): string { return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`; }
