-- DAIRA PROGRAMS, UNIVERSITY CATALOGUE & LEARNING RESOURCES — consolidated reference copy of supabase/migrations/0024_programs_resources.sql.
-- Apply EITHER this file OR migration 0024 (not both). Needs migrations 0001–0023 first. Seed afterwards: supabase/seed/daira_programs_resources_seed.sql (after the universities seed).

-- =====================================================================================
-- 0024  Programs and resources
--
-- WHAT THIS ADDS
--  * program_families        general guidance for a field of study (MBBS, BS Computer Science, ...). NOT a claim that any university offers it.
--  * university_programs     EXTENDED (additive columns), not duplicated: these rows are the university-specific offerings. A family link,
--                            verification fields and an admin-controlled is_public flag are added. Existing official-sourced rows become public;
--                            rows sourced only from news/aggregators stay hidden from visitors until an administrator reviews them.
--  * library_resources       the public resource library (separate from learning_resources, which is the members-only hub of DAIRA programmes).
--  * program_resources, program_relations, program_family_aliases, resource_collections(+items), source_verifications (append-only history).
--  * Slug changes on a published family or resource write 301 rows into the EXISTING seo_redirects table, flatten chains and prevent loops.
--  * Public read functions (SECURITY DEFINER, whitelisted columns of published rows only). Visitors cannot read the tables themselves.
--  * Admin functions: next_free_slug, record_verification, import_library_resources (preview/commit, never overwrites), auto_link_offerings.
--
-- NOTHING here invents data: no fee, deadline, requirement or availability is created. Seed data lives in supabase/seed/daira_programs_resources_seed.sql.
-- Re-runnable? No (normal migration). Safe on existing data: only ADD COLUMN / CREATE.
-- =====================================================================================

-- ---------- helpers (internal) ----------
create function public._slugify(t text) returns text language sql immutable set search_path = public as $$
  select left(trim(both '-' from regexp_replace(lower(coalesce(t, '')), '[^a-z0-9]+', '-', 'g')), 80)
$$;
create function public._norm_program_name(t text) returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    lower(coalesce(t, '')), '\([^)]*\)', ' ', 'g'),
    '^(bachelor of science in|bachelor of science|bachelor of|b\.?s\.?)\s+', '', 'g'),
    '&', ' and ', 'g'), '[^a-z0-9 ]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- ---------- program families ----------
create table public.program_families (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  short_description text not null default '' check (char_length(short_description) <= 300),
  overview text not null default '' check (char_length(overview) <= 12000),
  discipline text not null default 'other' check (discipline in ('medical_health','computing','engineering','business','social_sciences','natural_sciences','architecture_design','agriculture_veterinary','other')),
  subject_category text,
  degree_titles text[] not null default '{}' check (cardinality(degree_titles) <= 12),
  typical_duration text check (char_length(typical_duration) <= 120),
  study_structure text check (char_length(study_structure) <= 2000),
  eligibility_guidance text check (char_length(eligibility_guidance) <= 3000),
  relevant_subjects text[] not null default '{}' check (cardinality(relevant_subjects) <= 20),
  admission_tests text[] not null default '{}' check (cardinality(admission_tests) <= 12),
  skills text[] not null default '{}' check (cardinality(skills) <= 20),
  core_subjects text[] not null default '{}' check (cardinality(core_subjects) <= 30),
  practical_components text check (char_length(practical_components) <= 2000),
  career_paths text[] not null default '{}' check (cardinality(career_paths) <= 30),
  employment_sectors text[] not null default '{}' check (cardinality(employment_sectors) <= 20),
  further_study text[] not null default '{}' check (cardinality(further_study) <= 20),
  certifications text[] not null default '{}' check (cardinality(certifications) <= 20),
  career_interests text[] not null default '{}' check (cardinality(career_interests) <= 12),
  faqs jsonb not null default '[]'::jsonb check (jsonb_typeof(faqs) = 'array' and jsonb_array_length(faqs) <= 20),
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 20),
  verification text not null default 'general_guidance' check (verification in ('general_guidance','partially_verified','verified')),
  last_verified_on date,
  seo_title text check (char_length(seo_title) <= 120),
  seo_description text check (char_length(seo_description) <= 320),
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index program_families_pub_idx on public.program_families(discipline, name) where is_published;
create trigger program_families_updated before update on public.program_families for each row execute function public.set_updated_at();

