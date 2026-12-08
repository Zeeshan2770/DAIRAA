-- =====================================================================================
-- 0040  Team & Leadership enhancements
-- Builds on 0033 / 0037 (nothing is dropped or rebuilt):
--   * designations gain slug + category and are seeded with the 24-designation catalogue
--   * departments gain slug and are seeded with the 8 departments
--   * groups gain slug + description and are seeded with the 6 public groups
--   * people gain created_by and an "adult confirmed" attestation; nobody can be PUBLICLY listed without consent AND adult confirmation,
--     and a person linked to an under-18 account can never be listed (and is taken off the page if that flag is set later)
--   * page content gains title/subtitle/mission/approach/SEO fields; the suggested wording is added ONLY where the text is still the original default
--   * the team photo bucket now allows 5 MB (the browser enforces the 1000 x 1000 minimum: a database cannot read pixel sizes)
-- No people are created and no one is linked to an account by name. Existing records and relationships are preserved.
-- =====================================================================================
create function public._team_slugify(t text) returns text language sql immutable set search_path = public as $$
  select trim(both '-' from regexp_replace(lower(coalesce(t, '')), '[^a-z0-9]+', '-', 'g'))
$$;

-- ---------- designations ----------
alter table public.team_designations add column if not exists slug text, add column if not exists category text not null default 'team';
alter table public.team_designations drop constraint if exists team_designations_category_check;
alter table public.team_designations add constraint team_designations_category_check check (category in ('executive','directorate','team','other'));
update public.team_designations set slug = public._team_slugify(name) where slug is null;
create unique index if not exists team_designations_slug_uq on public.team_designations (slug);

-- ---------- departments ----------
alter table public.team_departments add column if not exists slug text;
update public.team_departments set slug = public._team_slugify(name) where slug is null;
create unique index if not exists team_departments_slug_uq on public.team_departments (slug);

-- ---------- groups ----------
alter table public.team_groups add column if not exists slug text, add column if not exists description text not null default '';
alter table public.team_groups drop constraint if exists team_groups_description_check;
alter table public.team_groups add constraint team_groups_description_check check (char_length(description) <= 300);
update public.team_groups set slug = public._team_slugify(name) where slug is null;
create unique index if not exists team_groups_slug_uq on public.team_groups (slug);

-- slug is filled automatically on insert
create function public.team_lookup_slug() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.slug is null or btrim(new.slug) = '' then new.slug := public._team_slugify(new.name); end if;
  if new.slug !~ '^[a-z0-9][a-z0-9-]{1,80}$' then raise exception 'A short name using letters and numbers is needed.'; end if;
  return new;
end $$;
create trigger team_designations_slug before insert or update of name, slug on public.team_designations for each row execute function public.team_lookup_slug();
create trigger team_departments_slug before insert or update of name, slug on public.team_departments for each row execute function public.team_lookup_slug();
create trigger team_groups_slug before insert or update of name, slug on public.team_groups for each row execute function public.team_lookup_slug();

