import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

/** Minimal async loader with error + reload, to keep pages consistent and avoid extra dependencies. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await fnRef.current()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Check your connection and try again.'); }
    finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, deps);
  return { data, error, loading, reload };
}

export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export function useRealtimeReload(channel: string, table: string, filter: string | undefined, onChange: () => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    const ch = supabase.channel(channel)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => cb.current())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [channel, table, filter]);
}

export function fmtDateTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
export function fmtDate(iso: string) {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

/** Best-effort activity log (feeds the learning-activity chart). Never blocks or throws. */
export async function logActivity(action: string, entityType?: string, entityId?: string) {
  try {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) return;
    await supabase.from('user_activity_logs').insert({ user_id: uid, action, entity_type: entityType ?? null, entity_id: entityId ?? null });
  } catch { /* ignore */ }
}
