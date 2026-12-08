-- =====================================================================================
-- 0035  Richer profiles: photo, headline, bio, city, skills, social links, visibility
-- Nothing existing is changed or removed (the old avatar_url column is left alone).
--   * Profiles stay PRIVATE by default. A member may choose "visible to signed-in members"; then others can read only
--     the card returned by get_member_card() (name, photo, headline, bio, city, institution, country, skills, links).
--     Email, phone, education level, interests, role history and the minor flag are never part of the card.
--   * Under-18 members are always private, cannot add social links, and their card is never shown to others.
--   * Social links live in their own table; known networks must use their real address, "website" accepts any https
--     address with a real host. At most 8 per person.
--   * Photos go to a PRIVATE bucket. The owner and staff can read them, and so can other signed-in members when the owner
--     chose to be visible (and is not a minor). The app shows them through short-lived signed addresses.
-- =====================================================================================
alter table public.profiles
  add column headline text check (headline is null or char_length(headline) <= 120),
  add column bio text check (bio is null or char_length(bio) <= 600),
  add column city text check (city is null or char_length(city) <= 80),
  add column skills text[] not null default '{}' check (cardinality(skills) <= 10),
  add column avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9]{6,16}\.(jpg|png|webp)$'),
  add column profile_visibility text not null default 'private' check (profile_visibility in ('private', 'members'));

create function public.profiles_extras_guard() returns trigger language plpgsql set search_path = public as $$
declare s text;
begin
  new.headline := nullif(btrim(coalesce(new.headline, '')), '');
  new.bio := nullif(btrim(coalesce(new.bio, '')), '');
  new.city := nullif(btrim(coalesce(new.city, '')), '');
  foreach s in array new.skills loop
    if char_length(btrim(s)) not between 1 and 30 then raise exception 'Each skill must be 1 to 30 characters.'; end if;
  end loop;
  if new.is_minor then new.profile_visibility := 'private'; end if;
  return new;
end $$;
create trigger profiles_extras before insert or update on public.profiles for each row execute function public.profiles_extras_guard();

-- Photo ownership: you can only point your profile at a file in your own folder.
create function public.profiles_avatar_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.avatar_path is not null and split_part(new.avatar_path, '/', 1) <> new.id::text then raise exception 'That photo does not belong to this profile.'; end if;
  return new;
end $$;
create trigger profiles_avatar before insert or update of avatar_path on public.profiles for each row execute function public.profiles_avatar_guard();

create table public.profile_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('linkedin','github','x','instagram','facebook','youtube','tiktok','behance','medium','website')),
  url text not null check (char_length(url) <= 300 and url ~ '^https://[^\s/?#@]+([/?#][^\s]*)?$'),
  display_order int not null default 1,
  created_at timestamptz not null default now()
);
create index profile_links_user_idx on public.profile_links (user_id, display_order);
create unique index profile_links_unique_url on public.profile_links (user_id, lower(url));

create function public.profile_links_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare host text; ok boolean; minor boolean;
begin
  select is_minor into minor from public.profiles where id = new.user_id;
  if coalesce(minor, false) then raise exception 'Social links cannot be added to a profile of someone under 18.'; end if;
  host := lower(substring(new.url from '^https://([^/?#:@]+)'));
  if host is null then raise exception 'That is not a valid https address.'; end if;
  ok := case new.platform
    when 'linkedin'  then host ~ '^([a-z0-9-]+\.)?linkedin\.com$'
    when 'github'    then host ~ '^(www\.)?github\.com$'
    when 'x'         then host ~ '^(www\.|mobile\.)?(x|twitter)\.com$'
    when 'instagram' then host ~ '^(www\.)?instagram\.com$'
    when 'facebook'  then host ~ '^(www\.|m\.|web\.)?(facebook\.com|fb\.com)$'
    when 'youtube'   then host ~ '^(www\.|m\.)?(youtube\.com|youtu\.be)$'
    when 'tiktok'    then host ~ '^(www\.|m\.)?tiktok\.com$'
    when 'behance'   then host ~ '^(www\.)?behance\.net$'
    when 'medium'    then host ~ '^([a-z0-9-]+\.)?medium\.com$'
    else host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' and host !~ '^[0-9.]+$' and host not in ('localhost') end;
  if not ok then raise exception 'That address does not match the selected network.'; end if;
  if tg_op = 'INSERT' and (select count(*) from public.profile_links where user_id = new.user_id) >= 8 then raise exception 'You can add up to 8 links.'; end if;
  return new;
end $$;
create trigger profile_links_guard before insert or update on public.profile_links for each row execute function public.profile_links_guard();

alter table public.profile_links enable row level security;
create policy pl_select on public.profile_links for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy pl_write on public.profile_links for insert to authenticated with check (user_id = auth.uid() and public.current_role_name() is not null);
create policy pl_update on public.profile_links for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pl_delete on public.profile_links for delete to authenticated using (user_id = auth.uid() or public.is_staff());
grant select, insert, update, delete on public.profile_links to authenticated;

-- What another signed-in member may see. Null when the profile is private, a minor's, suspended, or missing.
create function public.get_member_card(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.profiles;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into p from public.profiles where id = p_user and status = 'active';
  if p.id is null then return null; end if;
  if p.id <> auth.uid() and not public.is_staff() and (p.profile_visibility <> 'members' or p.is_minor) then return null; end if;
  return jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'headline', p.headline, 'bio', p.bio, 'city', p.city, 'country', p.country,
    'institution', p.institution, 'skills', to_jsonb(p.skills), 'photo_path', p.avatar_path, 'visibility', p.profile_visibility,
    'links', case when p.is_minor then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('platform', l.platform, 'url', l.url) order by l.display_order, l.created_at) from public.profile_links l where l.user_id = p.id), '[]'::jsonb) end);
end $$;

-- Private photo bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy profile_photo_owner_write on storage.objects for all to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text and public.current_role_name() is not null)
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text and public.current_role_name() is not null);
create policy profile_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()
         or exists (select 1 from public.profiles p where p.id::text = (storage.foldername(name))[1] and p.profile_visibility = 'members' and not p.is_minor and p.status = 'active')));

select public._dbw_grant_all();

revoke execute on function public.profiles_extras_guard() from public, anon, authenticated;
revoke execute on function public.profiles_avatar_guard() from public, anon, authenticated;
revoke execute on function public.profile_links_guard() from public, anon, authenticated;
revoke execute on function public.get_member_card(uuid) from public, anon;
grant execute on function public.get_member_card(uuid) to authenticated;