-- ---------- seed catalogues (skipped when a row with that name or slug already exists) ----------
insert into public.team_designations (name, slug, category, description, sort_order)
select v.name, public._team_slugify(v.name), v.cat, v.descr, v.ord
from (values
  ('Founder & CEO','executive','Sets the vision and overall direction of DAIRA and leads the organisation.',10),
  ('Co-Founder','executive','Helped establish DAIRA and shares responsibility for its mission and growth.',20),
  ('Chief Operating Officer (COO)','executive','Leads day-to-day operations and keeps programmes running smoothly.',30),
  ('Chief Technology Officer (CTO)','executive','Leads the technology vision, platform engineering and digital security.',40),
  ('Chief Strategy Officer (CSO)','executive','Leads long-term strategy, planning and organisational partnerships.',50),
  ('Chief Financial Officer (CFO)','executive','Oversees financial planning, budgeting and responsible stewardship of resources.',60),
  ('Director of Programmes','directorate','Directs the design and delivery of DAIRA programmes.',110),
  ('Director of Mentorship','directorate','Directs the mentorship experience and the quality of mentor guidance.',120),
  ('Director of Community Engagement','directorate','Builds and supports the DAIRA community of students and volunteers.',130),
  ('Director of Partnerships','directorate','Develops relationships with institutions, organisations and supporters.',140),
  ('Director of Communications','directorate','Directs public communication, storytelling and outreach.',150),
  ('Director of Research','directorate','Directs research that keeps DAIRA''s work evidence-based and useful.',160),
  ('Director of Operations','directorate','Directs operational planning, processes and administration.',170),
  ('Director of Technology','directorate','Directs the development and maintenance of DAIRA''s digital platform.',180),
  ('Programme Manager','team','Manages the planning and delivery of one or more programmes.',210),
  ('Project Manager','team','Coordinates project timelines, tasks and delivery.',220),
  ('Department Lead','team','Leads a department and coordinates its members.',230),
  ('Team Lead','team','Leads a working team and supports its members.',240),
  ('Programme Coordinator','team','Coordinates programme logistics and participant support.',250),
  ('Community Coordinator','team','Coordinates community activities and volunteer participation.',260),
  ('Research Associate','team','Supports research, data gathering and analysis.',270),
  ('Communications Associate','team','Supports content, social media and outreach.',280),
  ('Technology Associate','team','Supports the development, testing and upkeep of the platform.',290),
  ('Team Member','team','Contributes to DAIRA''s mission as part of the team.',300)
) as v(name, cat, descr, ord)
where not exists (select 1 from public.team_designations d where lower(btrim(d.name)) = lower(v.name) or d.slug = public._team_slugify(v.name));

insert into public.team_departments (name, slug, description, sort_order)
select v.name, public._team_slugify(v.name), v.descr, v.ord
from (values
  ('Executive Leadership','Overall direction, strategy and governance of DAIRA.',10),
  ('Technology & Product Development','Builds and maintains the DAIRA platform and digital experience.',20),
  ('Programmes & Opportunities','Designs programmes and connects students with opportunities.',30),
  ('Mentorship & Guidance','Supports mentors and the guidance students receive.',40),
  ('Research & Partnerships','Research, institutional relationships and collaborations.',50),
  ('Community Engagement','Builds the student, volunteer and supporter community.',60),
  ('Communications & Marketing','Public communication, outreach and storytelling.',70),
  ('Operations & Administration','Planning, processes and day-to-day administration.',80)
) as v(name, descr, ord)
where not exists (select 1 from public.team_departments d where lower(btrim(d.name)) = lower(v.name) or d.slug = public._team_slugify(v.name));

insert into public.team_groups (name, slug, description, sort_order)
select v.name, public._team_slugify(v.name), v.descr, v.ord
from (values
  ('Top Leadership','The people who set DAIRA''s vision and direction.',10),
  ('Executive Team','The executive officers who lead DAIRA''s core functions.',20),
  ('Department Directors','Directors who lead DAIRA''s departments.',30),
  ('Programme Leadership','Managers and coordinators who deliver DAIRA programmes.',40),
  ('Team Members','The wider team that makes DAIRA''s work possible.',50),
  ('Mentors & Advisors','Mentors and advisors who guide DAIRA and its students.',60)
) as v(name, descr, ord)
where not exists (select 1 from public.team_groups g where lower(btrim(g.name)) = lower(v.name) or g.slug = public._team_slugify(v.name));

-- ---------- people: who created the record, and the adult attestation ----------
alter table public.team_members add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists adult_confirmed boolean not null default false;
-- Rows that were already visible before this migration are left as they are; they simply cannot be edited or published
-- until the administrator confirms the person is 18 or older (NOT VALID: checked for any new or changed row).
alter table public.team_members drop constraint if exists team_visible_needs_adult;
alter table public.team_members add constraint team_visible_needs_adult check (not is_visible or adult_confirmed) not valid;

