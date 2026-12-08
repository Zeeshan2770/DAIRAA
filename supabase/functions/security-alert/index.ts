// Supabase Edge Function: emails the account owner and the active admins when a staff account signs in from a new device.
// The in-app notification and the audit-log entry are created by the database (record_staff_signin) with no setup at all;
// this function ONLY adds the email. It does nothing unless these secrets exist:
//   supabase secrets set BREVO_API_KEY=xkeysib-...  ALERT_FROM_EMAIL=you@yourdomain.org  ALERT_FROM_NAME=DAIRA
// (BREVO_API_KEY is an API key, not the SMTP key. The sender must be verified in Brevo.)
// Deploy:   supabase functions deploy security-alert
// Abuse protection: the caller names a sign-in row; the function re-reads it under the caller's identity, requires it to be
// a flagged new device from the last 10 minutes that has not been emailed yet, and claims it atomically, so one sign-in
// can never produce more than one round of emails.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { alertText } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization'); if (!auth) return json({ error: 'Please sign in.' }, 401);
  let body: { signin_id?: string }; try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  if (!body.signin_id || !/^[0-9a-f-]{36}$/i.test(body.signin_id)) return json({ error: 'Invalid request.' }, 400);

  const key = Deno.env.get('BREVO_API_KEY'); const from = Deno.env.get('ALERT_FROM_EMAIL');
  if (!key || !from) return json({ sent: 0, reason: 'email_not_configured' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: me } = await asUser.auth.getUser(); if (!me.user) return json({ error: 'Please sign in.' }, 401);
  const { data: row } = await asUser.from('staff_signins').select('id,user_id,at,ip,user_agent,is_new_device,alert_emailed').eq('id', body.signin_id).maybeSingle();
  if (!row || row.user_id !== me.user.id || !row.is_new_device || row.alert_emailed || Date.now() - new Date(row.at).getTime() > 10 * 60_000) return json({ sent: 0, reason: 'nothing_to_send' });

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: claimed } = await svc.from('staff_signins').update({ alert_emailed: true }).eq('id', row.id).eq('alert_emailed', false).select('id');
  if (!claimed?.length) return json({ sent: 0, reason: 'already_sent' });

  const { data: profs } = await svc.from('profiles').select('id,full_name,role').or(`id.eq.${me.user.id},role.eq.admin`).eq('status', 'active').limit(25);
  const owner = (profs ?? []).find((p) => p.id === me.user!.id);
  const msg = alertText(owner?.full_name ?? '', row);
  let sent = 0;
  for (const p of profs ?? []) {
    const { data: u } = await svc.auth.admin.getUserById(p.id); const to = u?.user?.email; if (!to) continue;
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: Deno.env.get('ALERT_FROM_NAME') ?? 'DAIRA', email: from }, to: [{ email: to }], subject: msg.subject, textContent: msg.text }) });
    if (r.ok) sent++;
  }
  return json({ sent });
});
