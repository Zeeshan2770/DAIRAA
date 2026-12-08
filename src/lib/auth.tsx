import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, type AccountStatus, type Role } from './supabase';

export type Profile = {
  id: string; full_name: string; avatar_url: string | null; avatar_path: string | null; headline: string | null; bio: string | null; city: string | null; skills: string[]; profile_visibility: 'private' | 'members'; role: Role; status: AccountStatus;
  country: string | null; education_level: string | null; institution: string | null;
  academic_interests: string[]; areas_of_interest: string[]; opportunity_preferences: string[];
  preferred_language: string; is_minor: boolean; show_online_status: boolean; mentor_approved: boolean;
  /** Primary role first, then any additional roles an administrator gave this person. */
  roles: string[];
};

/** admin, or coordinator (primary or additional): the people who see the staff tools. The database still decides what they may do. */
export const hasStaffRole = (p: Pick<Profile, 'roles'> | null | undefined) => !!p && (p.roles.includes('admin') || p.roles.includes('coordinator'));
/** The role used to pick a home page and workspace: admin first, then coordinator, otherwise the primary role. */
export function effectiveRole(p: Pick<Profile, 'role' | 'roles'>): Role { return p.role === 'admin' ? 'admin' : p.roles.includes('coordinator') ? 'coordinator' : p.role; }

type AuthState = {
  loading: boolean; session: Session | null; profile: Profile | null; sessionExpired: boolean;
  refreshProfile: () => Promise<void>; signOut: () => Promise<void>;
};
const Ctx = createContext<AuthState | null>(null);

const EPHEMERAL = 'daira.ephemeral';
const ALIVE = 'daira.alive';
export function setRememberSession(remember: boolean) {
  try {
    if (remember) localStorage.removeItem(EPHEMERAL);
    else { localStorage.setItem(EPHEMERAL, '1'); sessionStorage.setItem(ALIVE, '1'); }
  } catch { /* storage unavailable: default behaviour */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setExpired] = useState(false);
  const intentionalSignOut = useRef(false);

  // The role is always read from the database, never from the JWT or local storage.
  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); return; }
    const { data } = await supabase.from('profiles').select(
      'id,full_name,avatar_url,avatar_path,headline,bio,city,skills,profile_visibility,role,status,country,education_level,institution,academic_interests,areas_of_interest,opportunity_preferences,preferred_language,is_minor,show_online_status,mentor_approved').eq('id', uid).maybeSingle();
    if (!data) { setProfile(null); return; }
    const { data: rs } = await supabase.rpc('my_roles');
    const extra = Array.isArray(rs) ? (rs as string[]) : [];
    setProfile({ ...(data as Omit<Profile, 'roles'>), roles: extra.length ? [...new Set([(data as { role: string }).role, ...extra])] : [(data as { role: string }).role] });
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (localStorage.getItem(EPHEMERAL) && !sessionStorage.getItem(ALIVE)) await supabase.auth.signOut({ scope: 'local' });
      } catch { /* ignore */ }
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      if (alive) setLoading(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        if (!intentionalSignOut.current) setExpired(true);
        intentionalSignOut.current = false;
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        setExpired(false);
        // Defer: calling supabase inside this callback can deadlock auth.
        setTimeout(() => void loadProfile(s?.user.id), 0);
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  const value = useMemo<AuthState>(() => ({
    loading, session, profile, sessionExpired,
    refreshProfile: () => loadProfile(session?.user.id),
    signOut: async () => { intentionalSignOut.current = true; await supabase.auth.signOut(); },
  }), [loading, session, profile, sessionExpired, loadProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