create function public.team_member_defaults() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.created_by is null then new.created_by := auth.uid(); end if;
  if new.user_id is not null and new.is_visible and exists (select 1 from public.profiles p where p.id = new.user_id and p.is_minor) then
    raise exception 'This person''s DAIRA account is marked as under 18, so they cannot be listed publicly.';
  end if;
  return new;
end $$;
create trigger team_members_defaults before insert or update on public.team_members for each row execute function public.team_member_defaults();

-- If a linked account is later marked under 18, the person leaves the draft AND the live page straight away.
create function public.team_minor_safeguard() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.is_minor and not coalesce(old.is_minor, false) then
    update public.team_members set is_visible = false where user_id = new.id and is_visible;
    get diagnostics n = row_count;
    if n > 0 then update public.team_page_settings set published_snapshot = public._team_build_snapshot(), published_at = now() where id and published_snapshot is not null; end if;
  end if;
  return new;
end $$;
create trigger profiles_team_minor after update of is_minor on public.profiles for each row execute function public.team_minor_safeguard();

-- "listable" = visible, consent confirmed, adult confirmed, and not linked to an under-18 account
create function public._team_listable(m public.team_members) returns boolean language sql stable security definer set search_path = public as $$
  select m.is_visible and m.consent_confirmed and m.adult_confirmed
     and not exists (select 1 from public.profiles p where p.id = m.user_id and p.is_minor)
$$;

-- ---------- page content ----------
alter table public.team_page_settings add column if not exists subtitle text not null default '' check (char_length(subtitle) <= 200),
  add column if not exists mission text not null default '' check (char_length(mission) <= 300),
  add column if not exists approach text not null default '' check (char_length(approach) <= 400),
  add column if not exists seo_title text check (seo_title is null or char_length(seo_title) <= 70),
  add column if not exists seo_description text check (seo_description is null or char_length(seo_description) <= 170);
alter table public.team_page_settings drop constraint if exists team_page_settings_intro_check;
alter table public.team_page_settings add constraint team_page_settings_intro_check check (char_length(intro) <= 1200);

-- suggested wording: only where the page still has the original defaults
update public.team_page_settings set
  intro = 'DAIRA is built on a shared belief that every student deserves access to opportunities, guidance, and the resources needed to reach their potential. Our leadership and team structure brings together individuals interested in education, technology, mentorship, research, and community development. From developing our digital platform to connecting students with mentors and opportunities, every team function contributes to our mission.'
where id and intro = 'Every opportunity begins with people who believe in creating possibilities. Meet the individuals working together to make DAIRA''s vision a reality.';
update public.team_page_settings set subtitle = 'Connecting Potential. Creating Possibilities.' where id and subtitle = '';
update public.team_page_settings set mission = 'Connecting Potential. Creating Possibilities.' where id and mission = '';
update public.team_page_settings set approach = 'Collaborative leadership, meaningful mentorship, transparency, and student-centred impact.' where id and approach = '';
update public.team_page_settings set seo_title = 'Our Team & Leadership | DAIRA' where id and seo_title is null;
update public.team_page_settings set seo_description = 'Meet the leadership and team behind DAIRA: people working in education, technology, mentorship, research and community development.' where id and seo_description is null;

