/** Pure helpers for the mfa-recovery function (kept free of Deno APIs so they are unit tested). */
export const RECOVERY_CODE = /^[0-9a-f]{4}(-?[0-9a-f]{4}){3}$/i;
export function cleanRecoveryCode(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return RECOVERY_CODE.test(t) ? t.toLowerCase() : null;
}
