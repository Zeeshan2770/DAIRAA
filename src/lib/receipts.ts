// Payment receipts: a screenshot or PDF of the bank / wallet transfer. Pure helpers (tested in receipts.test.ts); the upload UI is ui/ReceiptUpload.tsx.
export const RECEIPT_BUCKET = 'payment-receipts';
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export type ReceiptMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
export const RECEIPT_EXT: Record<ReceiptMime, 'jpg' | 'png' | 'webp' | 'pdf'> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** Looks at the first bytes, not the file name or the type the browser reports. */
export function sniffReceipt(b: Uint8Array): ReceiptMime | null {
  const eq = (o: number, ...v: number[]) => v.every((x, i) => b[o + i] === x);
  if (b.length >= 5 && eq(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf'; // %PDF-
  if (b.length >= 8 && eq(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (b.length >= 3 && eq(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (b.length >= 12 && eq(0, 0x52, 0x49, 0x46, 0x46) && eq(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** <folder>/<uuid>.<ext>. The folder is the payer's user id, or "donations" for visitors who are not signed in (matches the storage policies in migration 0031). */
export function receiptPath(folder: string, mime: ReceiptMime, id: string): string { return `${folder}/${id}.${RECEIPT_EXT[mime]}`; }

export const RECEIPT_PATH_RE = /^(donations|[0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;
export const isReceiptPath = (p: unknown): p is string => typeof p === 'string' && RECEIPT_PATH_RE.test(p);
