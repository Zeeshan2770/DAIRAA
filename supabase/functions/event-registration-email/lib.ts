// Pure helpers for the event-registration-email function (unit-tested from src/lib/eventForms.test.ts).
export type MailEvent = { title: string; slug: string; starts_at: string; start_time_tbd: boolean; timezone: string; location?: string | null; details?: { format_label?: string; timing_label?: string } };

const safeTz = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return 'Asia/Karachi'; } };
export function whenLine(e: MailEvent): string {
  const tz = safeTz(e.timezone || 'Asia/Karachi');
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(e.starts_at));
  if (e.start_time_tbd) return `${date} (${e.details?.timing_label || 'session timing to be announced'})`;
  return `${date}, ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short' }).format(new Date(e.starts_at))}`;
}
/** Only an https address on the site's own origin is ever put in the email. */
export function safeOrigin(o: unknown, allowed: string | undefined): string | null {
  if (typeof o !== 'string') return allowed ?? null;
  try { const u = new URL(o); if (u.protocol !== 'https:' && u.hostname !== 'localhost') return allowed ?? null; if (allowed && u.origin !== new URL(allowed).origin) return allowed; return u.origin; } catch { return allowed ?? null; }
}
export function confirmationEmail(firstName: string, e: MailEvent, reference: string, link: string | null): { subject: string; text: string } {
  const lines = [
    `Hello${firstName ? ` ${firstName}` : ''},`, '',
    `Your registration for ${e.title} has been received.`, '',
    `Event: ${e.title}`, `When: ${whenLine(e)}`, `Format: ${e.details?.format_label || e.location || 'Online'}`, `Reference: ${reference}`, '',
    'Meeting access information will be shared when available.',
  ];
  if (link) lines.push('', 'Your private link (it opens your registration and, once released, your joining details). Please keep it to yourself:', link);
  lines.push('', 'If you did not register, you can ignore this email.');
  return { subject: `You are registered: ${e.title}`, text: lines.join('\n') };
}