create table public.program_relations (
  a uuid not null references public.program_families(id) on delete cascade,
  b uuid not null references public.program_families(id) on delete cascade,
  primary key (a, b), check (a <> b)
);
-- exact, normalised names an administrator maps to a family; used to link offerings (never fuzzy)
create table public.program_family_aliases (
  family_id uuid not null references public.program_families(id) on delete cascade,
  alias text not null check (alias = public._norm_program_name(alias) and char_length(alias) between 2 and 120),
  primary key (family_id, alias)
);
create unique index program_family_alias_unique on public.program_family_aliases(alias);

-- ---------- university-specific offerings: extend the existing table ----------
alter table public.university_programs
  add column program_family_id uuid references public.program_families(id) on delete set null,
  add column official_title text check (char_length(official_title) <= 250),
  add column study_mode text not null default 'unknown' check (study_mode in ('full_time','part_time','distance','evening','unknown')),
  add column admission_session text check (char_length(admission_session) <= 80),
  add column eligibility_detail text check (char_length(eligibility_detail) <= 3000),
  add column required_subjects text[] not null default '{}' check (cardinality(required_subjects) <= 20),
  add column minimum_marks text check (char_length(minimum_marks) <= 200),
  add column admission_test text check (char_length(admission_test) <= 300),
  add column accepted_alternatives text check (char_length(accepted_alternatives) <= 500),
  add column application_url text check (application_url is null or application_url ~* '^https?://[^[:space:]]+$'),
  add column program_url text check (program_url is null or program_url ~* '^https?://[^[:space:]]+$'),
  add column admission_url text check (admission_url is null or admission_url ~* '^https?://[^[:space:]]+$'),
  add column fee_note text check (char_length(fee_note) <= 1000),
  add column fee_source_url text check (fee_source_url is null or fee_source_url ~* '^https?://[^[:space:]]+$'),
  add column aid_note text check (char_length(aid_note) <= 1000),
  add column recognition_note text check (char_length(recognition_note) <= 1000),
  add column availability text not null default 'not_verified' check (availability in ('available','not_published','not_verified','awaiting_confirmation','previous_cycle')),
  add column last_verified_on date,
  add column is_public boolean not null default false,
  add column public_reviewed boolean not null default false;
create unique index university_programs_no_dup on public.university_programs(university_id, lower(name), coalesce(campus, ''));
create index university_programs_family_idx on public.university_programs(program_family_id) where is_public;
-- Visibility rule: only offerings that cite an OFFICIAL source are made visible to visitors automatically, once (see _publish_official_offerings).
-- Everything else waits for an administrator. public_reviewed records that the rule has already been applied, so a later run never re-publishes a row an administrator hid.

-- ---------- resource library ----------
create table public.library_resources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  short_description text not null default '' check (char_length(short_description) <= 300),
  description text not null default '' check (char_length(description) <= 8000),
  category text not null check (category in ('admission_prep','academic_learning','program_prep','study_materials','career_development','financial_guidance')),
  resource_type text not null check (resource_type in ('pdf','video','course','website','article','practice_test','past_paper','notes','book_reference','tool','downloadable_file','external_collection','roadmap')),
  subject text check (char_length(subject) <= 80),
  university_id uuid references public.universities(id) on delete set null,
  admission_test text check (char_length(admission_test) <= 80),
  difficulty text check (difficulty in ('beginner','intermediate','advanced','mixed')),
  audience text check (char_length(audience) <= 200),
  language text not null default 'English' check (char_length(language) <= 40),
  provider text check (char_length(provider) <= 160),
  url text check (url is null or url ~* '^https?://[^[:space:]]+$'),
  file_path text check (file_path is null or (file_path ~ '^resources/[a-z0-9][a-z0-9/_.-]{2,160}$' and file_path !~ '\.\.')),
  cover_url text check (cover_url is null or cover_url ~* '^https://[^[:space:]]+$'),
  access_type text not null default 'unknown' check (access_type in ('free','free_signup','paid','unknown')),
  attribution text check (char_length(attribution) <= 500),
  verification text not null default 'unchecked' check (verification in ('unchecked','link_ok','link_broken','needs_review')),
  last_checked_on date,
  seo_title text check (char_length(seo_title) <= 120),
  seo_description text check (char_length(seo_description) <= 320),
  is_featured boolean not null default false,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a published resource must have somewhere to go: never an empty page
  constraint library_resources_has_target check (not is_published or url is not null or file_path is not null),
  -- a link that was checked and found broken cannot stay published
  constraint library_resources_not_broken check (not (is_published and verification = 'link_broken'))
);
create index library_resources_pub_idx on public.library_resources(category, resource_type, created_at desc) where is_published;
create unique index library_resources_url_unique on public.library_resources(lower(url)) where url is not null;
create trigger library_resources_updated before update on public.library_resources for each row execute function public.set_updated_at();

