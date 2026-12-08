-- =====================================================================================
-- 0021  Brand & media studio, plus a general admin audit log
--
-- * media_assets: every uploaded image is registered here (alt text, size, type). Admin only.
-- * brand_versions: draft -> published -> archived, with rollback. One draft and one published at a time.
-- * brand_current(): the only thing visitors can read: the published logos/icons by storage path.
-- * admin_audit: append-only log of sensitive admin actions (also used by later admin tools).
-- Files live in the public bucket `site-media`. Only administrators can write to it.
-- SVG files must be sanitised in the browser before upload (src/lib/svgSanitize.ts); the bucket also
-- restricts type and size, and svg is served with its stored content type from a separate origin
-- (the storage domain), never inlined into the app by this code.
-- =====================================================================================

create table public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) between 3 and 80),
  target text check (char_length(target) <= 200),
  detail jsonb not null default '{}' check (pg_column_size(detail) < 8000)
);
create index admin_audit_at on public.admin_audit(at desc);
alter table public.admin_audit enable row level security;
create policy admin_audit_read on public.admin_audit for select to authenticated using (public.is_admin());
grant select on public.admin_audit to authenticated;
create function public.admin_audit_immutable() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'The audit log cannot be changed.'; end $$;
create trigger admin_audit_no_change before update or delete on public.admin_audit for each row execute function public.admin_audit_immutable();
create function public._admin_log(p_action text, p_target text, p_detail jsonb default '{}') returns void language sql security definer set search_path = public as $$
  insert into public.admin_audit(actor, action, target, detail) values (auth.uid(), p_action, p_target, coalesce(p_detail, '{}'));
