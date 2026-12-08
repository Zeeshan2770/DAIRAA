import { promptDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

type Row = {
  id: string; reason: string; status: string; created_at: string;
  messages: { id: string; body: string; sender_id: string | null; hidden_by_moderator: boolean; conversation_id: string; conversations: { title: string } | null } | null;
  senderName: string;
};

export default function Reports() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const list = useAsync(async () => {
    let q = supabase.from('message_reports').select('id,reason,status,created_at,messages(id,body,sender_id,hidden_by_moderator,conversation_id,conversations(title))').order('created_at', { ascending: false }).limit(100);
    if (filter === 'open') q = q.in('status', ['open', 'reviewing']);
    const rows = unwrap(await q) as unknown as Omit<Row, 'senderName'>[];
    const ids = [...new Set(rows.map((r) => r.messages?.sender_id).filter(Boolean))] as string[];
    const names = new Map<string, string>();
    if (ids.length) (await supabase.from('member_directory').select('id,full_name').in('id', ids)).data?.forEach((p) => names.set(p.id, p.full_name));
    return rows.map((r) => ({ ...r, senderName: (r.messages?.sender_id && names.get(r.messages.sender_id)) || 'Member' })) as Row[];
  }, [filter]);

  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok: string) {
    const { error } = await p;
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok });
    await list.reload();
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="t-admin-title text-[var(--heading)]">Moderation</h1><p className="text-sm text-[var(--muted)]">Reported messages. You only see reports for conversations you moderate; every action is logged.</p></div>
        <div className="glass-solid flex rounded-xl p-1">{(['open', 'all'] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium capitalize', filter === f && 'bg-forest text-ivory')}>{f}</button>)}</div>
      </div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {list.error && <Banner kind="error">{list.error}</Banner>}
      {list.loading && !list.data ? <Skeleton className="h-32" /> : list.data?.length === 0 ? <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title="No reports" body={filter === 'open' ? 'Nothing needs review right now.' : 'No reports have been filed.'} /> : (
        <div className="grid gap-3">{list.data?.map((r) => (
          <GlassCard key={r.id} className="grid gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]"><span>{r.messages?.conversations?.title ?? 'Conversation'} · {fmtDateTime(r.created_at)}</span>
              <span className={cx('rounded-full px-2.5 py-0.5 font-semibold capitalize', r.status === 'open' ? 'bg-gold text-charcoal' : 'bg-sage text-forest')}>{r.status}</span></div>
            <blockquote className="rounded-xl glass-solid p-3 text-[15px]"><p className="mb-1 text-xs font-semibold text-gold-dark">{r.senderName}{r.messages?.hidden_by_moderator && ' · hidden'}</p>{r.messages?.body ?? 'Message no longer available.'}</blockquote>
            <p className="text-sm"><span className="font-semibold">Reason:</span> {r.reason}</p>
            {(r.status === 'open' || r.status === 'reviewing') && (
              <div className="flex flex-wrap gap-2">
                <Button variant="gold" onClick={async () => { const n = await promptDialog('Saved with the report.', { title: 'Note for the moderation record', multiline: true, confirmLabel: 'Hide message' }); if (n === null) return; void run(supabase.rpc('resolve_report', { r: r.id, dismiss: false, note: n || undefined }), 'Message hidden and report closed.'); }}>Hide message</Button>
                <Button variant="ghost" onClick={() => void run(supabase.rpc('resolve_report', { r: r.id, dismiss: true, note: null }), 'Report dismissed.')}>Dismiss</Button>
                {admin && r.messages?.sender_id && <Button variant="ghost" onClick={async () => { const n = await promptDialog('This is recorded in the audit trail.', { title: 'Why is this account being restricted?', required: true, minLength: 5, multiline: true, confirmLabel: 'Restrict' }); if (n) void run(supabase.rpc('restrict_user_messaging', { u: r.messages!.sender_id, restrict: true, why: n }), 'Sender can no longer post.'); }}>Restrict sender</Button>}
              </div>)}
          </GlassCard>))}</div>)}
    </div>
  );
}