create table public.program_resources (
  family_id uuid not null references public.program_families(id) on delete cascade,
  resource_id uuid not null references public.library_resources(id) on delete cascade,
  is_recommended boolean not null default false,
  sort_order int not null default 100,
  primary key (family_id, resource_id)
);
create index program_resources_res_idx on public.program_resources(resource_id);

create table public.resource_collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 1000),
  is_published boolean not null default false,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger resource_collections_updated before update on public.resource_collections for each row execute function public.set_updated_at();
create table public.resource_collection_items (
  collection_id uuid not null references public.resource_collections(id) on delete cascade,
  resource_id uuid not null references public.library_resources(id) on delete cascade,
  sort_order int not null default 100,
  primary key (collection_id, resource_id)
);

-- append-only history of source checks (written only by record_verification)
create table public.source_verifications (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('program_family','university_program','library_resource')),
  entity_id uuid not null,
  checked_on date not null default current_date,
  outcome text not null check (outcome in ('ok','changed','broken','unverified')),
  url text check (url is null or url ~* '^https?://[^[:space:]]+$'),
  note text check (char_length(note) <= 1000),
  checked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index source_verifications_entity_idx on public.source_verifications(entity_type, entity_id, created_at desc);

-- ---------- internal functions ----------
create function public._like(t text) returns text language sql immutable set search_path = public as $$
  select '%' || replace(replace(replace(left(btrim(coalesce(t, '')), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

-- Writes a 301 into the EXISTING seo_redirects table; flattens chains and removes anything that would loop.
create function public._redirect(p_from text, p_to text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_from = p_to then return; end if;
  delete from public.seo_redirects where from_path = p_to;
  update public.seo_redirects set to_path = p_to where to_path = p_from and from_path <> p_to;
  insert into public.seo_redirects(from_path, to_path, status, is_enabled) values (p_from, p_to, 301, true)
  on conflict (from_path) do update set to_path = excluded.to_path, status = 301, is_enabled = true;
end $$;

create function public._slug_redirects() returns trigger language plpgsql security definer set search_path = public as $$
declare u record;
begin
  if tg_op <> 'UPDATE' or new.slug is not distinct from old.slug or not old.is_published then return new; end if;
  if tg_table_name = 'program_families' then
    perform public._redirect('/programs/' || old.slug, '/programs/' || new.slug);
    for u in select distinct un.slug from public.university_programs p join public.universities un on un.id = p.university_id
             where p.program_family_id = new.id and p.is_public and un.is_published loop
      perform public._redirect('/universities/' || u.slug || '/programs/' || old.slug, '/universities/' || u.slug || '/programs/' || new.slug);
    end loop;
  elsif tg_table_name = 'library_resources' then
    perform public._redirect('/resources/' || old.slug, '/resources/' || new.slug);
  end if;
  return new;
end $$;
create trigger program_families_slug_redirect after update of slug on public.program_families for each row execute function public._slug_redirects();
create trigger library_resources_slug_redirect after update of slug on public.library_resources for each row execute function public._slug_redirects();

-- Publishing changes go to the admin audit log (only when a signed-in person did it).
create function public._audit_publish() returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); was boolean; nowv boolean;
begin
  if auth.uid() is null then return new; end if;
  nowv := coalesce((j ->> 'is_published')::boolean, (j ->> 'is_public')::boolean, false);
  was := case when tg_op = 'INSERT' then false else coalesce((to_jsonb(old) ->> 'is_published')::boolean, (to_jsonb(old) ->> 'is_public')::boolean, false) end;
  if nowv is distinct from was then
    perform public._admin_log(tg_table_name || '.' || case when nowv then 'publish' else 'unpublish' end, new.id::text, jsonb_build_object('label', coalesce(j ->> 'title', j ->> 'name')));
  end if;
  return new;
end $$;
create trigger program_families_audit after insert or update of is_published on public.program_families for each row execute function public._audit_publish();
create trigger library_resources_audit after insert or update of is_published on public.library_resources for each row execute function public._audit_publish();
create trigger university_programs_audit after update of is_public on public.university_programs for each row execute function public._audit_publish();

create function public._publish_official_offerings() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with m as (update public.university_programs set is_public = (source_type = 'official'), public_reviewed = true where not public_reviewed returning is_public)
  select count(*) filter (where is_public) into n from m;
  return n;
end $$;
create function public.publish_official_offerings() returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return public._publish_official_offerings();
end $$;

create function public._auto_link_offerings() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with m as (
    update public.university_programs p set program_family_id = a.family_id
    from public.program_family_aliases a
    where p.program_family_id is null and public._norm_program_name(p.name) = a.alias returning 1)
  select count(*) into n from m;
  return n;
end $$;

-- ---------- row level security ----------
alter table public.program_families enable row level security;
alter table public.program_relations enable row level security;
alter table public.program_family_aliases enable row level security;
alter table public.library_resources enable row level security;
alter table public.program_resources enable row level security;
alter table public.resource_collections enable row level security;
alter table public.resource_collection_items enable row level security;
alter table public.source_verifications enable row level security;

-- Signed-in members may read published content; drafts only for administrators. Visitors read nothing directly (they use the public_* functions).
create policy pf_read on public.program_families for select to authenticated using (is_published or public.is_admin());
create policy pf_admin on public.program_families for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy lr_read on public.library_resources for select to authenticated using (is_published or public.is_admin());
create policy lr_admin on public.library_resources for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy rc_read on public.resource_collections for select to authenticated using (is_published or public.is_admin());
create policy rc_admin on public.resource_collections for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy prel_read on public.program_relations for select to authenticated using (true);
create policy prel_admin on public.program_relations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy palias_read on public.program_family_aliases for select to authenticated using (public.is_admin());
create policy palias_admin on public.program_family_aliases for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy pres_read on public.program_resources for select to authenticated using (exists (select 1 from public.library_resources r where r.id = resource_id and (r.is_published or public.is_admin())));
create policy pres_admin on public.program_resources for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy rci_read on public.resource_collection_items for select to authenticated using (exists (select 1 from public.resource_collections c where c.id = collection_id and (c.is_published or public.is_admin())));
create policy rci_admin on public.resource_collection_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sv_admin_read on public.source_verifications for select to authenticated using (public.is_admin());
grant select on public.program_families, public.program_relations, public.program_family_aliases, public.library_resources, public.program_resources, public.resource_collections, public.resource_collection_items, public.source_verifications to authenticated;
grant insert, update, delete on public.program_families, public.program_relations, public.program_family_aliases, public.library_resources, public.program_resources, public.resource_collections, public.resource_collection_items to authenticated;

-- Storage for downloadable files: public read of a known path, administrators only can write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library-files', 'library-files', true, 20971520, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy library_files_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'library-files' and public.is_admin()) with check (bucket_id = 'library-files' and public.is_admin());

-- ---------- admin functions ----------
create function public.next_free_slug(p_kind text, p_base text) returns text language plpgsql security definer set search_path = public as $$
declare b text := public._slugify(p_base); cand text; n int := 1; taken boolean; pfx text;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  if p_kind not in ('program','resource','collection') then raise exception 'Unknown kind.'; end if;
  if char_length(b) < 3 then raise exception 'Write a longer title first.'; end if;
  pfx := case p_kind when 'program' then '/programs/' when 'resource' then '/resources/' else '/collections/' end;
  loop
    cand := case when n = 1 then b else left(b, 80 - char_length(n::text) - 1) || '-' || n end;
    taken := case p_kind
      when 'program' then exists (select 1 from public.program_families where slug = cand)
      when 'resource' then exists (select 1 from public.library_resources where slug = cand)
      else exists (select 1 from public.resource_collections where slug = cand) end
      or exists (select 1 from public.seo_redirects where from_path = pfx || cand);
    exit when not taken;
    n := n + 1; if n > 500 then raise exception 'Could not find a free address.'; end if;
  end loop;
  return cand;
end $$;

create function public.record_verification(p_entity text, p_id uuid, p_outcome text, p_url text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  if p_outcome not in ('ok','changed','broken','unverified') then raise exception 'Unknown outcome.'; end if;
  if p_entity = 'program_family' then
    if not exists (select 1 from public.program_families where id = p_id) then raise exception 'Not found.'; end if;
    if p_outcome in ('ok','changed') then update public.program_families set last_verified_on = current_date where id = p_id; end if;
  elsif p_entity = 'university_program' then
    if not exists (select 1 from public.university_programs where id = p_id) then raise exception 'Not found.'; end if;
    if p_outcome in ('ok','changed') then update public.university_programs set last_verified_on = current_date where id = p_id; end if;
  elsif p_entity = 'library_resource' then
    if not exists (select 1 from public.library_resources where id = p_id) then raise exception 'Not found.'; end if;
    update public.library_resources set last_checked_on = current_date,
      verification = case p_outcome when 'ok' then 'link_ok' when 'broken' then 'link_broken' else 'needs_review' end,
      is_published = case when p_outcome = 'broken' then false else is_published end
    where id = p_id;
  else raise exception 'Unknown entity.'; end if;
  insert into public.source_verifications(entity_type, entity_id, outcome, url, note, checked_by) values (p_entity, p_id, p_outcome, nullif(btrim(p_url), ''), nullif(btrim(p_note), ''), auth.uid());
end $$;

create function public.auto_link_offerings() returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return public._auto_link_offerings();
end $$;

-- Preview (p_commit=false) or import (true) resources as DRAFTS. Never overwrites an existing record; duplicates (same link) are reported and skipped.
create function public.import_library_resources(p_rows jsonb, p_commit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; out jsonb := '[]'::jsonb; t text; u text; cat text; typ text; acc text; dif text; sl text; seen text[] := '{}'; msg text;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Expected a list of rows.'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Import at most 500 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1; msg := null;
    t := btrim(coalesce(r ->> 'title', '')); u := btrim(coalesce(r ->> 'url', ''));
    cat := lower(btrim(coalesce(r ->> 'category', ''))); typ := lower(btrim(coalesce(r ->> 'resource_type', '')));
    acc := lower(btrim(coalesce(nullif(r ->> 'access_type', ''), 'unknown'))); dif := nullif(lower(btrim(coalesce(r ->> 'difficulty', ''))), '');
    if char_length(t) < 3 or char_length(t) > 160 then msg := 'Title must be 3 to 160 characters.';
    elsif u !~* '^https?://[^[:space:]]+$' then msg := 'A valid web address (http or https) is required.';
    elsif cat not in ('admission_prep','academic_learning','program_prep','study_materials','career_development','financial_guidance') then msg := 'Unknown category.';
    elsif typ not in ('pdf','video','course','website','article','practice_test','past_paper','notes','book_reference','tool','downloadable_file','external_collection','roadmap') then msg := 'Unknown resource type.';
    elsif acc not in ('free','free_signup','paid','unknown') then msg := 'Unknown access type.';
    elsif dif is not null and dif not in ('beginner','intermediate','advanced','mixed') then msg := 'Unknown difficulty.';
    elsif lower(u) = any (seen) then msg := 'Duplicate of an earlier row in this file.';
    elsif exists (select 1 from public.library_resources where lower(url) = lower(u)) then msg := 'A resource with this link already exists; it was not changed.';
    end if;
    if msg is not null then
      out := out || jsonb_build_array(jsonb_build_object('row', i, 'status', case when msg like 'A resource%' or msg like 'Duplicate%' then 'duplicate' else 'error' end, 'message', msg));
      continue;
    end if;
    seen := seen || lower(u);
    sl := null;
    begin
      sl := (select public.next_free_slug('resource', t));
    exception when others then msg := sqlerrm; end;
    if sl is null then out := out || jsonb_build_array(jsonb_build_object('row', i, 'status', 'error', 'message', coalesce(msg, 'Could not create an address.'))); continue; end if;
    if p_commit then
      insert into public.library_resources(slug, title, short_description, description, category, resource_type, subject, admission_test, difficulty, audience, language, provider, url, access_type, attribution, created_by)
      values (sl, t, left(coalesce(r ->> 'short_description', ''), 300), left(coalesce(r ->> 'description', ''), 8000), cat, typ, nullif(left(btrim(coalesce(r ->> 'subject', '')), 80), ''),
              nullif(left(btrim(coalesce(r ->> 'admission_test', '')), 80), ''), dif, nullif(left(btrim(coalesce(r ->> 'audience', '')), 200), ''), coalesce(nullif(left(btrim(coalesce(r ->> 'language', '')), 40), ''), 'English'),
              nullif(left(btrim(coalesce(r ->> 'provider', '')), 160), ''), u, acc, nullif(left(btrim(coalesce(r ->> 'attribution', '')), 500), ''), auth.uid());
    end if;
    out := out || jsonb_build_array(jsonb_build_object('row', i, 'status', case when p_commit then 'imported' else 'ready' end, 'slug', sl));
  end loop;
  return out;
end $$;

-- ---------- public read functions (visitors). Whitelisted columns of published rows only. ----------
create function public.public_programs(p_q text default null, p_discipline text default null, p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select f.id, f.slug, f.name, f.short_description, f.discipline, f.typical_duration, f.degree_titles,
      (select count(*) from public.university_programs p join public.universities u on u.id = p.university_id where p.program_family_id = f.id and p.is_public and u.is_published) as offering_count,
      (select count(distinct p.university_id) from public.university_programs p join public.universities u on u.id = p.university_id where p.program_family_id = f.id and p.is_public and u.is_published) as university_count
    from public.program_families f
    where f.is_published
      and (nullif(p_discipline, '') is null or f.discipline = p_discipline)
      and (nullif(btrim(p_q), '') is null or f.name ilike public._like(p_q) or f.short_description ilike public._like(p_q)
           or exists (select 1 from unnest(f.career_paths || f.career_interests || f.relevant_subjects || f.degree_titles) c where c ilike public._like(p_q))
           or exists (select 1 from public.program_family_aliases a where a.family_id = f.id and a.alias ilike public._like(p_q)))
  )
  select jsonb_build_object('total', (select count(*) from base),
    'items', coalesce((select jsonb_agg(to_jsonb(s) - 'id') from (select * from base order by name limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) s), '[]'::jsonb))
$$;

create function public.public_program(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(f) - 'id' - 'created_by' - 'created_at' - 'is_published' ||
    jsonb_build_object(
      'related', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'name', r.name) order by r.name)
                           from public.program_relations pr join public.program_families r on r.id = case when pr.a = f.id then pr.b else pr.a end
                           where (pr.a = f.id or pr.b = f.id) and r.is_published), '[]'::jsonb),
      'universities', coalesce((select jsonb_agg(jsonb_build_object('slug', u.slug, 'name', u.name, 'city', u.city, 'province', u.province, 'sector', u.sector,
          'offerings', (select jsonb_agg(jsonb_build_object('name', p.name, 'campus', p.campus, 'duration', p.duration, 'degree', p.degree, 'availability', p.availability) order by p.campus nulls first)
                        from public.university_programs p where p.university_id = u.id and p.program_family_id = f.id and p.is_public)) order by u.name)
        from public.universities u where u.is_published and exists (select 1 from public.university_programs p where p.university_id = u.id and p.program_family_id = f.id and p.is_public)), '[]'::jsonb),
      'resources', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'title', r.title, 'short_description', r.short_description, 'resource_type', r.resource_type, 'category', r.category,
          'access_type', r.access_type, 'provider', r.provider, 'is_recommended', pr.is_recommended) order by pr.is_recommended desc, pr.sort_order, r.title)
        from public.program_resources pr join public.library_resources r on r.id = pr.resource_id where pr.family_id = f.id and r.is_published), '[]'::jsonb),
      'scholarships', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'university', u.name, 'university_slug', u.slug, 'source_url', s.source_url, 'source_type', s.source_type) order by u.name, s.name)
        from (select * from public.university_scholarships) s join public.universities u on u.id = s.university_id
        where u.is_published and exists (select 1 from public.university_programs p where p.university_id = u.id and p.program_family_id = f.id and p.is_public)), '[]'::jsonb))
  from public.program_families f where f.slug = p_slug and f.is_published
