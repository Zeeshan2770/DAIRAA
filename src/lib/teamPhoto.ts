import { sniffMime } from './imageTools';

/** Team photo rules: PNG, JPEG or WebP, at most 5 MB, at least 512 x 512 pixels (the largest size shown on the page is 480) (a minimum, not an exact size). */
export const TEAM_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const TEAM_PHOTO_MIN_SIDE = 512;
const MAX_SIDE = 2000; // saved size: large enough to stay sharp, small enough to load quickly

export function checkTeamPhoto(i: { mime: string | null; size: number; width?: number; height?: number }): string | null {
  if (i.mime !== 'image/png' && i.mime !== 'image/jpeg' && i.mime !== 'image/webp') return 'That is not a PNG, JPEG or WebP photo.';
  if (i.size > TEAM_PHOTO_MAX_BYTES) return 'That photo is larger than 5 MB. Choose a smaller file.';
  if (i.width !== undefined && i.height !== undefined && (i.width < TEAM_PHOTO_MIN_SIDE || i.height < TEAM_PHOTO_MIN_SIDE))
    return `That photo is ${i.width} × ${i.height} pixels. It must be at least ${TEAM_PHOTO_MIN_SIDE} × ${TEAM_PHOTO_MIN_SIDE} pixels (larger is fine).`;
  return null;
}

/** Validates, then crops to a centred square and re-encodes. Re-encoding drops EXIF data such as camera model and location. */
export async function prepareTeamPhoto(file: File): Promise<{ error: string } | { file: File; width: number }> {
  const mime = sniffMime(new Uint8Array(await file.slice(0, 16).arrayBuffer()), '');
  const early = checkTeamPhoto({ mime, size: file.size });
  if (early) return { error: early };
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return { error: 'That photo could not be read. Try saving it again as a JPEG or PNG.' }; }
  const bad = checkTeamPhoto({ mime, size: file.size, width: bmp.width, height: bmp.height });
  if (bad) { bmp.close?.(); return { error: bad }; }
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(side, MAX_SIDE);
  const canvas = document.createElement('canvas'); canvas.width = out; canvas.height = out;
  const ctx = canvas.getContext('2d'); if (!ctx) { bmp.close?.(); return { error: 'Your browser cannot prepare photos.' }; }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close?.();
  for (const [type, ext, q] of [['image/webp', 'webp', 0.92], ['image/jpeg', 'jpg', 0.92]] as const) {
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, type, q));
    if (blob && blob.type === type) {
      if (blob.size > TEAM_PHOTO_MAX_BYTES) return { error: 'That photo is still over 5 MB after preparing it. Choose a smaller file.' };
      return { file: new File([blob], `photo.${ext}`, { type }), width: out };
    }
  }
  return { error: 'Your browser could not prepare that photo.' };
}

/** First step of the team photo flow: check type, size and the real pixel size. The crop itself is chosen in PhotoCropper. */
export async function validateTeamPhotoFile(file: File): Promise<string | null> {
  const mime = sniffMime(new Uint8Array(await file.slice(0, 16).arrayBuffer()), '');
  const early = checkTeamPhoto({ mime, size: file.size });
  if (early) return early;
  try { const b = await createImageBitmap(file); const r = checkTeamPhoto({ mime, size: file.size, width: b.width, height: b.height }); b.close?.(); return r; }
  catch { return 'That photo could not be read. Try saving it again as a JPEG or PNG.'; }
}
