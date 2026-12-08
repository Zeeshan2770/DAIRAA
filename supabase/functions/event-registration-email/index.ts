// Supabase Edge Function: OPTIONAL confirmation email for an event registration. Without the secrets below it does nothing
// (the registration and the confirmation page work either way).
//   supabase secrets set BREVO_API_KEY=xkeysib-...  ALERT_FROM_EMAIL=you@yourdomain.org  ALERT_FROM_NAME=DAIRA  SITE_URL=https://your-site.example
// Deploy:   supabase functions deploy event-registration-email      (Verify JWT stays ON: the browser sends the public anon key.)
// No service-role key is used. The caller must hold the registration's secret token; the database hands back the address only
// for a valid token, at most 3 times, at least a minute apart (claim_event_confirmation_email), and the mail goes only to that address.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { confirmationEmail, safeOrigin } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  let body: { reference?: string; token?: string; origin?: string };
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  if (!body.reference || !body.token || !/^[0-9a-f]{32,128}$/i.test(body.token) || !/^DR-[A-Z0-9]{5}-[A-Z0-9]{5}$/i.test(body.reference)) return json({ error: 'Invalid request.' }, 400);

  const key = Deno.env.get('BREVO_API_KEY'); const from = Deno.env.get('ALERT_FROM_EMAIL');
  if (!key || !from) return json({ sent: 0, reason: 'email_not_configured' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('claim_event_confirmation_email', { p_reference: body.reference, p_token: body.token });
  if (error || !data?.ok) return json({ sent: 0, reason: data?.code ?? 'unavailable' });

  const origin = safeOrigin(body.origin, Deno.env.get('SITE_URL'));
  const link = origin ? `${origin}/events/${data.event.slug}/registration/${data.reference}#t=${body.token}` : null;
  const msg = confirmationEmail(data.first_name, data.event, data.reference, link);
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: Deno.env.get('ALERT_FROM_NAME') ?? 'DAIRA', email: from }, to: [{ email: data.to }], subject: msg.subject, textContent: msg.text }) });
  return json({ sent: r.ok ? 1 : 0, ...(r.ok ? {} : { reason: 'send_failed' }) });
});
