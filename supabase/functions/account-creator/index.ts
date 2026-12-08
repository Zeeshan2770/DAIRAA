// Supabase Edge Function: creates the accounts of a batch the admin prepared with create_account_batch().
// Deploy:   supabase functions deploy account-creator
// It uses the service role (provided automatically to functions) only AFTER confirming the caller is an administrator.
// Accounts are created immediately and already confirmed: nobody has to accept an invitation or click a link. The administrator
// supplies (or the page generates) a password for each person and hands it over; passwords are never stored by DAIRA.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { BATCH_LIMIT, createMessage, validPassword } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Please sign in.' }, 401);
  let body: { batch_id?: string; passwords?: Record<string, string> };
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  if (!body.batch_id) return json({ error: 'A batch is required.' }, 400);
  const passwords = body.passwords && typeof body.passwords === 'object' ? body.passwords : {};

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: allowed } = await asUser.rpc('has_account_perm', { p: 'create_accounts' });
  if (allowed !== true) return json({ error: 'You do not have permission to create accounts.' }, 403);

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: items, error } = await svc.from('account_batch_items').select('id,email,full_name,role').eq('batch_id', body.batch_id).eq('status', 'pending').limit(BATCH_LIMIT);
  if (error) return json({ error: 'Could not read the batch.' }, 500);

  const created: string[] = []; let exists = 0, failed = 0;
  for (const it of items ?? []) {
    const password = passwords[it.email];
    if (!validPassword(password)) { await svc.rpc('account_item_done', { p_item: it.id, p_status: 'failed', p_user: null, p_error: 'No valid password was supplied for this person.' }); failed++; continue; }
    const { data, error: cErr } = await svc.auth.admin.createUser({ email: it.email, password, email_confirm: true, user_metadata: { full_name: it.full_name } });
    const r = createMessage(cErr);
    const { error: doneErr } = await svc.rpc('account_item_done', { p_item: it.id, p_status: r.status, p_user: data?.user?.id ?? null, p_error: r.text || null });
    if (doneErr) { await svc.rpc('account_item_done', { p_item: it.id, p_status: 'failed', p_user: null, p_error: 'The account was created but could not be set up. Check it manually.' }); failed++; continue; }
    if (r.status === 'created') created.push(it.email); else if (r.status === 'exists') exists++; else failed++;
  }
  const { count } = await svc.from('account_batch_items').select('id', { count: 'exact', head: true }).eq('batch_id', body.batch_id).eq('status', 'pending');
  return json({ created, already_exist: exists, failed, remaining: count ?? 0 });
});