$$;

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  path text not null unique check (path ~ '^(brand|media)/[a-z0-9][a-z0-9/_.-]{2,160}$' and path !~ '\.\.'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text not null default 'other' check (kind in ('logo','icon','favicon','social','hero','photo','other')),
  mime text not null check (mime in ('image/png','image/jpeg','image/webp','image/svg+xml','image/x-icon','image/vnd.microsoft.icon')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  width int check (width is null or width between 1 and 12000),
  height int check (height is null or height between 1 and 12000),
  alt_text text not null default '' check (char_length(alt_text) <= 200),
  decorative boolean not null default false,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (decorative or kind in ('favicon','icon') or char_length(btrim(alt_text)) >= 3)
);
alter table public.media_assets enable row level security;
create policy media_assets_admin_read on public.media_assets for select to authenticated using (public.is_admin());
grant select on public.media_assets to authenticated;

create table public.brand_versions (
  id uuid primary key default gen_random_uuid(),
  n int generated always as identity,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  slots jsonb not null default '{}' check (jsonb_typeof(slots) = 'object' and pg_column_size(slots) < 4000),
  site_name text check (char_length(site_name) between 1 and 80),
  tagline text check (char_length(tagline) <= 160),
  note text check (char_length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null
);
create unique index brand_one_draft on public.brand_versions ((true)) where status = 'draft';
create unique index brand_one_published on public.brand_versions ((true)) where status = 'published';
alter table public.brand_versions enable row level security;
create policy brand_versions_admin_read on public.brand_versions for select to authenticated using (public.is_admin());
grant select on public.brand_versions to authenticated;

-- Storage: one public bucket, administrators only can write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml','image/x-icon','image/vnd.microsoft.icon'])
on conflict (id) do nothing;
create policy site_media_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'site-media' and public.is_admin()) with check (bucket_id = 'site-media' and public.is_admin());

-- ---------- Media RPCs ----------
create function public.media_register(p_path text, p_name text, p_kind text, p_mime text, p_size int, p_w int, p_h int, p_alt text, p_decorative boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  insert into public.media_assets(path, name, kind, mime, size_bytes, width, height, alt_text, decorative, uploaded_by)
  values (p_path, btrim(p_name), p_kind, p_mime, p_size, p_w, p_h, btrim(coalesce(p_alt, '')), coalesce(p_decorative, false), auth.uid())
  returning id into v_id;
  perform public._admin_log('media.upload', p_path, jsonb_build_object('kind', p_kind, 'size', p_size));
  return v_id;
end $$;

create function public.media_update(p_id uuid, p_name text, p_kind text, p_alt text, p_decorative boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  update public.media_assets set name = btrim(p_name), kind = p_kind, alt_text = btrim(coalesce(p_alt, '')), decorative = coalesce(p_decorative, false) where id = p_id;
  if not found then raise exception 'That file was not found.'; end if;
  perform public._admin_log('media.update', p_id::text, '{}');
end $$;

-- Where is this file used? (brand versions, SEO settings, blog covers)
create function public.media_usage(p_id uuid) returns table(area text, detail text, is_live boolean)
language plpgsql stable security definer set search_path = public as $$
declare a public.media_assets;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  select * into a from public.media_assets where id = p_id;
  if not found then return; end if;
  return query select 'Brand'::text, ('Version ' || v.n || ' (' || v.status || '), slot ' || s.key)::text, (v.status = 'published')
    from public.brand_versions v cross join lateral jsonb_each_text(v.slots) s where s.value = p_id::text and v.status <> 'archived';
  return query select 'Brand history'::text, ('Version ' || v.n || ', slot ' || s.key)::text, false
    from public.brand_versions v cross join lateral jsonb_each_text(v.slots) s where s.value = p_id::text and v.status = 'archived';
  return query select 'Search settings'::text, 'Logo or social image'::text, true
    from public.seo_settings where logo_url like '%' || a.path or default_og_image like '%' || a.path;
  return query select 'Blog'::text, ('Cover of "' || title || '"')::text, (status = 'published')
    from public.blog_posts where cover_url like '%' || a.path;
end $$;

-- Delete a registered file. Refuses while it is in the PUBLISHED brand or search settings. Drafts/blog need force.
create function public.media_delete(p_id uuid, p_force boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare a public.media_assets; v_live int; v_other int; v_draft uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  select * into a from public.media_assets where id = p_id for update;
  if not found then raise exception 'That file was not found.'; end if;
  select count(*) into v_live from public.media_usage(p_id) where is_live and area <> 'Blog';
  if v_live > 0 then raise exception 'This file is in use on the live site. Replace it first, then delete it.'; end if;
  select count(*) into v_other from public.media_usage(p_id) where area <> 'Brand history';
  if v_other > 0 and not coalesce(p_force, false) then raise exception 'This file is still referenced (draft brand or blog). Confirm to delete it anyway.'; end if;
  -- a draft referencing it loses that slot
  select id into v_draft from public.brand_versions where status = 'draft';
  if v_draft is not null then
    update public.brand_versions set slots = (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(slots) where value #>> '{}' <> p_id::text) where id = v_draft;
  end if;
  delete from public.media_assets where id = p_id;
  perform public._admin_log('media.delete', a.path, jsonb_build_object('forced', coalesce(p_force, false)));
  return a.path; -- the browser then removes the stored object
end $$;

-- ---------- Brand RPCs ----------
create function public._brand_check_slots(p_slots jsonb) returns void language plpgsql stable security definer set search_path = public as $$
declare k text; v text; a public.media_assets;
begin
  if jsonb_typeof(coalesce(p_slots, '{}')) <> 'object' then raise exception 'Invalid brand slots.'; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(coalesce(p_slots, '{}')) loop
    if k not in ('logo_light','logo_dark','icon','favicon','social','hero') then raise exception 'Unknown slot "%".', k; end if;
    select * into a from public.media_assets where id::text = v;
    if not found then raise exception 'The file chosen for "%" no longer exists.', k; end if;
    if k = 'favicon' and a.mime not in ('image/png','image/svg+xml','image/x-icon','image/vnd.microsoft.icon') then raise exception 'The favicon must be PNG, SVG or ICO.'; end if;
    if k <> 'favicon' and a.mime in ('image/x-icon','image/vnd.microsoft.icon') then raise exception 'ICO files can only be used as a favicon.'; end if;
    if k = 'social' and a.mime = 'image/svg+xml' then raise exception 'The social preview image must be PNG, JPG or WebP; social sites do not show SVG.'; end if;
  end loop;
end $$;

create function public.brand_save_draft(p_slots jsonb, p_site_name text, p_tagline text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  perform public._brand_check_slots(p_slots);
  select id into v_id from public.brand_versions where status = 'draft';
  if v_id is null then
    insert into public.brand_versions(status, slots, site_name, tagline, note, created_by) values ('draft', coalesce(p_slots, '{}'), nullif(btrim(p_site_name), ''), nullif(btrim(p_tagline), ''), nullif(btrim(p_note), ''), auth.uid()) returning id into v_id;
  else
    update public.brand_versions set slots = coalesce(p_slots, '{}'), site_name = nullif(btrim(p_site_name), ''), tagline = nullif(btrim(p_tagline), ''), note = nullif(btrim(p_note), '') where id = v_id;
  end if;
  perform public._admin_log('brand.draft', v_id::text, '{}');
  return v_id;
end $$;

create function public.brand_discard_draft() returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  delete from public.brand_versions where status = 'draft';
  perform public._admin_log('brand.discard', null, '{}');
end $$;

create function public.brand_publish() returns uuid language plpgsql security definer set search_path = public as $$
declare d public.brand_versions;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  select * into d from public.brand_versions where status = 'draft' for update;
  if not found then raise exception 'There is no draft to publish.'; end if;
  perform public._brand_check_slots(d.slots);
  update public.brand_versions set status = 'archived' where status = 'published';
  update public.brand_versions set status = 'published', published_at = now(), published_by = auth.uid() where id = d.id;
  perform public._admin_log('brand.publish', d.id::text, jsonb_build_object('version', d.n));
  return d.id;
end $$;

create function public.brand_rollback(p_version uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare o public.brand_versions; v_new uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  select * into o from public.brand_versions where id = p_version;
  if not found or o.status <> 'archived' then raise exception 'Choose an earlier published version to restore.'; end if;
  perform public._brand_check_slots(o.slots); -- fails clearly if a file was deleted since
  update public.brand_versions set status = 'archived' where status = 'published';
  insert into public.brand_versions(status, slots, site_name, tagline, note, created_by, published_at, published_by)
  values ('published', o.slots, o.site_name, o.tagline, 'Restored from version ' || o.n, auth.uid(), now(), auth.uid()) returning id into v_new;
  perform public._admin_log('brand.rollback', v_new::text, jsonb_build_object('from_version', o.n));
  return v_new;
end $$;

-- The only brand data visitors can read: published slots, with storage paths.
create function public.brand_current() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object('site_name', v.site_name, 'tagline', v.tagline, 'slots', coalesce((
      select jsonb_object_agg(s.key, jsonb_build_object('path', a.path, 'alt', case when a.decorative then '' else a.alt_text end, 'mime', a.mime, 'width', a.width, 'height', a.height))
      from jsonb_each_text(v.slots) s join public.media_assets a on a.id::text = s.value), '{}'))
    from public.brand_versions v where v.status = 'published'), '{}'::jsonb);
$$;

-- ---------- Function lockdown (mandatory; repeats every earlier internal-function revoke) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.notify_users(uuid[], public.notification_category, text, text, text) from authenticated;
revoke execute on function public.send_session_reminders() from authenticated;
revoke execute on function public.notify_event_published() from authenticated;
revoke execute on function public._book_set(uuid, public.booking_status, text) from authenticated;
revoke execute on function public._slot_ok(uuid, int, timestamptz, uuid) from authenticated;
revoke execute on function public.expire_unpaid_bookings() from authenticated;
revoke execute on function public.guard_mentor_profile() from authenticated;
revoke execute on function public.guard_credential() from authenticated;
revoke execute on function public.guard_goal() from authenticated;
revoke execute on function public._mark_lesson(uuid, uuid) from authenticated;
revoke execute on function public.guard_course() from authenticated;
revoke execute on function public.course_creator_is_instructor() from authenticated;
revoke execute on function public.log_lesson_revision() from authenticated;
revoke execute on function public.guard_discussion() from authenticated;
revoke execute on function public.guard_price_change() from authenticated;
revoke execute on function public._current_membership(uuid) from authenticated;
revoke execute on function public._plan_snapshot(uuid, uuid, numeric, numeric, numeric, text) from authenticated;
revoke execute on function public._quote(uuid, uuid) from authenticated;
revoke execute on function public._feature_state(uuid, text) from authenticated;
revoke execute on function public._activate(uuid, uuid, uuid, public.membership_source, uuid, uuid, text, jsonb) from authenticated;
revoke execute on function public._settle_payment(uuid, numeric, uuid) from authenticated;
revoke execute on function public.apply_verified_payment(text, text, text, numeric) from authenticated;
revoke execute on function public.expire_memberships() from authenticated;
revoke execute on function public.send_renewal_reminders() from authenticated;
revoke execute on function public._dfap_audit(text, text, text, jsonb) from authenticated;
revoke execute on function public._dfap_log(uuid, text, public.dfap_status, public.dfap_status, text, boolean) from authenticated;
revoke execute on function public.dfap_audit_change() from authenticated;
revoke execute on function public.dfap_decisions_immutable() from authenticated;
revoke execute on function public._jn(jsonb, text) from authenticated;
revoke execute on function public._clamp01(numeric) from authenticated;
revoke execute on function public._dfap_score(uuid) from authenticated;
revoke execute on function public._dfap_assess(uuid) from authenticated;
revoke execute on function public._dfap_apply(uuid, text, uuid, int, uuid, text, text, uuid) from authenticated;
revoke execute on function public.expire_dfap() from authenticated;
revoke execute on function public.guard_blog_post() from authenticated;
revoke execute on function public._check_account_rows(jsonb) from authenticated;
revoke execute on function public.account_item_done(uuid, text, uuid, text) from authenticated;
revoke execute on function public.vault_audit_immutable() from authenticated;
revoke execute on function public._vault_log(uuid, text, text, jsonb) from authenticated;
revoke execute on function public.admin_audit_immutable() from authenticated;
revoke execute on function public._admin_log(text, text, jsonb) from authenticated;
revoke execute on function public._brand_check_slots(jsonb) from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
grant execute on function public.brand_current() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