$$;

create function public.public_university(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', u.slug, 'name', u.name, 'city', u.city, 'province', u.province, 'sector', u.sector, 'established_year', u.established_year, 'website', u.website,
      'admissions_url', u.admissions_url, 'programs_url', u.programs_url,
      'programs', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'degree', p.degree, 'level', p.level, 'duration', p.duration, 'campus', p.campus, 'availability', p.availability,
            'source_url', p.source_url, 'source_type', p.source_type, 'last_verified_on', p.last_verified_on, 'family_slug', f.slug, 'family_name', f.name) order by p.name, p.campus nulls first)
        from public.university_programs p left join public.program_families f on f.id = p.program_family_id and f.is_published where p.university_id = u.id and p.is_public), '[]'::jsonb))
  from public.universities u where u.slug = p_slug and u.is_published
$$;

create function public.public_university_program(p_uni text, p_prog text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'university', jsonb_build_object('slug', u.slug, 'name', u.name, 'city', u.city, 'province', u.province, 'sector', u.sector, 'website', u.website, 'admissions_url', u.admissions_url, 'programs_url', u.programs_url),
    'family', jsonb_build_object('slug', f.slug, 'name', f.name, 'short_description', f.short_description),
    'offerings', (select jsonb_agg(jsonb_build_object('name', p.name, 'official_title', p.official_title, 'degree', p.degree, 'level', p.level, 'duration', p.duration, 'campus', p.campus, 'study_mode', p.study_mode,
          'admission_session', p.admission_session, 'eligibility_note', p.eligibility_note, 'eligibility_detail', p.eligibility_detail, 'required_subjects', p.required_subjects, 'minimum_marks', p.minimum_marks,
          'admission_test', p.admission_test, 'accepted_alternatives', p.accepted_alternatives, 'application_url', p.application_url, 'program_url', p.program_url, 'admission_url', p.admission_url,
          'fee_note', p.fee_note, 'fee_source_url', p.fee_source_url, 'aid_note', p.aid_note, 'recognition_note', p.recognition_note, 'availability', p.availability,
          'source_url', p.source_url, 'source_type', p.source_type, 'last_verified_on', p.last_verified_on) order by p.campus nulls first, p.name)
        from public.university_programs p where p.university_id = u.id and p.program_family_id = f.id and p.is_public),
    'scholarships', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'source_url', s.source_url, 'source_type', s.source_type) order by s.name) from public.university_scholarships s where s.university_id = u.id), '[]'::jsonb))
  from public.universities u join public.program_families f on f.slug = p_prog and f.is_published
  where u.slug = p_uni and u.is_published and exists (select 1 from public.university_programs p where p.university_id = u.id and p.program_family_id = f.id and p.is_public)
