// Pure helpers for the vault edge function (unit-tested from src/lib/vault.test.ts).
// Format of a stored secret:  v1.<iv, base64url>.<ciphertext+tag, base64url>   (AES-256-GCM, 12-byte random IV)
// The key is the VAULT_KEY function secret: 32 random bytes, base64 or base64url. It never reaches the browser or the database.

const b64u = (bytes: Uint8Array<ArrayBuffer>): string => {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (t: string): Uint8Array<ArrayBuffer> => {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

export function parseKey(raw: string | undefined | null): Uint8Array<ArrayBuffer> {
  if (!raw) throw new Error('The vault key is not configured.');
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = unb64u(raw.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')); } catch { throw new Error('The vault key is not valid base64.'); }
  if (bytes.length !== 32) throw new Error('The vault key must be exactly 32 bytes.');
  return bytes;
}

const importKey = (key: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);

// `aad` binds a ciphertext to its item id, so a stored value cannot be swapped between items.
export async function encryptSecret(plain: string, key: Uint8Array<ArrayBuffer>, aad: string): Promise<string> {
  if (!plain || plain.length > 4000) throw new Error('The secret must be 1 to 4000 characters.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array<ArrayBuffer>(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }, await importKey(key), new TextEncoder().encode(plain)));
  return `v1.${b64u(iv)}.${b64u(ct)}`;
}

export async function decryptSecret(stored: string, key: Uint8Array<ArrayBuffer>, aad: string): Promise<string> {
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(stored ?? '');
  if (!m) throw new Error('Unrecognised secret format.');
  try {
    const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(m[1]), additionalData: new TextEncoder().encode(aad) }, await importKey(key), unb64u(m[2]));
    return new TextDecoder().decode(out);
  } catch { throw new Error('The secret could not be decrypted. The key may have changed.'); }
}

export type VaultSaveInput = {
  id: string; folder_id: string | null; title: string; url: string | null; category: string; description: string | null;
  rotation_days: number | null; expires: string | null; secret: string | null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CATEGORIES = ['meeting', 'email', 'social', 'software', 'hosting', 'other'];

export function cleanSaveInput(b: Record<string, unknown>): { ok: true; value: VaultSaveInput } | { ok: false; error: string } {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const id = s(b.id);
  if (!UUID.test(id)) return { ok: false, error: 'A valid item id is required.' };
  const title = s(b.title);
  if (title.length < 2 || title.length > 120) return { ok: false, error: 'The title must be 2 to 120 characters.' };
  const category = s(b.category) || 'other';
  if (!CATEGORIES.includes(category)) return { ok: false, error: 'Unknown category.' };
  const url = s(b.url) || null;
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) return { ok: false, error: 'The address must start with https://' };
  const description = s(b.description) || null;
  if (description && description.length > 500) return { ok: false, error: 'The description is limited to 500 characters.' };
  const folder = s(b.folder_id) || null;
  if (folder && !UUID.test(folder)) return { ok: false, error: 'Bad folder.' };
  const rot = b.rotation_days === null || b.rotation_days === undefined || b.rotation_days === '' ? null : Number(b.rotation_days);
  if (rot !== null && (!Number.isInteger(rot) || rot < 7 || rot > 730)) return { ok: false, error: 'Rotation must be 7 to 730 days.' };
  const expires = s(b.expires) || null;
  if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) return { ok: false, error: 'Bad expiry date.' };
  const secret = typeof b.secret === 'string' && b.secret.length ? b.secret : null;
  if (secret && secret.length > 4000) return { ok: false, error: 'The secret is too long.' };
  return { ok: true, value: { id, folder_id: folder, title, url, category, description, rotation_days: rot, expires, secret } };
}
