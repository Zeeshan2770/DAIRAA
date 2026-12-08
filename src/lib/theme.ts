import { supabase } from './supabase';

export type Theme = 'light' | 'dark' | 'system';

export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/** Applies immediately, then stores the choice with the user's dashboard preferences. */
export async function saveTheme(uid: string, t: Theme) {
  applyTheme(t);
  try { localStorage.setItem('daira.theme', t); } catch { /* ignore */ }
  await supabase.from('dashboard_preferences').upsert({ user_id: uid, theme: t });
}

/** Instant, flash-free restore on page load; the server value reconciles after sign-in. */
export function restoreTheme() {
  try { applyTheme((localStorage.getItem('daira.theme') as Theme) || 'light'); } catch { /* ignore */ }
}
