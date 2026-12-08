import { useEffect, useRef, useState, type FormEvent } from 'react';
import { RichText } from '@/ui/RichText';
import { Link } from 'react-router-dom';
import { Bot, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, Skeleton } from '@/ui/primitives';

type Status = { enabled: boolean; disclaimer: string; daily_limit: number; remaining_today: number };
type Msg = { role: 'user' | 'assistant'; content: string };

export default function Assistant() {
  const s = useAsync(async () => unwrap(await supabase.rpc('assistant_status')) as unknown as Status, []);
  const [msgs, setMsgs] = useState<Msg[]>([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  const remaining = left ?? s.data?.remaining_today ?? 0;

  async function send(e: FormEvent) {
    e.preventDefault(); const q = text.trim(); if (!q || busy) return;
    const next = [...msgs, { role: 'user' as const, content: q }];
    setMsgs(next); setText(''); setBusy(true); setErr(null);
    const { data, error } = await supabase.functions.invoke('assistant', { body: { messages: next } });
    setBusy(false);
    if (error) {
      let m = 'The assistant is unavailable right now.';
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) m = j.error; } catch { /* keep default */ }
      setErr(m); return;
    }
    const a = (data as { answer?: string; error?: string }) ?? {};
    if (a.answer) { setMsgs([...next, { role: 'assistant', content: a.answer }]); setLeft(Math.max(remaining - 1, 0)); } else setErr(a.error ?? 'No answer was returned.');
  }

  if (s.loading && !s.data) return <Skeleton className="h-60" />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div><h1 className="text-3xl">DAIRA assistant</h1><p className="text-sm text-[var(--muted)]">Quick help with how DAIRA works.</p></div>
      {!s.data?.enabled ? <Banner kind="info">The assistant is not available yet. In the meantime you can <Link to="/contact" className="underline">contact the team</Link>.</Banner> : (
        <>
          <Banner kind="info">{s.data.disclaimer} Please do not share passwords, payment details or private documents here. Conversations are not saved.</Banner>
          <GlassCard strong className="grid gap-3 p-4">
            <div className="grid max-h-[55vh] min-h-40 gap-3 overflow-y-auto pr-1" role="log" aria-live="polite" aria-label="Conversation">
              {msgs.length === 0 && <p className="flex items-center gap-2 text-sm text-[var(--muted)]"><Bot className="h-4 w-4" aria-hidden />Ask about memberships, courses, mentors or financial assistance.</p>}
              {msgs.map((m, i) => <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl bg-[var(--card)] px-4 py-2 text-sm' : 'max-w-[90%] rounded-2xl border border-[var(--line,#ddd)] px-4 py-2 text-sm'}><span className="sr-only">{m.role === 'user' ? 'You: ' : 'Assistant: '}</span>{m.role === 'user' ? <span className="whitespace-pre-wrap break-words">{m.content}</span> : <RichText text={m.content} variant="compact" />}</div>)}
              {busy && <p className="text-sm text-[var(--muted)]" role="status">Thinking…</p>}
              <div ref={end} />
            </div>
            {err && <Banner kind="error">{err}</Banner>}
            <form onSubmit={send} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div><label htmlFor="ask" className="mb-1.5 block text-sm font-medium">Your question</label><textarea id="ask" className="field min-h-16" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(e as unknown as FormEvent); } }} /></div>
              <Button type="submit" loading={busy} disabled={!text.trim() || remaining <= 0}><Send className="h-4 w-4" aria-hidden />Ask</Button>
            </form>
            <p className="text-xs text-[var(--muted)]">{remaining} of {s.data.daily_limit} questions left today.</p>
          </GlassCard>
        </>)}
    </div>
  );
}
