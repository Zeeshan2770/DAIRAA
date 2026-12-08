-- =====================================================================================
-- 0044  Pre-fill the coordinator's team-profile form from their existing DAIRA profile
-- Replaces my_team_profile() (from 0043) so it also returns the person's own profile details: name, headline, bio and up to four
-- social links. The form uses them as a starting point; the coordinator checks and edits, and an administrator still reviews.
-- Only the caller's own data is returned. The profile photo is not reused: it is stored smaller than the team page requires.
-- =====================================================================================
create or replace function public.my_team_profile() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.team_profile_requests; m public.team_members; p public.profiles;
begin
  if not public._is_coordinator(auth.uid()) then raise exception 'Only coordinators can use this.'; end if;
  select * into r from public.team_profile_requests where user_id = auth.uid() order by (status = 'pending') desc, created_at desc limit 1;
  select * into m from public.team_members where user_id = auth.uid();
  select * into p from public.profiles where id = auth.uid();
  return jsonb_build_object(
    'request', case when r.id is null then null else to_jsonb(r) - 'reviewed_by' - 'user_id' end,
    'card', case when m.id is null then null else jsonb_build_object('full_name', m.full_name, 'bio', m.bio, 'responsibilities', m.responsibilities, 'links', m.links, 'photo_path', m.photo_path, 'photo_alt', m.photo_alt, 'is_visible', m.is_visible) end,
    'default_name', p.full_name,
    'profile', jsonb_build_object(
      'full_name', p.full_name, 'headline', left(coalesce(p.headline, ''), 300), 'bio', left(coalesce(p.bio, ''), 800),
      'links', coalesce((select jsonb_agg(jsonb_build_object(
                   'label', case l.platform when 'linkedin' then 'LinkedIn' when 'github' then 'GitHub' when 'x' then 'X' when 'instagram' then 'Instagram' when 'facebook' then 'Facebook'
                                            when 'youtube' then 'YouTube' when 'tiktok' then 'TikTok' when 'behance' then 'Behance' when 'medium' then 'Medium' else 'Website' end,
                   'url', l.url) order by l.display_order)
                 from (select * from public.profile_links where user_id = auth.uid() and char_length(url) <= 255 order by display_order limit 4) l), '[]'::jsonb)));
end $$;
