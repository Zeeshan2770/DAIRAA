// Supabase Edge Function: a staff member who lost their authenticator uses ONE of their recovery codes to remove their old
// second factor, then enrols a new one. It cannot sign anybody in: the caller must already hold a password session, and the
// code is checked (and burned) by the database function consume_recovery_code() under the caller's own identity, which also
// refuses after five wrong guesses in an hour. Only after that does this function use the service role, and only to delete
// that same user's factors.
// Deploy:   supabase functions deploy mfa-recovery
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cleanRecoveryCode } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Please sign in with your password first.' }, 401);
  let body: { code?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const code = cleanRecoveryCode(body.code);
  if (!code) return json({ error: 'That recovery code is not valid. It looks like xxxx-xxxx-xxxx-xxxx.' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: who, error: whoErr } = await asUser.auth.getUser();
  if (whoErr || !who.user) return json({ error: 'Please sign in with your password first.' }, 401);

  const { data: ok, error } = await asUser.rpc('consume_recovery_code', { p_code: code });
  if (error) return json({ error: /too many/i.test(error.message) ? error.message : 'Could not check the code. Please try again.' }, /too many/i.test(error.message) ? 429 : 500);
  if (ok !== true) return json({ error: 'That recovery code is not valid, or it was already used.' }, 400);

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: list, error: listErr } = await svc.auth.admin.mfa.listFactors({ userId: who.user.id });
  if (listErr) return json({ error: 'Your code was accepted but your authenticator could not be removed. Ask another administrator to remove it in Supabase (Authentication, Users).' }, 500);
  let failed = 0;
  for (const f of list?.factors ?? []) { const { error: dErr } = await svc.auth.admin.mfa.deleteFactor({ id: f.id, userId: who.user.id }); if (dErr) failed++; }
  if (failed) return json({ error: 'Your code was accepted but some authenticators could not be removed. Ask another administrator to remove them in Supabase (Authentication, Users).' }, 500);
  return json({ ok: true });
});