$$;

create function public.public_resources(p_q text default null, p_category text default null, p_type text default null, p_subject text default null, p_program text default null,
                                        p_test text default null, p_free boolean default null, p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select r.id, r.slug, r.title, r.short_description, r.category, r.resource_type, r.subject, r.provider, r.access_type, r.difficulty, r.admission_test, r.is_featured,
           (r.url is null and r.file_path is not null) as is_download, r.last_checked_on, r.verification, r.cover_url, r.created_at
    from public.library_resources r
    where r.is_published
      and (nullif(p_category, '') is null or r.category = p_category)
      and (nullif(p_type, '') is null or r.resource_type = p_type)
      and (nullif(p_subject, '') is null or lower(r.subject) = lower(p_subject))
      and (nullif(p_test, '') is null or lower(r.admission_test) = lower(p_test))
      and (p_free is null or (p_free and r.access_type in ('free','free_signup')) or (not p_free))
      and (nullif(p_program, '') is null or exists (select 1 from public.program_resources pr join public.program_families f on f.id = pr.family_id where pr.resource_id = r.id and f.slug = p_program and f.is_published))
      and (nullif(btrim(p_q), '') is null or r.title ilike public._like(p_q) or r.short_description ilike public._like(p_q) or r.subject ilike public._like(p_q) or r.provider ilike public._like(p_q) or r.admission_test ilike public._like(p_q))
  )
  select jsonb_build_object('total', (select count(*) from base),
    'items', coalesce((select jsonb_agg(to_jsonb(s) - 'id' - 'created_at') from (select * from base order by is_featured desc, created_at desc, title limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) s), '[]'::jsonb))
