import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type Contributor = {
  id: string; display_name: string; headline: string | null; avatar_url: string | null; profile_url: string | null; portfolio_url: string | null; website_url: string | null;
  social_links: { label: string; url: string }[]; display_order: number; enabled: boolean;
  credit_contributions: { id: string; category: string; description: string | null }[];
};
export type CreditConfig = {
  profile: { attribution_prefix: string; project_description: string | null; copyright_text: string | null; website_url: string | null };
  display: { enabled: boolean; default_mode: 'compact' | 'expanded'; placement: 'bottom_right' | 'bottom_left' | 'footer'; visible_pages: string[] };
  contributors: Contributor[];
};

export const CATEGORY_LABEL: Record<string, string> = {
  founder: 'Founder', project_lead: 'Project Lead', software_development: 'Software Development', ui_ux_design: 'UI/UX Design',
  content_development: 'Content Development', programme_coordination: 'Programme Coordination', community_contribution: 'Community Contribution', technical_support: 'Technical Support',
};

export async function fetchCredits(): Promise<CreditConfig | null> {
  const [p, d, c] = await Promise.all([
    supabase.from('credit_profiles').select('attribution_prefix,project_description,copyright_text,website_url').eq('id', 1).maybeSingle(),
    supabase.from('credit_display_settings').select('enabled,default_mode,placement,visible_pages').eq('id', 1).maybeSingle(),
    supabase.from('credit_contributors').select('*, credit_contributions(id,category,description)').order('display_order'),
  ]);
  if (p.error || d.error || c.error || !p.data || !d.data) return null;
  return { profile: p.data, display: d.data as CreditConfig['display'], contributors: (c.data ?? []) as unknown as Contributor[] };
}

export function useCredits() {
  const [cfg, setCfg] = useState<CreditConfig | null>(null);
  useEffect(() => { let alive = true; void fetchCredits().then((c) => alive && setCfg(c)); return () => { alive = false; }; }, []);
  return cfg;
}
