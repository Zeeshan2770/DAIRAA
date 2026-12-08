// Supabase Edge Function: the DAIRA assistant.
// Deploy:   supabase functions deploy assistant
// Secret:   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...        (never put this key in the website code)
// The database (assistant_begin) decides whether the request is allowed and supplies the facts the assistant may use.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { buildSystemPrompt, cleanMessages, CRISIS_REPLY, looksLikeCrisis } from './lib.ts';

const cors = { 'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Please sign in.' }, 401);

  let body: { messages?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const messages = cleanMessages(body.messages);
  if (!messages.length) return json({ error: 'Please type a question.' }, 400);

  // Acts as the signed-in member: the database sees auth.uid() and applies their limits.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: gate, error: gateErr } = await db.rpc('assistant_begin');
  if (gateErr) return json({ error: 'The assistant is unavailable right now.' }, 500);
  if (!gate?.ok) return json({ error: gate?.reason ?? 'The assistant is unavailable right now.' }, 429);

  const last = messages[messages.length - 1].content;
  const inChars = messages.reduce((n, m) => n + m.content.length, 0);
  if (looksLikeCrisis(last)) {
    await db.rpc('assistant_finish', { u: gate.usage_id, p_status: 'crisis_redirect', p_in: inChars, p_out: CRISIS_REPLY.length });
    return json({ answer: CRISIS_REPLY, crisis: true });
  }

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) { await db.rpc('assistant_finish', { u: gate.usage_id, p_status: 'failed', p_in: inChars, p_out: 0 }); return json({ error: 'The assistant has not been set up yet.' }, 503); }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: gate.model, max_tokens: gate.max_tokens, system: buildSystemPrompt({ knowledge: gate.knowledge ?? [], extra: gate.extra, isMinor: gate.is_minor, role: gate.role }), messages }),
    });
    if (!r.ok) throw new Error(`provider ${r.status}`);
    const out = await r.json();
    const answer = (out.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n').trim();
    if (!answer) throw new Error('empty answer');
    await db.rpc('assistant_finish', { u: gate.usage_id, p_status: 'answered', p_in: inChars, p_out: answer.length });
    return json({ answer });
  } catch (_e) {
    await db.rpc('assistant_finish', { u: gate.usage_id, p_status: 'failed', p_in: inChars, p_out: 0 });
    return json({ error: 'The assistant could not answer just now. Please try again.' }, 502);
  }
});