$$;

create function public.public_resource_facets() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_object_agg(category, n) from (select category, count(*) n from public.library_resources where is_published group by 1) x), '{}'::jsonb),
    'types', coalesce((select jsonb_object_agg(resource_type, n) from (select resource_type, count(*) n from public.library_resources where is_published group by 1) x), '{}'::jsonb),
    'subjects', coalesce((select jsonb_agg(subject order by subject) from (select distinct subject from public.library_resources where is_published and subject is not null) x), '[]'::jsonb),
    'tests', coalesce((select jsonb_agg(admission_test order by admission_test) from (select distinct admission_test from public.library_resources where is_published and admission_test is not null) x), '[]'::jsonb))
$$;

create function public.public_resource(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(r) - 'id' - 'created_by' - 'is_published' - 'university_id' ||
    jsonb_build_object(
      'university', (select jsonb_build_object('slug', u.slug, 'name', u.name) from public.universities u where u.id = r.university_id and u.is_published),
      'programs', coalesce((select jsonb_agg(jsonb_build_object('slug', f.slug, 'name', f.name) order by f.name) from public.program_resources pr join public.program_families f on f.id = pr.family_id where pr.resource_id = r.id and f.is_published), '[]'::jsonb),
      'related', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'resource_type', x.resource_type, 'short_description', x.short_description) order by x.title)
        from (select distinct o.slug, o.title, o.resource_type, o.short_description from public.library_resources o
              where o.is_published and o.id <> r.id and (o.subject is not distinct from r.subject and r.subject is not null
                or exists (select 1 from public.program_resources a join public.program_resources b on a.family_id = b.family_id where a.resource_id = r.id and b.resource_id = o.id))
              limit 6) x), '[]'::jsonb))
  from public.library_resources r where r.slug = p_slug and r.is_published
