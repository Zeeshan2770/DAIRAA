/** Pure helpers for the security-alert function. */
export type Signin = { at: string; ip: string | null; user_agent: string | null };
export function alertText(name: string, s: Signin): { subject: string; text: string } {
  const when = new Date(s.at).toUTCString();
  return {
    subject: 'DAIRA: new sign-in to a staff account',
    text: [
      `${name || 'A staff member'} signed in to DAIRA from a device or network not seen in the last 90 days.`, '',
      `When: ${when}`, `Network address: ${s.ip ?? 'not available'}`, `Browser: ${s.user_agent ?? 'not available'}`, '',
      'If this was them, no action is needed. If not, open Admin > Audit log, then reset their password and remove their authenticator in Supabase (Authentication > Users).',
    ].join('\n'),
  };
}
