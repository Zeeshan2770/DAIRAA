// Supabase Edge Function: account-admin.  Deploy:  supabase functions deploy account-admin
// Actions (all need a signed-in administrator who holds the matching Account-vault permission):
//   { action: 'reset_password', user_id }  -> sends the person a password-reset e-mail
// Nobody (including administrators) ever sees a password, a reset link or a token: the e-mail goes straight to the person.
// The service role is used only after the permission check, and only to look up the e-mail address and send the message.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { ACTIONS, safeRedirect, sendMessage } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Please sign in.' }, 401);
  let body: { action?: string; user_id?: string; redirect_to?: string };
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const act = ACTIONS[body.action ?? ''];
  if (!act || !body.user_id || !UUID.test(body.user_id)) return json({ error: 'Invalid request.' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: me } = await asUser.auth.getUser();
  if (!me?.user) return json({ error: 'Please sign in.' }, 401);
  const { data: allowed } = await asUser.rpc('has_account_perm', { p: act.permission });
  if (allowed !== true) return json({ error: 'You do not have permission to do that.' }, 403);

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: target, error: getErr } = await svc.auth.admin.getUserById(body.user_id);
  const email = target?.user?.email;
  if (getErr || !email) return json({ error: 'Account not found.' }, 404);
  const redirectTo = safeRedirect(body.redirect_to, req.headers.get('origin'));

  // a separate anonymous client sends the standard Supabase password-reset e-mail; the link goes only to the account owner
  const mail = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await mail.auth.resetPasswordForEmail(email, { redirectTo: redirectTo ? redirectTo.replace(/\/login$/, '/reset-password') : undefined });
  const r = sendMessage(error);
  if (!r.ok) return json({ error: r.text }, 502);
  const { error: markErr } = await svc.rpc('account_mark_sent', { p_user: body.user_id, p_actor: me.user.id, p_kind: act.kind });
  if (markErr) return json({ ok: true, warning: 'The e-mail was sent but the history could not be saved.' });
  return json({ ok: true });
});