$$;

create function public.public_collections() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'title', c.title, 'description', c.description,
      'items', (select jsonb_agg(jsonb_build_object('slug', r.slug, 'title', r.title, 'resource_type', r.resource_type) order by i.sort_order, r.title)
                from public.resource_collection_items i join public.library_resources r on r.id = i.resource_id where i.collection_id = c.id and r.is_published)) order by c.sort_order, c.title), '[]'::jsonb)
  from public.resource_collections c where c.is_published and exists (select 1 from public.resource_collection_items i join public.library_resources r on r.id = i.resource_id where i.collection_id = c.id and r.is_published)
$$;

create function public.public_search(p_q text, p_limit int default 20) returns jsonb language sql stable security definer set search_path = public as $$
  with q as (select btrim(left(coalesce(p_q, ''), 80)) as s),
  hits as (
    select 'program'::text as kind, f.name as title, '/programs/' || f.slug as path, f.short_description as snippet,
           case when lower(f.name) = lower(q.s) then 3 when f.name ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end as score
    from public.program_families f, q where f.is_published and char_length(q.s) >= 2
      and (f.name ilike public._like(q.s) or f.short_description ilike public._like(q.s) or exists (select 1 from unnest(f.career_paths || f.relevant_subjects) c where c ilike public._like(q.s))
           or exists (select 1 from public.program_family_aliases a where a.family_id = f.id and a.alias ilike public._like(q.s)))
    union all
    select 'university', u.name, '/universities/' || u.slug, concat_ws(', ', u.city, u.province), case when u.name ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end
    from public.universities u, q where u.is_published and char_length(q.s) >= 2 and (u.name ilike public._like(q.s) or u.city ilike public._like(q.s))
      and exists (select 1 from public.university_programs p where p.university_id = u.id and p.is_public)
    union all
    select 'offering', un.name || ': ' || p.name, '/universities/' || un.slug || '/programs/' || f.slug, concat_ws(', ', p.campus, p.duration), 1
    from public.university_programs p join public.universities un on un.id = p.university_id and un.is_published
      join public.program_families f on f.id = p.program_family_id and f.is_published, q
    where p.is_public and char_length(q.s) >= 2 and p.name ilike public._like(q.s)
    union all
    select 'resource', r.title, '/resources/' || r.slug, r.short_description, case when r.title ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end
    from public.library_resources r, q where r.is_published and char_length(q.s) >= 2
      and (r.title ilike public._like(q.s) or r.subject ilike public._like(q.s) or r.admission_test ilike public._like(q.s) or r.provider ilike public._like(q.s))
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'path', path, 'snippet', snippet) order by score desc, kind, title), '[]'::jsonb)
  from (select distinct on (path) * from hits order by path, score desc) h
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

