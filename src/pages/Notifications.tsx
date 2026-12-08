import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync, useRealtimeReload } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';
import { markAllRead, markRead, type Notice } from '@/shell/NotificationPanel';

const CATS = ['all', 'opportunities', 'applications', 'programmes', 'live_classes', 'mentorship', 'community', 'events', 'administration'] as const;
const PREF_KEYS = CATS.filter((c) => c !== 'all');

export default function Notifications() {
  const { profile } = useAuth();
  const [cat, setCat] = useState<(typeof CATS)[number]>('all');
  const [tab, setTab] = useState<'inbox' | 'prefs'>('inbox');
  const list = useAsync(async () => {
    let q = supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100);
    if (cat !== 'all') q = q.eq('category', cat);
    return unwrap(await q) as Notice[];
  }, [cat]);
  useRealtimeReload(`notif-page:${profile?.id}`, 'notifications', profile ? `user_id=eq.${profile.id}` : undefined, list.reload);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Notifications</h1><p className="text-sm text-[var(--muted)]">Everything that needs your attention.</p></div>
        <div className="glass-solid flex rounded-xl p-1" role="tablist">
          {(['inbox', 'prefs'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium', tab === t && 'bg-forest text-ivory')}>{t === 'inbox' ? 'Inbox' : 'Preferences'}</button>)}
        </div>
      </div>
      {tab === 'prefs' ? <Prefs /> : (<>
        <div className="flex flex-wrap items-center gap-2">
          {CATS.map((c) => <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className={cx('min-h-[40px] rounded-full border px-3.5 text-sm capitalize', cat === c ? 'border-forest bg-forest text-ivory' : 'glass-solid')}>{c.replace('_', ' ')}</button>)}
          <Button variant="ghost" className="ml-auto" onClick={async () => { await markAllRead(); await list.reload(); }}><CheckCheck className="h-4 w-4" />Mark all read</Button>
        </div>
        {list.error && <Banner kind="error">{list.error}</Banner>}
        <GlassCard className="divide-y divide-[var(--glass-border)] overflow-hidden">
          {list.loading && !list.data ? <div className="grid gap-2 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
            : list.data?.length === 0 ? <EmptyState icon={<Bell className="h-5 w-5" />} title="Nothing here yet" body="New activity from your programmes, classes and applications will appear here." />
            : list.data?.map((n) => (
              <Link key={n.id} to={n.link ?? '#'} onClick={async () => { await markRead(n.id); }} className="flex gap-3 p-4 hover:bg-black/5">
                <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-gold'}`} />
                <span className="min-w-0"><span className={cx('block text-sm', !n.read_at && 'font-semibold')}>{n.title}</span>
                  {n.body && <span className="block text-sm text-[var(--muted)]">{n.body}</span>}
                  <span className="mt-0.5 block text-xs capitalize text-[var(--muted)]">{n.category.replace('_', ' ')} · {fmtDateTime(n.created_at)}</span></span>
              </Link>
            ))}
        </GlassCard>
      </>)}
    </div>
  );
}

function Prefs() {
  const { profile } = useAuth();
  const [saved, setSaved] = useState('');
  const prefs = useAsync(async () => unwrap(await supabase.from('notification_preferences').select('*').eq('user_id', profile!.id).maybeSingle()) as Record<string, boolean> | null, [profile?.id]);
  async function toggle(k: string, v: boolean) {
    const { error } = await supabase.from('notification_preferences').upsert({ user_id: profile!.id, ...(prefs.data ?? {}), [k]: v });
    setSaved(error ? 'Could not save. Try again.' : 'Saved'); await prefs.reload();
  }
  if (prefs.loading && !prefs.data) return <Skeleton className="h-64" />;
  return (
    <GlassCard strong className="grid gap-1 p-4">
      {PREF_KEYS.map((k) => (
        <label key={k} className="flex min-h-[48px] items-center justify-between gap-4 rounded-xl px-3 hover:bg-black/5">
          <span className="text-sm capitalize">{k.replace('_', ' ')}</span>
          <input type="checkbox" role="switch" className="h-5 w-5 accent-[#2058A5]" checked={prefs.data?.[k] ?? true} onChange={(e) => toggle(k, e.target.checked)} />
        </label>
      ))}
      <p className="px-3 pt-2 text-xs text-[var(--muted)]" role="status">{saved || 'Turned-off categories will no longer create new notifications for you.'}</p>
    </GlassCard>
  );
}
