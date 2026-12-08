import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export const PHOTO_BUCKET = 'profile-photos';
const SIZE = 512;

/** Crops to a square and re-encodes in the browser. Re-encoding drops camera metadata such as location. */
export async function squarePhoto(file: File): Promise<{ blob: Blob; ext: 'jpg' | 'webp' }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP picture.');
  if (file.size > 12 * 1024 * 1024) throw new Error('That picture is too large. Choose one under 12 MB.');
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be read.'); });
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas'); canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Your browser cannot prepare pictures.');
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bmp.close?.();
  for (const [type, ext] of [['image/webp', 'webp'], ['image/jpeg', 'jpg']] as const) {
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, type, 0.85));
    if (blob && blob.type === type) { if (blob.size > 2 * 1024 * 1024) throw new Error('That picture is still too large after resizing.'); return { blob, ext }; }
  }
  throw new Error('Your browser could not prepare that picture.');
}

export async function uploadProfilePhoto(userId: string, file: File, previousPath: string | null) {
  const { blob, ext } = await squarePhoto(file);
  const path = `${userId}/${Date.now()}.${ext}`;
  const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) throw new Error('The photo could not be uploaded. Please try again.');
  const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId);
  if (error) { await supabase.storage.from(PHOTO_BUCKET).remove([path]); throw new Error('The photo could not be saved. Please try again.'); }
  if (previousPath && previousPath !== path) void supabase.storage.from(PHOTO_BUCKET).remove([previousPath]);
  return path;
}

export async function removeProfilePhoto(userId: string, path: string) {
  const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId);
  if (error) throw new Error('The photo could not be removed. Please try again.');
  void supabase.storage.from(PHOTO_BUCKET).remove([path]);
}

/** Short-lived address for a private photo. Returns null while loading or if the viewer may not see it. */
export function useProfilePhoto(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true; setUrl(null);
    if (!path) return;
    void supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600).then(({ data }) => { if (alive) setUrl(data?.signedUrl ?? null); });
    return () => { alive = false; };
  }, [path]);
  return url;
}
