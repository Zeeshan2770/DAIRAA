import { useCallback } from 'react';
import { supabase } from './supabase';
import { useAsync } from './hooks';

export type FeatureState = { key: string; enabled: boolean; kind?: 'boolean' | 'usage' | 'capacity'; limit?: number | null; fair_use_cap?: number | null; period?: string | null; used?: number; remaining?: number | null; unlimited?: boolean; fair_use?: boolean; plan?: string };

/** Reads what the signed-in member's plan allows. The database enforces it; this only decides what to show. */
export function useFeature(key: string) {
  const d = useAsync(async () => {
    const { data, error } = await supabase.rpc('feature_status', { k: key });
    if (error) throw new Error(error.message);
    return data as FeatureState;
  }, [key]);
  /** Records one use. Throws the server's message (plan lacks the feature, or the allowance is spent). */
  const consume = useCallback(async (units = 1, ref?: string) => {
    const { data, error } = await supabase.rpc('consume_feature', { k: key, n: units, p_ref: ref ?? null });
    if (error) throw new Error(error.message);
    await d.reload();
    return data as FeatureState;
  }, [key, d]);
  return { state: d.data, loading: d.loading, error: d.error, reload: d.reload, consume };
}

export const PERIOD: Record<string, string> = { month: 'per month', membership_year: 'per membership year', membership: 'per membership', lifetime: 'in total' };

/** Plain-language summary of one feature's state, for lists. */
export function describeFeature(s: FeatureState): string {
  if (!s.enabled) return 'Not included';
  if (s.kind === 'boolean' || !s.kind) return 'Included';
  const per = s.period ? ` ${PERIOD[s.period] ?? ''}` : '';
  if (s.kind === 'capacity') return s.limit == null ? 'Unlimited' : `Up to ${s.limit}`;
  if (s.limit == null) return `Unlimited${s.fair_use ? ' (fair use)' : ''}${per}`;
  return `${s.used ?? 0} of ${s.limit} used${per}`;
}
