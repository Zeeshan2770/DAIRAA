/** Small, dependency-free sign-in safeguards. The real protection is server side (email confirmation hook, Supabase rate limits,
 *  two-factor). These helpers only catch honest mistakes early and slow down guessing from one browser. */

const TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gnail.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmal.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com',
};

/** Returns the address with the likely-intended domain, or null when nothing looks wrong. */
export function suggestEmailFix(email: string): string | null {
  const at = email.trim().lastIndexOf('@'); if (at < 1) return null;
  const fixed = TYPOS[email.trim().slice(at + 1).toLowerCase()];
  return fixed ? `${email.trim().slice(0, at)}@${fixed}` : null;
}

const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'throwawaymail.com', 'dispostable.com', 'maildrop.cc', 'fakeinbox.com', 'mailnesia.com', 'tempmailo.com', 'mohmal.com', 'emailondeck.com']);
/** Known throw-away inbox providers. This list can never be complete; email confirmation is what actually proves an address. */
export function isDisposableEmail(email: string): boolean {
  const at = email.lastIndexOf('@'); return at > 0 && DISPOSABLE.has(email.slice(at + 1).trim().toLowerCase());
}

const COMMON = ['password', 'passw0rd', '12345678', '123456789', '1234567890', 'qwerty', 'qwertyuiop', 'letmein', 'iloveyou', 'welcome', 'admin123', 'abc12345', '11111111', '00000000', 'pakistan', 'islamabad', 'monkey', 'dragon', 'football', 'daira'];
/** Rejects passwords that are guessable by pattern: a common word, the name or email, or one repeated character. */
export function weakPasswordReason(pw: string, ctx: { email?: string; name?: string } = {}): string | null {
  const l = pw.toLowerCase();
  if (/^(.)\1+$/.test(pw)) return 'Do not repeat a single character.';
  if (COMMON.some((c) => l.includes(c))) return 'That password is too easy to guess. Avoid common words and number runs.';
  const local = (ctx.email ?? '').split('@')[0].toLowerCase();
  if (local.length >= 4 && l.includes(local)) return 'Do not use your email address in your password.';
  for (const part of (ctx.name ?? '').toLowerCase().split(/\s+/)) if (part.length >= 4 && l.includes(part)) return 'Do not use your name in your password.';
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer)/.test(l)) return 'Avoid sequences like 1234 or abcd.';
  return null;
}

/* ---- Browser-side cool-down after repeated failed sign-ins. Convenience only: an attacker can clear it, so Supabase's own
 *      rate limits (and CAPTCHA, if enabled) remain the real control. ---- */
export type Lock = { fails: number; until: number };
const KEY = 'daira.loginlock';
export const MAX_FREE_TRIES = 4;
export function lockFor(fails: number): number { return fails < MAX_FREE_TRIES ? 0 : Math.min(15 * 60_000, 15_000 * 2 ** (fails - MAX_FREE_TRIES)); }
export function readLock(store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): Lock {
  try { const v = JSON.parse(store?.getItem(KEY) ?? 'null') as Lock | null; if (v && Number.isFinite(v.fails) && Number.isFinite(v.until)) return v; } catch { /* unreadable */ }
  return { fails: 0, until: 0 };
}
export function recordFailure(now = Date.now(), store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): Lock {
  const cur = readLock(store); const fails = cur.fails + 1; const next = { fails, until: lockFor(fails) ? now + lockFor(fails) : 0 };
  try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}
export function clearLock(store: Pick<Storage, 'removeItem'> | null = typeof localStorage === 'undefined' ? null : localStorage) { try { store?.removeItem(KEY); } catch { /* ignore */ } }
export function secondsLeft(l: Lock, now = Date.now()): number { return Math.max(0, Math.ceil((l.until - now) / 1000)); }