-- the page-content save now covers every field (the old two-field function stays for compatibility)
create function public.team_save_page(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can change the team page.'; end if;
  update public.team_page_settings set
    headline = btrim(coalesce(p ->> 'headline', headline)), subtitle = btrim(coalesce(p ->> 'subtitle', subtitle)), intro = btrim(coalesce(p ->> 'intro', intro)),
    mission = btrim(coalesce(p ->> 'mission', mission)), approach = btrim(coalesce(p ->> 'approach', approach)),
    seo_title = nullif(btrim(coalesce(p ->> 'seo_title', coalesce(seo_title, ''))), ''), seo_description = nullif(btrim(coalesce(p ->> 'seo_description', coalesce(seo_description, ''))), ''),
    draft_updated_at = clock_timestamp()
  where id;
end $$;
grant select (subtitle, mission, approach, seo_title, seo_description) on public.team_page_settings to authenticated;

-- ---------- snapshot: only listable people; new page fields; group descriptions ----------
create or replace function public._team_build_snapshot() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select headline, subtitle, intro, mission, approach, seo_title, seo_description into s from public.team_page_settings where id;
  return jsonb_build_object(
    'headline', s.headline, 'subtitle', s.subtitle, 'intro', s.intro, 'mission', s.mission, 'approach', s.approach,
    'seo_title', s.seo_title, 'seo_description', s.seo_description, 'generated_at', now(),
    'leaders', coalesce((select jsonb_agg(public._team_member_json(m.id) order by m.leadership_rank, m.sort_order, m.full_name)
        from public.team_members m where public._team_listable(m) and m.leadership_rank is not null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'members', mm.arr) order by g.sort_order, g.name)
        from public.team_groups g
        cross join lateral (select jsonb_agg(public._team_member_json(m.id) order by m.is_featured desc, m.sort_order, m.full_name) as arr
            from public.team_members m where public._team_listable(m) and m.leadership_rank is null and m.group_id = g.id) mm
       where g.is_active and mm.arr is not null), '[]'::jsonb),
    'ungrouped', coalesce((select jsonb_agg(public._team_member_json(m.id) order by m.is_featured desc, m.sort_order, m.full_name)
        from public.team_members m where public._team_listable(m) and m.leadership_rank is null
         and (m.group_id is null or not exists (select 1 from public.team_groups g where g.id = m.group_id and g.is_active))), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.sort_order, d.name)
        from public.team_departments d where d.is_active and exists (
          select 1 from public.team_member_departments x join public.team_members m on m.id = x.member_id
           where x.department_id = d.id and public._team_listable(m) and m.leadership_rank is null)), '[]'::jsonb));
end $$;

-- publishing refuses to go ahead while a "visible" person is not eligible
create or replace function public.publish_team_page() returns jsonb language plpgsql security definer set search_path = public as $$
declare snap jsonb; n int; bad int; del text[]; at timestamptz := clock_timestamp();
begin
  if not public.is_admin() then raise exception 'Only an administrator can publish the team page.'; end if;
  select count(*) filter (where public._team_listable(m)), count(*) filter (where m.is_visible and not public._team_listable(m)) into n, bad from public.team_members m;
  if bad > 0 then raise exception '% visible person(s) cannot be published yet: each needs public consent and an adult (18+) confirmation, and must not be linked to an under-18 account.', bad; end if;
  if n = 0 then raise exception 'Nothing to publish yet: make at least one eligible member visible first.'; end if;
  snap := public._team_build_snapshot();
  select coalesce(array_agg(p), '{}') into del from unnest((select pending_photo_deletes from public.team_page_settings where id)) p
   where position(p in snap::text) = 0 and not exists (select 1 from public.team_members where photo_path = p);
  update public.team_page_settings set published_snapshot = snap, published_at = at, published_by = auth.uid(), draft_updated_at = at,
         pending_photo_deletes = array(select x from unnest(pending_photo_deletes) x where not (x = any(del)))
   where id;
  perform public._admin_log('team.publish', null, jsonb_build_object('members', n));
  return jsonb_build_object('published_at', at, 'members', n, 'delete_paths', to_jsonb(del));
end $$;

-- ---------- photos: 5 MB ----------
update storage.buckets set file_size_limit = 5242880 where id = 'team-photos';

select public._dbw_grant_all();
revoke execute on function public._team_slugify(text) from public, anon, authenticated;
revoke execute on function public.team_lookup_slug() from public, anon, authenticated;
revoke execute on function public.team_member_defaults() from public, anon, authenticated;
revoke execute on function public.team_minor_safeguard() from public, anon, authenticated;
revoke execute on function public._team_listable(public.team_members) from public, anon, authenticated;
revoke execute on function public.team_save_page(jsonb) from public, anon;
grant execute on function public.team_save_page(jsonb) to authenticated;
