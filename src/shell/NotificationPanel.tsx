import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDateTime } from '@/lib/hooks';
import { EmptyState, Skeleton } from '@/ui/primitives';

export type Notice = { id: string; category: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export function useUnreadCount(uid: string | undefined) {
  const [n, setN] = useState(0);
  const refresh = useCallback(async () => {
    if (!uid) return;
    const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
    setN(count ?? 0);
  }, [uid]);
  useEffect(() => {
    if (!uid) return;
    void refresh();
    // RLS scopes the stream to this user's own rows; the filter just reduces traffic.
    const ch = supabase.channel(`unread:${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, () => void refresh())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [uid, refresh]);
  return n;
}

export async function markRead(id: string) { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null); }
export async function markAllRead() { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); }

export default function NotificationPanel({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(8);
    if (error) setErr(true); else setItems(data as Notice[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="glass-strong absolute right-0 top-full z-40 mt-2 w-[min(92vw,380px)] rounded-2xl p-2" role="dialog" aria-label="Notifications">
      <div className="flex items-center justify-between px-3 py-2">
        <h2 className="font-sans text-sm font-semibold">Notifications</h2>
        <button className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-forest hover:bg-black/5" onClick={async () => { await markAllRead(); await load(); }}><CheckCheck className="h-3.5 w-3.5" />Mark all read</button>
      </div>
      <div className="max-h-[60vh] overflow-auto">
        {err ? <p className="p-4 text-sm text-[#B3303A]">Could not load notifications.</p>
          : !items ? <div className="grid gap-2 p-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          : items.length === 0 ? <EmptyState icon={<Bell className="h-5 w-5" />} title="You are all caught up" />
          : items.map((n) => (
            <Link key={n.id} to={n.link ?? '/app/notifications'} onClick={async () => { await markRead(n.id); onClose(); }}
              className="flex gap-3 rounded-xl p-3 hover:bg-black/5">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-gold'}`} />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{n.title}</span>
                <span className="block text-xs text-[var(--muted)]">{n.category.replace('_', ' ')} · {fmtDateTime(n.created_at)}</span></span>
            </Link>
          ))}
      </div>
      <Link to="/app/notifications" onClick={onClose} className="block rounded-xl p-3 text-center text-sm font-medium text-forest hover:bg-black/5">View all</Link>
    </div>
  );
}