create function public.public_sitemap_entries() returns table(path text, lastmod timestamptz) language sql stable security definer set search_path = public as $$
  select '/programs', coalesce(max(updated_at), now()) from public.program_families where is_published
  union all select '/programs/' || slug, updated_at from public.program_families where is_published
  union all select '/resources', coalesce(max(updated_at), now()) from public.library_resources where is_published
  union all select '/resources/' || slug, updated_at from public.library_resources where is_published
  union all select '/universities/' || u.slug, u.updated_at from public.universities u where u.is_published and exists (select 1 from public.university_programs p where p.university_id = u.id and p.is_public)
  union all select '/universities/' || u.slug || '/programs/' || f.slug, greatest(max(p.updated_at), f.updated_at)
            from public.university_programs p join public.universities u on u.id = p.university_id and u.is_published join public.program_families f on f.id = p.program_family_id and f.is_published
            where p.is_public group by u.slug, f.slug, f.updated_at
$$;

-- Let the read-only database workspace see the new tables.
select public._publish_official_offerings();
select public._dbw_grant_all();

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
revoke execute on function public._dbw_grant_all() from authenticated;
revoke execute on function public.guard_last_admin() from authenticated;
revoke execute on function public.audit_profile_change() from authenticated;
revoke execute on function public._like(text) from authenticated;
revoke execute on function public._slugify(text) from authenticated;
revoke execute on function public._redirect(text, text) from authenticated;
revoke execute on function public._slug_redirects() from authenticated;
revoke execute on function public._audit_publish() from authenticated;
revoke execute on function public._auto_link_offerings() from authenticated;
revoke execute on function public._publish_official_offerings() from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
grant execute on function public.brand_current() to anon;
grant execute on function public.public_programs(text, text, int, int) to anon;
grant execute on function public.public_program(text) to anon;
grant execute on function public.public_university(text) to anon;
grant execute on function public.public_university_program(text, text) to anon;
grant execute on function public.public_resources(text, text, text, text, text, text, boolean, int, int) to anon;
grant execute on function public.public_resource_facets() to anon;
grant execute on function public.public_resource(text) to anon;
grant execute on function public.public_collections() to anon;
grant execute on function public.public_search(text, int) to anon;
grant execute on function public.public_sitemap_entries() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
