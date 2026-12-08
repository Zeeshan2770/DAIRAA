// Pure helpers for the account-admin edge function (unit-tested from src/lib/accounts.test.ts).
export const ACTIONS: Record<string, { permission: string; kind: 'reset_requested' }> = {
  reset_password: { permission: 'reset_passwords', kind: 'reset_requested' },
};

/** Only ever send people back to the site that made the request (or a configured address), never to an address the caller typed. */
export function safeRedirect(requested: string | undefined, origin: string | null | undefined): string | undefined {
  if (!requested || !origin) return undefined;
  try { const r = new URL(requested); const o = new URL(origin); return r.origin === o.origin && /^https?:$/.test(r.protocol) ? `${r.origin}${r.pathname}` : undefined; } catch { return undefined; }
}

/** A neutral message that does not reveal anything about the account or the mail provider. */
export function sendMessage(err: { message?: string; status?: number } | null): { ok: true } | { ok: false; text: string } {
  if (!err) return { ok: true };
  const m = (err.message ?? '').toLowerCase();
  if (err.status === 429 || m.includes('rate limit') || m.includes('too many')) return { ok: false, text: 'Too many e-mails were sent recently. Wait a few minutes and try again.' };
  if (m.includes('already') && m.includes('registered')) return { ok: false, text: 'This person has already activated their account.' };
  return { ok: false, text: 'The e-mail could not be sent. Check your Supabase e-mail settings and try again.' };
}
