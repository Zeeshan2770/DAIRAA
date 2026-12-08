// Supabase Edge Function: the credential vault.
// Deploy:   supabase functions deploy vault
// Secret:   supabase secrets set VAULT_KEY=$(openssl rand -base64 32)      (keep a copy somewhere safe: losing it makes every stored secret unreadable)
// The browser never holds the key and the database never holds a readable secret. Every save and reveal re-checks the person's password.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cleanSaveInput, decryptSecret, encryptSecret, parseKey } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Please sign in.' }, 401);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }

  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const db = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: u } = await db.auth.getUser();
  if (!u?.user?.email) return json({ error: 'Please sign in again.' }, 401);

  let key: Uint8Array;
  try { key = parseKey(Deno.env.get('VAULT_KEY')); } catch { return json({ error: 'The vault has not been set up yet.' }, 503); }

  // Re-verify the password with a throw-away client so this never touches the caller's session.
  const password = typeof body.password === 'string' ? body.password : '';
  const needsPassword = body.action === 'reveal' || (body.action === 'save' && typeof body.secret === 'string' && body.secret.length > 0);
  if (needsPassword) {
    if (!password) return json({ error: 'Enter your password to continue.' }, 400);
    const probe = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await probe.auth.signInWithPassword({ email: u.user.email, password });
    if (error) return json({ error: 'That password is not correct.' }, 403);
  }

  try {
    if (body.action === 'save') {
      const c = cleanSaveInput(body);
      if (!c.ok) return json({ error: c.error }, 400);
      const v = c.value;
      const enc = v.secret ? await encryptSecret(v.secret, key, v.id) : null;
      const { error } = await db.rpc('vault_save_item', { p_id: v.id, p_folder: v.folder_id, p_title: v.title, p_url: v.url, p_category: v.category, p_description: v.description, p_rotation_days: v.rotation_days, p_expires: v.expires, p_payload: enc });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    if (body.action === 'reveal') {
      const id = String(body.id ?? '');
      const { data, error } = await db.rpc('vault_authorize_reveal', { p_id: id });
      if (error) return json({ error: error.message }, 429);
      if (!data) return json({ error: 'You do not have access to this item.' }, 403);
      return json({ secret: await decryptSecret(data as string, key, id) });
    }
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'The vault could not complete that.' }, 500);
  }
});
