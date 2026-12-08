-- =====================================================================================
-- 0038  Mentors directory: real profile photos and optional links
--   * mentor_public gains avatar_path (their uploaded photo) and links (their social links, ONLY if the mentor chose to share
--     their profile with signed-in members). The view still lists only approved, active, adult, visible mentors.
--   * Signed-in members may open the photo of a mentor who is listed in the directory (listing is the mentor's choice).
-- Nothing is removed; avatar_url is still returned.
-- =====================================================================================
create or replace view public.mentor_public as
  select mp.user_id as id, p.full_name, p.avatar_url, p.country, mp.headline, mp.bio, mp.expertise, mp.categories,
         mp.languages, mp.formats, mp.approach, mp.timezone, mp.featured,
         (select count(*) from public.mentorship_bookings b where b.mentor_id = mp.user_id and b.status = 'completed')::int as completed_sessions,
         (select count(*) from public.mentorship_reviews r where r.mentor_id = mp.user_id and r.status = 'published')::int as review_count,
         (select case when count(*) >= 3 then round(avg(r.rating)::numeric, 1) end from public.mentorship_reviews r where r.mentor_id = mp.user_id and r.status = 'published') as rating,
         p.avatar_path,
         case when p.profile_visibility = 'members'
              then coalesce((select jsonb_agg(jsonb_build_object('platform', l.platform, 'url', l.url) order by l.display_order, l.created_at) from public.profile_links l where l.user_id = p.id), '[]'::jsonb)
              else '[]'::jsonb end as links
  from public.mentor_profiles mp join public.profiles p on p.id = mp.user_id
  where p.mentor_approved and p.status = 'active' and not p.is_minor and mp.is_visible;
revoke all on public.mentor_public from public, anon;
grant select on public.mentor_public to authenticated;

create policy profile_photo_mentor_read on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and exists (
    select 1 from public.mentor_profiles mp join public.profiles p on p.id = mp.user_id
    where p.id::text = (storage.foldername(name))[1] and p.mentor_approved and p.status = 'active' and not p.is_minor and mp.is_visible));
