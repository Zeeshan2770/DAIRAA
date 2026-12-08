-- =====================================================================================
-- 0011  DAIRA Financial Assistance Program (DFAP)
--
-- Need-based discounts (25/50/75%) and fully sponsored (100%) DAIRA memberships. It is NOT tuition funding.
--
-- * The 100-point score is an assessment aid. Nothing is approved or rejected automatically; missing documents,
--   informal income and non-liquid assets never lower a person's chances by themselves.
-- * Applicants see their own application and its decision. Scores, recommendations and private notes are staff-only
--   (a separate table, so a student can never read them).
-- * Separation of duties: nobody reviews or decides their own application; the approver is never the recommender;
--   an appeal is decided by someone other than the original decider.
-- * Original decisions are never edited. Every decision and appeal is a new row.
-- * Documents live in a private bucket, readable only by the applicant and the staff on that application.
-- * The program is CLOSED until an administrator opens an application period.
-- =====================================================================================
create type public.dfap_status as enum ('draft','submitted','initial_review','info_required','financial_assessment','awaiting_approval','approved','partially_approved','rejected','withdrawn','expired');

-- ---------- configuration (all editable) ----------
create table public.dfap_levels (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,30}$'),
  name text not null check (char_length(name) between 2 and 80),
  percent int not null check (percent between 1 and 100),
  description text check (char_length(description) <= 500),
  eligibility_note text check (char_length(eligibility_note) <= 1000),
  max_months int not null default 12 check (max_months between 1 and 120),   -- longest membership this level can cover
  is_enabled boolean not null default true,
  sort_order int not null default 0
);
create table public.dfap_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  opens_on date not null,
  closes_on date,
  is_enabled boolean not null default true,
  note text check (char_length(note) <= 500),
  check (closes_on is null or closes_on >= opens_on)
);
create table public.dfap_criteria (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null,
  weight int not null check (weight between 0 and 100),
  description text,
  params jsonb not null default '{}',
  is_enabled boolean not null default true,
  sort_order int not null default 0
);
create table public.dfap_bands (
  id uuid primary key default gen_random_uuid(),
  min_score numeric(5,2) not null unique check (min_score between 0 and 100),
  label text not null check (char_length(label) between 2 and 80)
);
create table public.dfap_settings (
  id boolean primary key default true check (id),
  declaration_text text not null,
  privacy_text text not null,
  appeal_window_days int not null default 30 check (appeal_window_days between 1 and 365),
  info_request_days int not null default 30 check (info_request_days between 1 and 365),
  draft_expiry_days int not null default 90 check (draft_expiry_days between 7 and 730),
  renewal_window_days int not null default 60 check (renewal_window_days between 1 and 365),
  updated_at timestamptz not null default now()
);
create table public.dfap_staff (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  staff_role text not null check (staff_role in ('reviewer','administrator')),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.dfap_pools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  source_kind text not null check (source_kind in ('internal','donor','alumni','organisation')),
  source_name text check (char_length(source_name) <= 120),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  currency text not null default 'PKR' check (currency ~ '^[A-Z]{3}$'),
  max_memberships int check (max_memberships is null or max_memberships > 0),
  is_active boolean not null default true,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);

-- ---------- applications ----------
create table public.dfap_applications (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  applicant_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null default 'new' check (kind in ('new','renewal','changed_circumstances')),
  parent_id uuid references public.dfap_applications(id) on delete set null,
  status public.dfap_status not null default 'draft',
  resume_status public.dfap_status,
  period_id uuid references public.dfap_periods(id) on delete set null,
  plan_id uuid not null references public.plans(id) on delete restrict,
  duration_id uuid not null references public.plan_durations(id) on delete restrict,
  step int not null default 1 check (step between 1 and 10),
  data jsonb not null default '{}' check (pg_column_size(data) < 200000),
  info_request text,
  reviewer_id uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz,
  -- what the applicant may see about the outcome
  decision text check (decision in ('approved','partially_approved','rejected')),
  approved_percent int check (approved_percent between 0 and 100),
  student_contribution numeric(12,2),
  student_message text,
  decided_at timestamptz,
  membership_id uuid references public.memberships(id) on delete set null,
  declared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dfap_app_user_idx on public.dfap_applications(applicant_id);
create index dfap_app_status_idx on public.dfap_applications(status);
create index dfap_app_reviewer_idx on public.dfap_applications(reviewer_id);
create trigger dfap_app_updated before update on public.dfap_applications for each row execute function public.set_updated_at();

-- staff-only
create table public.dfap_assessments (
  application_id uuid primary key references public.dfap_applications(id) on delete cascade,
  score jsonb not null,
  total numeric(5,2) not null,
  band text,
  override_score numeric(5,2) check (override_score between 0 and 100),
  override_note text,
  override_by uuid references public.profiles(id) on delete set null,
  recommended_level_id uuid references public.dfap_levels(id) on delete set null,
  recommended_by uuid references public.profiles(id) on delete set null,
  recommendation_note text,
  recommended_at timestamptz,
  computed_at timestamptz not null default now()
);
create table public.dfap_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);
create table public.dfap_decisions (   -- append-only
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  seq int not null,
  outcome text not null check (outcome in ('approved','partially_approved','rejected')),
  level_id uuid references public.dfap_levels(id) on delete set null,
  percent int not null default 0,
  list_price numeric(12,2),
  nominal_value numeric(12,2) not null default 0,   -- value of the discount
  student_contribution numeric(12,2),
  pool_id uuid references public.dfap_pools(id) on delete set null,
  expenditure numeric(12,2) not null default 0,     -- money actually charged to a funding pool
  internal_note text not null,
  student_message text,
  is_override boolean not null default false,
  appeal_id uuid,
  decided_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (application_id, seq)
);
create table public.dfap_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  kind text not null check (kind in ('income_proof','salary_slip','pension','utility_bill','fee_challan','enrolment_proof','land_record','self_declaration','other')),
  file_path text not null check (char_length(file_path) <= 400),
  file_name text not null check (char_length(file_name) <= 200),
  size_bytes int check (size_bytes between 1 and 5242880),
  status text not null default 'submitted' check (status in ('submitted','verified','unclear','rejected')),
  reviewer_note text check (char_length(reviewer_note) <= 500),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index dfap_docs_idx on public.dfap_documents(application_id);
create table public.dfap_history (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  event text not null,
  from_status public.dfap_status,
  to_status public.dfap_status,
  note text,
  visible_to_applicant boolean not null default false,
  actor uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index dfap_hist_idx on public.dfap_history(application_id, created_at);
create table public.dfap_appeals (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  kind text not null check (kind in ('appeal','reassessment')),
  reason text not null check (char_length(reason) between 20 and 3000),
  status text not null default 'open' check (status in ('open','upheld','partly_upheld','dismissed')),
  decided_by uuid references public.profiles(id) on delete set null,
  decision_note text,
  student_message text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index dfap_one_open_appeal on public.dfap_appeals(application_id) where status = 'open';
alter table public.dfap_decisions add constraint dfap_decisions_appeal_fk foreign key (appeal_id) references public.dfap_appeals(id) on delete set null;
create table public.dfap_grants (    -- an approved discount waiting to be used on a membership purchase
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  duration_id uuid not null references public.plan_durations(id) on delete restrict,
  percent int not null check (percent between 1 and 99),
  status text not null default 'active' check (status in ('active','redeemed','expired','revoked')),
  valid_until timestamptz not null,
  payment_id uuid references public.payments(id) on delete set null,
  membership_id uuid references public.memberships(id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index dfap_one_active_grant on public.dfap_grants(user_id, plan_id) where status = 'active';
alter table public.payments add column grant_id uuid references public.dfap_grants(id) on delete set null;
create table public.dfap_allocations (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.dfap_pools(id) on delete restrict,
  application_id uuid not null references public.dfap_applications(id) on delete cascade,
  decision_id uuid references public.dfap_decisions(id) on delete set null,
  expenditure numeric(12,2) not null check (expenditure >= 0),
  nominal_value numeric(12,2) not null check (nominal_value >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.dfap_audit (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- Helpers
-- =====================================================================================
create or replace function public.is_dfap_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or coalesce((select staff_role = 'administrator' from public.dfap_staff where user_id = auth.uid()) and exists (select 1 from public.profiles where id = auth.uid() and status = 'active'), false)
$$;
create or replace function public.is_dfap_reviewer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_dfap_admin() or coalesce((select true from public.dfap_staff where user_id = auth.uid() and staff_role = 'reviewer') and exists (select 1 from public.profiles where id = auth.uid() and status = 'active'), false)
$$;
-- staff who may see everything about one application (never the applicant themself)
create or replace function public.dfap_staff_can(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dfap_applications x where x.id = a and x.applicant_id <> auth.uid()
    and (public.is_dfap_admin() or (x.reviewer_id = auth.uid() and public.is_dfap_reviewer())))
$$;
create or replace function public.can_view_dfap_app(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dfap_applications x where x.id = a and x.applicant_id = auth.uid()) or public.dfap_staff_can(a)
$$;
create or replace function public.dfap_doc_path_ok(p text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.can_view_dfap_app(((storage.foldername(p))[2])::uuid); exception when others then return false; end $$;

create or replace function public._dfap_audit(act text, ent text, eid text, det jsonb) returns void
language sql security definer set search_path = public as $$ insert into public.dfap_audit(actor, action, entity, entity_id, detail) values (auth.uid(), act, ent, eid, det) $$;
create or replace function public._dfap_log(a uuid, ev text, f public.dfap_status, t public.dfap_status, n text, vis boolean) returns void
language sql security definer set search_path = public as $$ insert into public.dfap_history(application_id, event, from_status, to_status, note, visible_to_applicant, actor) values (a, ev, f, t, n, vis, auth.uid()) $$;

create or replace function public.dfap_audit_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.dfap_audit(actor, action, entity, entity_id, detail)
  values (auth.uid(), tg_op, tg_table_name, coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id'), (to_jsonb(new) ->> 'user_id')),
    jsonb_build_object('old', case when tg_op <> 'INSERT' then to_jsonb(old) end, 'new', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return coalesce(new, old);
end $$;
create trigger audit_levels after insert or update or delete on public.dfap_levels for each row execute function public.dfap_audit_change();
create trigger audit_periods after insert or update or delete on public.dfap_periods for each row execute function public.dfap_audit_change();
create trigger audit_criteria after insert or update or delete on public.dfap_criteria for each row execute function public.dfap_audit_change();
create trigger audit_bands after insert or update or delete on public.dfap_bands for each row execute function public.dfap_audit_change();
create trigger audit_settings after update on public.dfap_settings for each row execute function public.dfap_audit_change();
create trigger audit_pools after insert or update or delete on public.dfap_pools for each row execute function public.dfap_audit_change();
create trigger audit_staff after insert or update or delete on public.dfap_staff for each row execute function public.dfap_audit_change();

-- decisions are append-only
create or replace function public.dfap_decisions_immutable() returns trigger
language plpgsql set search_path = public as $$
begin raise exception 'Decisions cannot be changed or deleted. Record a new decision instead.'; end $$;
create trigger dfap_decisions_lock before update or delete on public.dfap_decisions for each row execute function public.dfap_decisions_immutable();

-- =====================================================================================
-- Row level security
-- =====================================================================================
do $$ declare t text; begin
  foreach t in array array['dfap_levels','dfap_periods','dfap_criteria','dfap_bands','dfap_settings','dfap_staff','dfap_pools','dfap_applications','dfap_assessments','dfap_notes','dfap_decisions','dfap_documents','dfap_history','dfap_appeals','dfap_grants','dfap_allocations','dfap_audit'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

create policy lv_select on public.dfap_levels for select to authenticated using (is_enabled or public.is_dfap_admin());
create policy lv_write on public.dfap_levels for all to authenticated using (public.is_dfap_admin()) with check (public.is_dfap_admin());
create policy pe_select on public.dfap_periods for select to authenticated using (true);
create policy pe_write on public.dfap_periods for all to authenticated using (public.is_dfap_admin()) with check (public.is_dfap_admin());
create policy cr_select on public.dfap_criteria for select to authenticated using (public.is_dfap_reviewer());
create policy cr_write on public.dfap_criteria for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy bd_select on public.dfap_bands for select to authenticated using (public.is_dfap_reviewer());
create policy bd_write on public.dfap_bands for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy st_select on public.dfap_settings for select to authenticated using (true);
create policy st_write on public.dfap_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy staff_select on public.dfap_staff for select to authenticated using (user_id = auth.uid() or public.is_dfap_admin());
create policy pool_all on public.dfap_pools for all to authenticated using (public.is_dfap_admin()) with check (public.is_dfap_admin());
create policy app_select on public.dfap_applications for select to authenticated using (applicant_id = auth.uid() or public.dfap_staff_can(id));
create policy asm_select on public.dfap_assessments for select to authenticated using (public.dfap_staff_can(application_id));
create policy note_select on public.dfap_notes for select to authenticated using (public.dfap_staff_can(application_id));
create policy dec_select on public.dfap_decisions for select to authenticated using (public.dfap_staff_can(application_id));
create policy doc_select on public.dfap_documents for select to authenticated using (public.can_view_dfap_app(application_id));
create policy hist_select on public.dfap_history for select to authenticated using (public.dfap_staff_can(application_id) or (visible_to_applicant and exists (select 1 from public.dfap_applications x where x.id = application_id and x.applicant_id = auth.uid())));
create policy appeal_select on public.dfap_appeals for select to authenticated using (public.can_view_dfap_app(application_id));
create policy grant_select on public.dfap_grants for select to authenticated using (user_id = auth.uid() or public.is_dfap_admin());
create policy alloc_select on public.dfap_allocations for select to authenticated using (public.is_dfap_admin());
create policy audit_select on public.dfap_audit for select to authenticated using (public.is_admin());

grant select on public.dfap_levels, public.dfap_periods, public.dfap_criteria, public.dfap_bands, public.dfap_settings, public.dfap_staff, public.dfap_pools, public.dfap_applications, public.dfap_assessments,
  public.dfap_notes, public.dfap_decisions, public.dfap_documents, public.dfap_history, public.dfap_appeals, public.dfap_grants, public.dfap_allocations, public.dfap_audit to authenticated;
grant insert, update, delete on public.dfap_levels, public.dfap_periods, public.dfap_criteria, public.dfap_bands, public.dfap_pools to authenticated;
grant update on public.dfap_settings to authenticated;

-- ---------- private documents bucket: path = <applicant id>/<application id>/<uuid>-<file name> ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dfap-documents', 'dfap-documents', false, 5242880, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy dfap_doc_read on storage.objects for select to authenticated using (bucket_id = 'dfap-documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.dfap_doc_path_ok(name)));
create policy dfap_doc_write on storage.objects for insert to authenticated with check (bucket_id = 'dfap-documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================================
-- Scoring (an aid for reviewers, never a decision)
-- =====================================================================================
create or replace function public._jn(j jsonb, k text) returns numeric
language plpgsql immutable as $$ begin return coalesce((j ->> k)::numeric, 0); exception when others then return 0; end $$;
create or replace function public._clamp01(x numeric) returns numeric language sql immutable as $$ select greatest(0, least(1, x)) $$;

create or replace function public._dfap_score(a uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d jsonb; hh jsonb; inc jsonb; ex jsonb; ed jsonb; ci jsonb; ea jsonb; c record; frac numeric; basis text; items jsonb := '[]'; tw numeric := 0; pts numeric := 0;
  total_inc numeric := 0; size numeric; ess numeric; edu numeric; conc numeric; aid numeric; w numeric; s jsonb; stab numeric; band text; tot numeric; missing text[] := '{}'; ref numeric; lo numeric; hi numeric;
begin
  select data into d from public.dfap_applications where id = a;
  hh := d -> 'household'; inc := d -> 'income'; ex := d -> 'expenses'; ed := d -> 'education'; ci := d -> 'circumstances'; ea := d -> 'existing_aid';
  if hh is null then missing := missing || array['household']; end if; if inc is null then missing := missing || array['income']; end if; if ex is null then missing := missing || array['expenses']; end if; if ed is null then missing := missing || array['education']; end if;
  if inc is not null and jsonb_typeof(inc -> 'sources') = 'array' then
    select coalesce(sum(public._jn(x, 'monthly')), 0) into total_inc from jsonb_array_elements(inc -> 'sources') x;
  end if;
  size := greatest(public._jn(hh, 'size'), 1);
  ess := public._jn(ex,'food') + public._jn(ex,'electricity') + public._jn(ex,'gas') + public._jn(ex,'water') + public._jn(ex,'rent') + public._jn(ex,'transport') + public._jn(ex,'healthcare') + public._jn(ex,'education') + public._jn(ex,'debt') + public._jn(ex,'other');
  edu := public._jn(ed,'own') + public._jn(ed,'sibling') + public._jn(ed,'tuition') + public._jn(ed,'exam') + public._jn(ed,'transport') + public._jn(ed,'books');
  conc := public._jn(ed,'concessions');
  aid := 0;
  if ea is not null and jsonb_typeof(ea -> 'items') = 'array' then select coalesce(sum(public._jn(x, 'monthly')), 0) into aid from jsonb_array_elements(ea -> 'items') x; end if;
  for c in select * from public.dfap_criteria where is_enabled order by sort_order, key loop
    frac := null; basis := null;
    if c.key = 'income_per_person' then
      if inc is not null and hh is not null then ref := coalesce((c.params ->> 'ref')::numeric, 25000); frac := public._clamp01(1 - (total_inc / size) / ref); basis := format('%s per person per month against a reference of %s', round(total_inc / size), ref); end if;
    elsif c.key = 'essential_expenses' then
      if ex is not null and inc is not null then lo := coalesce((c.params ->> 'low')::numeric, 0.4); hi := coalesce((c.params ->> 'high')::numeric, 1.0);
        frac := public._clamp01(((ess / greatest(total_inc, 1)) - lo) / nullif(hi - lo, 0)); basis := format('essential expenses are %s%% of income', round(100 * ess / greatest(total_inc, 1))); end if;
    elsif c.key = 'dependents' then
      if hh is not null then ref := coalesce((c.params ->> 'ref_ratio')::numeric, 3); frac := public._clamp01((public._jn(hh,'dependents') / greatest(public._jn(hh,'earners'), 1)) / ref); basis := format('%s dependents for %s earning member(s)', public._jn(hh,'dependents'), greatest(public._jn(hh,'earners'), 1)); end if;
    elsif c.key = 'education_burden' then
      if ed is not null and inc is not null then ref := coalesce((c.params ->> 'ref')::numeric, 0.5); frac := public._clamp01(((greatest(edu - conc, 0)) / greatest(total_inc, 1)) / ref); basis := format('education costs after concessions are %s%% of income', round(100 * greatest(edu - conc, 0) / greatest(total_inc, 1))); end if;
    elsif c.key = 'income_stability' then
      if inc is not null then
        if total_inc <= 0 then frac := 1; basis := 'no regular income declared';
        else select sum(public._jn(x, 'monthly') * case x ->> 'stability' when 'stable' then 0 when 'variable' then 0.5 when 'seasonal' then 0.75 when 'irregular' then 1 else 0.5 end) / total_inc into stab from jsonb_array_elements(inc -> 'sources') x;
          frac := public._clamp01(stab); basis := 'income-weighted stability of each source'; end if; end if;
    elsif c.key = 'exceptional_circumstances' then
      ref := coalesce((c.params ->> 'max_flags')::numeric, 3);
      frac := public._clamp01(case when jsonb_typeof(ci -> 'flags') = 'array' then jsonb_array_length(ci -> 'flags') else 0 end / ref); basis := 'circumstances the applicant listed (reviewer judges the explanation)';
    elsif c.key = 'existing_assistance' then
      frac := case when edu <= 0 then 1 else 1 - public._clamp01(aid / edu) end; basis := 'share of education costs already covered by other assistance';
    end if;
    w := c.weight; tw := tw + w;
    s := jsonb_build_object('key', c.key, 'name', c.name, 'weight', c.weight, 'fraction', round(frac, 3), 'points', round(coalesce(frac, 0) * w, 2), 'basis', coalesce(basis, 'not enough information, or no scoring rule for this criterion'), 'computed', frac is not null);
    items := items || s; pts := pts + coalesce(frac, 0) * w;
  end loop;
  tot := case when tw = 0 then 0 else round(pts / tw * 100, 2) end;
  select label into band from public.dfap_bands where min_score <= tot order by min_score desc limit 1;
  return jsonb_build_object('criteria', items, 'total', tot, 'band', band, 'weights_total', tw, 'missing_sections', missing,
    'monthly_income', total_inc, 'per_person_income', round(total_inc / size, 2), 'note', 'Non-liquid assets and savings are shown to reviewers but never counted as cash by this score.');
end $$;

create or replace function public._dfap_assess(a uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s jsonb := public._dfap_score(a);
begin
  insert into public.dfap_assessments(application_id, score, total, band) values (a, s, (s ->> 'total')::numeric, s ->> 'band')
  on conflict (application_id) do update set score = excluded.score, total = excluded.total, band = excluded.band, computed_at = now();
end $$;

-- =====================================================================================
-- Applicant functions
-- =====================================================================================
create or replace function public.dfap_open() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dfap_periods p where p.is_enabled and p.opens_on <= current_date and (p.closes_on is null or p.closes_on >= current_date))
$$;

create or replace function public.start_dfap_application(p_plan uuid, p_duration uuid, p_kind text default 'new', p_parent uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); pr public.profiles; ex public.dfap_applications; par public.dfap_applications; per uuid; nid uuid; ref text;
begin
  select * into pr from public.profiles where id = uid and status = 'active';
  if not found then raise exception 'Sign in to apply.'; end if;
  if p_kind not in ('new','renewal','changed_circumstances') then raise exception 'Unknown application type.'; end if;
  if not exists (select 1 from public.plan_durations d join public.plans p on p.id = d.plan_id where d.id = p_duration and p.id = p_plan and d.is_enabled and p.is_active and not p.is_free) then raise exception 'Choose a paid membership that is currently available.'; end if;
  select * into ex from public.dfap_applications where applicant_id = uid and status in ('draft','submitted','initial_review','info_required','financial_assessment','awaiting_approval') order by created_at desc limit 1;
  if found then
    if ex.status = 'draft' then return ex.id; end if;
    raise exception 'You already have an application in progress (%).', ex.reference;
  end if;
  if not public.dfap_open() then raise exception 'The financial assistance program is not accepting applications right now.'; end if;
  if p_kind <> 'new' then
    select * into par from public.dfap_applications where id = p_parent and applicant_id = uid;
    if not found or par.status not in ('approved','partially_approved','rejected') then raise exception 'Choose one of your decided applications to build on.'; end if;
  end if;
  select id into per from public.dfap_periods where is_enabled and opens_on <= current_date and (closes_on is null or closes_on >= current_date) order by opens_on desc limit 1;
  ref := 'DFAP-' || to_char(now(), 'YYYY') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into public.dfap_applications(reference, applicant_id, kind, parent_id, period_id, plan_id, duration_id, data)
  values (ref, uid, p_kind, p_parent, per, p_plan, p_duration, jsonb_build_object('student', jsonb_build_object('education_level', pr.education_level, 'institution', pr.institution, 'country', pr.country)) || coalesce(case when p_kind <> 'new' then par.data - 'declaration' end, '{}'))
  returning dfap_applications.id into nid;
  perform public._dfap_log(nid, 'created', null, 'draft', p_kind, true);
  return nid;
end $$;

create or replace function public.save_dfap_section(a uuid, section text, content jsonb, p_step int default null) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid() for update;
  if not found then raise exception 'Application not found.'; end if;
  if x.status not in ('draft','info_required') then raise exception 'This application can no longer be edited.'; end if;
  if section not in ('student','household','income','expenses','education','assets','circumstances','existing_aid','declaration') then raise exception 'Unknown section.'; end if;
  if jsonb_typeof(content) <> 'object' or length(content::text) > 20000 then raise exception 'That section is too large or malformed.'; end if;
  if jsonb_path_exists(content, '$.** ? (@.type() == "number" && (@ < 0 || @ > 100000000))') then raise exception 'Amounts must be between 0 and 100,000,000.'; end if;
  update public.dfap_applications set data = jsonb_set(data, array[section], content, true), step = coalesce(least(greatest(p_step, 1), 10), step) where id = a;
end $$;

create or replace function public.add_dfap_document(a uuid, p_kind text, p_path text, p_name text, p_size int) returns uuid
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications; nid uuid;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid();
  if not found then raise exception 'Application not found.'; end if;
  if x.status not in ('draft','info_required') then raise exception 'Documents can be added while the application is a draft or when more information is requested.'; end if;
  if p_path not like auth.uid()::text || '/' || a::text || '/%' then raise exception 'Invalid file location.'; end if;
  if (select count(*) from public.dfap_documents where application_id = a) >= 20 then raise exception 'You can attach up to 20 files.'; end if;
  insert into public.dfap_documents(application_id, kind, file_path, file_name, size_bytes) values (a, p_kind, p_path, left(p_name, 200), p_size) returning dfap_documents.id into nid;
  perform public._dfap_log(a, 'document_added', null, null, p_kind, false);
  return nid;
end $$;

create or replace function public.remove_dfap_document(doc uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.dfap_documents d using public.dfap_applications x where d.id = doc and x.id = d.application_id and x.applicant_id = auth.uid() and x.status in ('draft','info_required') and d.status <> 'verified';
  if not found then raise exception 'This file cannot be removed.'; end if;
end $$;

create or replace function public.submit_dfap_application(a uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications; pr public.profiles; dc jsonb;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid() and status = 'draft' for update;
  if not found then raise exception 'Only a draft can be submitted.'; end if;
  select * into pr from public.profiles where id = x.applicant_id;
  if x.data -> 'household' is null or public._jn(x.data -> 'household', 'size') < 1 then raise exception 'Complete the household step (household size is required).'; end if;
  if x.data -> 'income' is null then raise exception 'Complete the household income step. If there is no income, say so there.'; end if;
  if x.data -> 'expenses' is null then raise exception 'Complete the household expenses step.'; end if;
  dc := x.data -> 'declaration';
  if coalesce((dc ->> 'accuracy')::boolean, false) is not true or coalesce((dc ->> 'privacy')::boolean, false) is not true then raise exception 'Please accept the accuracy declaration and the privacy notice.'; end if;
  if coalesce(btrim(dc ->> 'full_name'), '') = '' then raise exception 'Type your full name to sign the declaration.'; end if;
  if pr.is_minor and coalesce(btrim(dc ->> 'guardian_name'), '') = '' then raise exception 'Because you are under 18, a parent or guardian must be named in the declaration.'; end if;
  update public.dfap_applications set status = 'submitted', submitted_at = now(), declared_at = now() where id = a;
  perform public._dfap_assess(a);
  perform public._dfap_log(a, 'submitted', 'draft', 'submitted', null, true);
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active' union select user_id from public.dfap_staff where staff_role = 'administrator'), 'administration', 'New financial assistance application', x.reference, '/app/assistance');
end $$;

create or replace function public.resubmit_dfap(a uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid() and status = 'info_required' for update;
  if not found then raise exception 'No information has been requested.'; end if;
  update public.dfap_applications set status = coalesce(resume_status, 'initial_review'), resume_status = null, info_request = null where id = a;
  perform public._dfap_assess(a);
  perform public._dfap_log(a, 'info_provided', 'info_required', coalesce(x.resume_status, 'initial_review'), null, true);
  if x.reviewer_id is not null then perform public.notify_users(array[x.reviewer_id], 'administration', 'Applicant replied', x.reference, '/app/assistance'); end if;
end $$;

create or replace function public.withdraw_dfap_application(a uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid() and status in ('draft','submitted','initial_review','info_required','financial_assessment','awaiting_approval') for update;
  if not found then raise exception 'This application cannot be withdrawn.'; end if;
  update public.dfap_applications set status = 'withdrawn' where id = a;
  perform public._dfap_log(a, 'withdrawn', x.status, 'withdrawn', null, true);
end $$;

create or replace function public.file_dfap_appeal(a uuid, p_kind text, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications; win int; nid uuid;
begin
  select * into x from public.dfap_applications where id = a and applicant_id = auth.uid() for update;
  if not found or x.decision is null or x.status not in ('approved','partially_approved','rejected') then raise exception 'You can appeal only a decided application.'; end if;
  select appeal_window_days into win from public.dfap_settings;
  if x.decided_at < now() - make_interval(days => win) then raise exception 'The appeal window (% days) has passed. You can apply again if your circumstances changed.', win; end if;
  if p_kind not in ('appeal','reassessment') then raise exception 'Unknown request type.'; end if;
  begin insert into public.dfap_appeals(application_id, kind, reason) values (a, p_kind, p_reason) returning dfap_appeals.id into nid;
  exception when unique_violation then raise exception 'You already have an open appeal for this application.'; when check_violation then raise exception 'Please explain in at least 20 characters.'; end;
  perform public._dfap_log(a, p_kind || '_filed', null, null, null, true);
  perform public.notify_users(array(select pf.id from public.profiles pf where pf.role = 'admin' and pf.status = 'active' union select user_id from public.dfap_staff where staff_role = 'administrator'), 'administration', 'Financial assistance appeal', x.reference, '/app/assistance');
  return nid;
end $$;

-- =====================================================================================
-- Staff workflow
-- =====================================================================================
create or replace function public.set_dfap_staff(u uuid, r text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only a super administrator can manage assistance staff.'; end if;
  if r is null then delete from public.dfap_staff where user_id = u; return; end if;
  if r not in ('reviewer','administrator') then raise exception 'Unknown role.'; end if;
  if not exists (select 1 from public.profiles where id = u and status = 'active') then raise exception 'Person not found.'; end if;
  insert into public.dfap_staff(user_id, staff_role, added_by) values (u, r, auth.uid()) on conflict (user_id) do update set staff_role = excluded.staff_role;
end $$;

create or replace function public.assign_dfap_application(a uuid, rv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  if not public.is_dfap_admin() then raise exception 'Only an assistance administrator can assign applications.'; end if;
  select * into x from public.dfap_applications where id = a for update;
  if not found or x.status in ('draft','approved','partially_approved','rejected','withdrawn','expired') then raise exception 'This application cannot be assigned now.'; end if;
  if x.applicant_id = auth.uid() then raise exception 'You cannot manage your own application.'; end if;
  if rv = x.applicant_id then raise exception 'The applicant cannot review their own application.'; end if;
  if not exists (select 1 from public.dfap_staff where user_id = rv) and not exists (select 1 from public.profiles where id = rv and role = 'admin') then raise exception 'Choose a person who has been added as an assistance reviewer.'; end if;
  update public.dfap_applications set reviewer_id = rv, status = case when status = 'submitted' then 'initial_review' else status end where id = a;
  perform public._dfap_log(a, 'assigned', x.status, case when x.status = 'submitted' then 'initial_review' else x.status end, null, x.status = 'submitted');
  perform public._dfap_audit('assign', 'dfap_applications', a::text, jsonb_build_object('reviewer', rv));
  perform public.notify_users(array[rv], 'administration', 'Assistance application assigned to you', x.reference, '/app/assistance');
end $$;

create or replace function public.add_dfap_note(a uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dfap_staff_can(a) then raise exception 'Not allowed.'; end if;
  insert into public.dfap_notes(application_id, author_id, body) values (a, auth.uid(), p_body);
end $$;

create or replace function public.verify_dfap_document(doc uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d public.dfap_documents;
begin
  select * into d from public.dfap_documents where id = doc;
  if not found or not public.dfap_staff_can(d.application_id) then raise exception 'Not allowed.'; end if;
  if p_status not in ('verified','unclear','rejected') then raise exception 'Unknown status.'; end if;
  update public.dfap_documents set status = p_status, reviewer_note = left(p_note, 500), verified_by = auth.uid(), verified_at = now() where id = doc;
  perform public._dfap_log(d.application_id, 'document_' || p_status, null, null, null, false);
end $$;

create or replace function public.advance_dfap(a uuid, p_to public.dfap_status) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  if not public.dfap_staff_can(a) then raise exception 'Not allowed.'; end if;
  select * into x from public.dfap_applications where id = a for update;
  if not ((x.status = 'submitted' and p_to = 'initial_review') or (x.status = 'initial_review' and p_to = 'financial_assessment')) then raise exception 'That step is not allowed from %.', x.status; end if;
  update public.dfap_applications set status = p_to where id = a;
  perform public._dfap_log(a, 'status', x.status, p_to, null, true);
end $$;

create or replace function public.request_dfap_info(a uuid, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  if not public.dfap_staff_can(a) then raise exception 'Not allowed.'; end if;
  if coalesce(char_length(btrim(p_message)), 0) < 10 then raise exception 'Tell the applicant exactly what is needed (at least 10 characters).'; end if;
  select * into x from public.dfap_applications where id = a for update;
  if x.status not in ('submitted','initial_review','financial_assessment','awaiting_approval') then raise exception 'Information cannot be requested at this stage.'; end if;
  update public.dfap_applications set status = 'info_required', resume_status = case when x.status = 'submitted' then 'initial_review' else x.status end, info_request = p_message where id = a;
  perform public._dfap_log(a, 'info_requested', x.status, 'info_required', p_message, true);
  perform public.notify_users(array[x.applicant_id], 'administration', 'More information needed for your application', left(p_message, 140), '/app/assistance');
end $$;

create or replace function public.override_dfap_score(a uuid, p_score numeric, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dfap_staff_can(a) then raise exception 'Not allowed.'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 10 then raise exception 'Explain the override (at least 10 characters).'; end if;
  update public.dfap_assessments set override_score = p_score, override_note = p_note, override_by = auth.uid() where application_id = a;
  if not found then raise exception 'No assessment exists yet.'; end if;
  perform public._dfap_log(a, 'score_override', null, null, null, false);
  perform public._dfap_audit('score_override', 'dfap_assessments', a::text, jsonb_build_object('score', p_score));
end $$;

create or replace function public.recommend_dfap(a uuid, p_level uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications;
begin
  if not public.dfap_staff_can(a) then raise exception 'Not allowed.'; end if;
  select * into x from public.dfap_applications where id = a for update;
  if x.status <> 'financial_assessment' then raise exception 'Move the application to financial assessment first.'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 10 then raise exception 'Explain your recommendation (at least 10 characters).'; end if;
  if p_level is not null and not exists (select 1 from public.dfap_levels where id = p_level and is_enabled) then raise exception 'That assistance level is not available.'; end if;
  update public.dfap_assessments set recommended_level_id = p_level, recommended_by = auth.uid(), recommendation_note = p_note, recommended_at = now() where application_id = a;
  update public.dfap_applications set status = 'awaiting_approval' where id = a;
  perform public._dfap_log(a, 'recommended', 'financial_assessment', 'awaiting_approval', null, true);
end $$;

-- the single place where money-relevant effects of a decision happen
create or replace function public._dfap_apply(a uuid, outcome text, p_level uuid, p_pct int, p_pool uuid, p_student text, p_internal text, appeal uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications; lv public.dfap_levels; du public.plan_durations; pr public.plan_prices; pl public.dfap_pools; pct int := 0; list numeric; nominal numeric := 0; contrib numeric; exp numeric := 0; did uuid; nseq int; months numeric;
  mid uuid; rec public.dfap_assessments; ov boolean := false; st public.dfap_status; gid uuid;
begin
  select * into x from public.dfap_applications where id = a for update;
  select * into du from public.plan_durations where id = x.duration_id; select * into pr from public.plan_prices where duration_id = x.duration_id;
  list := coalesce(pr.amount, 0);
  if outcome = 'rejected' then
    pct := 0; contrib := list;
  else
    select * into lv from public.dfap_levels where id = p_level and is_enabled;
    if not found then raise exception 'Choose an enabled assistance level.'; end if;
    pct := coalesce(p_pct, lv.percent);
    if pct < 1 or pct > 100 then raise exception 'Percent must be between 1 and 100.'; end if;
    if outcome = 'approved' and pct <> lv.percent then raise exception 'An approval uses the level''s percentage. Use partial approval to give a different amount.'; end if;
    if outcome = 'partially_approved' and pct >= lv.percent then raise exception 'A partial approval must be below the level''s percentage.'; end if;
    months := case du.kind when 'years' then du.quantity * 12 when 'months' then du.quantity when 'days' then du.quantity / 30.0 else 1000000 end;
    if months > lv.max_months then raise exception 'This level covers memberships of at most % months; the requested membership is longer.', lv.max_months; end if;
    if x.membership_id is not null then raise exception 'A membership has already been issued for this application. Ask a super administrator to adjust it.'; end if;
    nominal := round(list * pct / 100, 2); contrib := list - nominal;
    if pct = 100 and p_pool is null then raise exception 'A fully sponsored membership must be charged to a funding pool.'; end if;
    if p_pool is not null then
      select * into pl from public.dfap_pools where id = p_pool and is_active for update;
      if not found then raise exception 'That funding pool is not available.'; end if;
      if pl.total_amount - coalesce((select sum(expenditure) from public.dfap_allocations where pool_id = p_pool), 0) < nominal then raise exception 'The pool does not have enough balance left.'; end if;
      if pl.max_memberships is not null and (select count(*) from public.dfap_allocations where pool_id = p_pool) >= pl.max_memberships then raise exception 'The pool has reached its membership limit.'; end if;
      exp := nominal;
    end if;
  end if;
  select * into rec from public.dfap_assessments where application_id = a;
  ov := outcome <> 'rejected' and rec.recommended_level_id is not null and rec.recommended_level_id <> p_level;
  select coalesce(max(d.seq), 0) + 1 into nseq from public.dfap_decisions d where d.application_id = a;
  insert into public.dfap_decisions(application_id, seq, outcome, level_id, percent, list_price, nominal_value, student_contribution, pool_id, expenditure, internal_note, student_message, is_override, appeal_id, decided_by)
  values (a, nseq, outcome, p_level, pct, list, nominal, contrib, p_pool, exp, p_internal, p_student, ov, appeal, auth.uid()) returning id into did;
  update public.dfap_grants set status = 'revoked' where application_id = a and status = 'active';
  st := case outcome when 'approved' then 'approved' when 'partially_approved' then 'partially_approved' else 'rejected' end;
  if outcome <> 'rejected' then
    if p_pool is not null then insert into public.dfap_allocations(pool_id, application_id, decision_id, expenditure, nominal_value, created_by) values (p_pool, a, did, exp, nominal, auth.uid()); end if;
    if pct = 100 then
      mid := public._activate(x.applicant_id, x.plan_id, x.duration_id, 'sponsored', null, auth.uid(), 'DFAP ' || x.reference,
        public._plan_snapshot(x.plan_id, x.duration_id, 0, 0, 0, coalesce(pr.currency, 'PKR')) || jsonb_build_object('list_price', list, 'granted', true, 'dfap', x.reference));
    else
      insert into public.dfap_grants(application_id, user_id, plan_id, duration_id, percent, valid_until) values (a, x.applicant_id, x.plan_id, x.duration_id, pct, now() + make_interval(months => lv.max_months));
    end if;
  end if;
  update public.dfap_applications set status = st, decision = outcome, approved_percent = pct, student_contribution = contrib, student_message = p_student, decided_at = now(), membership_id = coalesce(mid, membership_id) where id = a;
  perform public._dfap_log(a, 'decision', x.status, st, null, true);
  perform public._dfap_audit('decision', 'dfap_applications', a::text, jsonb_build_object('outcome', outcome, 'percent', pct, 'pool', p_pool, 'override', ov));
  perform public.notify_users(array[x.applicant_id], 'administration', 'Your financial assistance decision is ready', x.reference, '/app/assistance');
  return did;
end $$;

create or replace function public.decide_dfap(a uuid, outcome text, p_level uuid default null, p_pct int default null, p_pool uuid default null, p_student text default null, p_internal text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare x public.dfap_applications; rec public.dfap_assessments;
begin
  if not public.is_dfap_admin() then raise exception 'Only an assistance administrator can decide applications.'; end if;
  select * into x from public.dfap_applications where id = a;
  if not found or x.status <> 'awaiting_approval' then raise exception 'Only an application awaiting approval can be decided.'; end if;
  if x.applicant_id = auth.uid() then raise exception 'You cannot decide your own application.'; end if;
  select * into rec from public.dfap_assessments where application_id = a;
  if rec.recommended_by = auth.uid() then raise exception 'The person who recommended cannot also approve. Ask another administrator.'; end if;
  if outcome not in ('approved','partially_approved','rejected') then raise exception 'Unknown outcome.'; end if;
  if coalesce(char_length(btrim(p_internal)), 0) < 10 then raise exception 'Record the reasons for your decision (at least 10 characters).'; end if;
  return public._dfap_apply(a, outcome, p_level, p_pct, p_pool, p_student, p_internal, null);
end $$;

create or replace function public.resolve_dfap_appeal(ap uuid, outcome text, p_level uuid default null, p_pct int default null, p_pool uuid default null, p_student text default null, p_internal text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.dfap_appeals; x public.dfap_applications; last_decider uuid; st text; did uuid; dec_out text;
begin
  if not public.is_dfap_admin() then raise exception 'Only an assistance administrator can decide appeals.'; end if;
  select * into a from public.dfap_appeals where id = ap for update;
  if not found or a.status <> 'open' then raise exception 'No open appeal found.'; end if;
  select * into x from public.dfap_applications where id = a.application_id;
  if x.applicant_id = auth.uid() then raise exception 'You cannot decide your own appeal.'; end if;
  select decided_by into last_decider from public.dfap_decisions where application_id = x.id order by seq desc limit 1;
  if last_decider = auth.uid() then raise exception 'An appeal must be decided by someone other than the original decider.'; end if;
  if outcome not in ('upheld','partly_upheld','dismissed') then raise exception 'Unknown outcome.'; end if;
  if coalesce(char_length(btrim(p_internal)), 0) < 10 then raise exception 'Record the reasons (at least 10 characters).'; end if;
  if outcome <> 'dismissed' then
    dec_out := case when outcome = 'upheld' then 'approved' else 'partially_approved' end;
    did := public._dfap_apply(x.id, dec_out, p_level, p_pct, p_pool, p_student, p_internal, ap);
  end if;
  update public.dfap_appeals set status = outcome, decided_by = auth.uid(), decision_note = p_internal, student_message = p_student, decided_at = now() where id = ap;
  perform public._dfap_log(x.id, 'appeal_' || outcome, null, null, null, true);
  perform public._dfap_audit('appeal', 'dfap_appeals', ap::text, jsonb_build_object('outcome', outcome));
  if outcome = 'dismissed' then perform public.notify_users(array[x.applicant_id], 'administration', 'Your appeal was reviewed', x.reference, '/app/assistance'); end if;
end $$;

-- =====================================================================================
-- Reads: student dashboard and administration reports
-- =====================================================================================
create or replace function public.my_dfap() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); win int; res jsonb;
begin
  select renewal_window_days into win from public.dfap_settings;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'reference', x.reference, 'kind', x.kind, 'status', x.status, 'step', x.step, 'submitted_at', x.submitted_at, 'info_request', x.info_request,
      'plan', (select name from public.plans where id = x.plan_id), 'duration', (select label from public.plan_durations where id = x.duration_id),
      'decision', x.decision, 'approved_percent', x.approved_percent, 'student_contribution', x.student_contribution, 'student_message', x.student_message, 'decided_at', x.decided_at,
      'stage', case x.status when 'draft' then 0 when 'submitted' then 1 when 'initial_review' then 2 when 'info_required' then 2 when 'financial_assessment' then 3 when 'awaiting_approval' then 4 else 5 end,
      'membership_active', x.membership_id is not null,
      'grant', (select jsonb_build_object('percent', g.percent, 'status', g.status, 'valid_until', g.valid_until) from public.dfap_grants g where g.application_id = x.id order by g.created_at desc limit 1),
      'membership_expires', (select m.expires_at from public.memberships m where m.id = x.membership_id),
      'appeal_open', exists (select 1 from public.dfap_appeals p where p.application_id = x.id and p.status = 'open'),
      'can_appeal', x.decision is not null and x.status in ('approved','partially_approved','rejected') and x.decided_at > now() - make_interval(days => (select appeal_window_days from public.dfap_settings)) and not exists (select 1 from public.dfap_appeals p where p.application_id = x.id and p.status = 'open'),
      'renewal_eligible', x.status in ('approved','partially_approved') and exists (select 1 from public.memberships m where m.id = x.membership_id and (m.expires_at is null or m.expires_at < now() + make_interval(days => win))) and not exists (select 1 from public.dfap_applications y where y.applicant_id = uid and y.parent_id = x.id and y.status not in ('rejected','withdrawn','expired'))
    ) order by x.created_at desc), '[]') into res
  from public.dfap_applications x where x.applicant_id = uid;
  return res;
end $$;

create or replace function public.dfap_funding_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_dfap_admin() then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'pools', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'source_kind', p.source_kind, 'source_name', p.source_name, 'currency', p.currency, 'total', p.total_amount, 'is_active', p.is_active,
        'spent', coalesce(s.spent, 0), 'remaining', p.total_amount - coalesce(s.spent, 0), 'memberships', coalesce(s.n, 0), 'limit', p.max_memberships, 'nominal', coalesce(s.nominal, 0)) order by p.name)
      from public.dfap_pools p left join (select pool_id, sum(expenditure) spent, count(*) n, sum(nominal_value) nominal from public.dfap_allocations group by pool_id) s on s.pool_id = p.id), '[]'),
    'total_expenditure', coalesce((select sum(expenditure) from public.dfap_allocations), 0),
    'nominal_discount_value', coalesce((select sum(nominal_value) from public.dfap_decisions d where d.outcome <> 'rejected' and d.seq = (select max(seq) from public.dfap_decisions e where e.application_id = d.application_id)), 0),
    'unfunded_discount_value', coalesce((select sum(nominal_value - expenditure) from public.dfap_decisions d where d.outcome <> 'rejected' and d.seq = (select max(seq) from public.dfap_decisions e where e.application_id = d.application_id)), 0));
end $$;

create or replace function public.dfap_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_dfap_reviewer() then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'open', public.dfap_open(),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.dfap_applications where public.is_dfap_admin() or reviewer_id = auth.uid() group by status) z), '{}'),
    'by_band', coalesce((select jsonb_object_agg(coalesce(band, 'unscored'), n) from (select a.band, count(*) n from public.dfap_assessments a join public.dfap_applications x on x.id = a.application_id where public.is_dfap_admin() or x.reviewer_id = auth.uid() group by a.band) z), '{}'),
    'avg_days_to_decision', (select round(avg(extract(epoch from (decided_at - submitted_at)) / 86400)::numeric, 1) from public.dfap_applications where decided_at is not null and submitted_at is not null),
    'approval_rate_pct', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where decision <> 'rejected') / count(*), 1) end from public.dfap_applications where decision is not null));
end $$;

create or replace function public.expire_dfap() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; s public.dfap_settings;
begin
  select * into s from public.dfap_settings;
  for r in select id, status from public.dfap_applications where (status = 'draft' and updated_at < now() - make_interval(days => s.draft_expiry_days)) or (status = 'info_required' and updated_at < now() - make_interval(days => s.info_request_days)) loop
    update public.dfap_applications set status = 'expired' where id = r.id;
    insert into public.dfap_history(application_id, event, from_status, to_status, visible_to_applicant) values (r.id, 'expired', r.status, 'expired', true);
    n := n + 1;
  end loop;
  update public.dfap_grants set status = 'expired' where status = 'active' and valid_until < now();
  return n;
end $$;

-- =====================================================================================
-- Hook assistance into pricing and payment (replaces the 0010 versions)
-- =====================================================================================
drop function if exists public.purchase_options();
drop function if exists public._quote(uuid, uuid);

create or replace function public._quote(u uuid, d uuid) returns table(currency text, subtotal numeric, tax numeric, total numeric, promo boolean, renewal boolean, assist_pct int, list_total numeric, grant_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare pr public.plan_prices; du public.plan_durations; base numeric; is_promo boolean := false; is_renew boolean := false; fee numeric := 0; cur public.memberships; sub numeric; tx numeric; g public.dfap_grants; pc int := 0;
begin
  select * into pr from public.plan_prices where duration_id = d; select * into du from public.plan_durations where id = d;
  if pr is null or du is null then return; end if;
  base := pr.amount;
  if pr.promo_amount is not null and (pr.promo_starts_at is null or pr.promo_starts_at <= now()) and (pr.promo_ends_at is null or pr.promo_ends_at > now()) then base := pr.promo_amount; is_promo := true; end if;
  cur := public._current_membership(u);
  if cur.id is not null and cur.plan_id = du.plan_id then
    is_renew := true;
    if pr.renewal_amount is not null and not is_promo then base := pr.renewal_amount; end if;
  end if;
  if not exists (select 1 from public.memberships m where m.user_id = u and m.plan_id = du.plan_id and m.source = 'purchase') then fee := pr.one_time_fee; end if;
  sub := base + fee; tx := round(sub * pr.tax_rate / 100, 2);
  select * into g from public.dfap_grants x where x.user_id = u and x.plan_id = du.plan_id and x.duration_id = d and x.status = 'active' and x.valid_until > now();
  if found then pc := g.percent; end if;
  return query select pr.currency, round(sub * (100 - pc) / 100, 2), round(tx * (100 - pc) / 100, 2), round(sub * (100 - pc) / 100, 2) + round(tx * (100 - pc) / 100, 2), is_promo, is_renew, pc, sub + tx, g.id;
end $$;

create or replace function public.purchase_options()
returns table(plan_id uuid, plan_code text, plan_name text, tagline text, rank int, duration_id uuid, duration_label text, kind text, quantity int, currency text, subtotal numeric, tax numeric, total numeric, list_price numeric, promo boolean, promo_label text, renewal boolean, renewal_allowed boolean, blocked_reason text, assist_pct int)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); cur public.memberships; cur_rank int;
begin
  cur := public._current_membership(uid); cur_rank := coalesce((cur.snapshot #>> '{plan,rank}')::int, 0);
  return query
    select p.id, p.code, p.name, p.tagline, p.rank, d.id, d.label, d.kind, d.quantity, q.currency, q.subtotal, q.tax, q.total, pr.amount, q.promo,
      case when q.assist_pct > 0 then 'Financial assistance ' || q.assist_pct || '%' when q.promo then pr.promo_label end, q.renewal, d.renewal_allowed,
      case when p.rank < cur_rank then 'You already have a higher plan. You can switch when it ends.'
           when q.renewal and not d.renewal_allowed then 'This option cannot be renewed.' end, q.assist_pct
    from public.plans p join public.plan_durations d on d.plan_id = p.id and d.is_enabled join public.plan_prices pr on pr.duration_id = d.id and pr.purchasable
    cross join lateral public._quote(uid, d.id) q
    where p.is_active and not p.is_free and q.total > 0 order by p.rank, d.sort_order, d.created_at;
end $$;

create or replace function public.start_purchase(d uuid, prov text default 'bank_transfer') returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); du public.plan_durations; pl public.plans; pr public.payment_providers; q record; cur public.memberships; pid uuid; ex public.payments; ref text;
begin
  if not exists (select 1 from public.profiles where id = uid and status = 'active') then raise exception 'Sign in to buy a membership.'; end if;
  select * into du from public.plan_durations where id = d and is_enabled;
  if not found then raise exception 'This option is not available.'; end if;
  select * into pl from public.plans where id = du.plan_id and is_active and not is_free;
  if not found then raise exception 'This plan is not available.'; end if;
  if not exists (select 1 from public.plan_prices where duration_id = d and purchasable) then raise exception 'This option is not open for purchase.'; end if;
  select * into pr from public.payment_providers where code = prov and is_enabled and is_implemented;
  if not found then raise exception 'That payment method is not available.'; end if;
  if pr.kind = 'manual' and btrim(pr.instructions) = '' then raise exception 'Payment details have not been set up yet. Please try again later.'; end if;
  cur := public._current_membership(uid);
  if cur.id is not null and (cur.snapshot #>> '{plan,rank}')::int > pl.rank then raise exception 'You already have a higher plan. You can switch when it ends.'; end if;
  if cur.id is not null and cur.plan_id = pl.id and (cur.expires_at is null or not du.renewal_allowed) then raise exception 'This membership cannot be renewed now.'; end if;
  select * into q from public._quote(uid, d);
  if q.total is null or q.total <= 0 then raise exception 'This option has no price set.'; end if;
  select * into ex from public.payments where user_id = uid and duration_id = d and provider = prov and status in ('awaiting_payment','awaiting_verification') order by created_at desc limit 1;
  if found then return ex.id; end if;
  ref := 'DP-' || to_char(now(), 'YYMM') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into public.payments(reference, user_id, plan_id, duration_id, provider, currency, subtotal, tax_amount, total, grant_id, intent)
  values (ref, uid, pl.id, d, prov, q.currency, q.subtotal, q.tax, q.total, q.grant_id,
    public._plan_snapshot(pl.id, d, q.total, q.subtotal, q.tax, q.currency) || jsonb_build_object('promo', q.promo, 'renewal', q.renewal) || case when q.assist_pct > 0 then jsonb_build_object('assistance_percent', q.assist_pct, 'list_total', q.list_total) else '{}' end)
  returning id into pid;
  return pid;
end $$;

create or replace function public._settle_payment(pay uuid, received numeric, verifier uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.payments; mid uuid; rc text;
begin
  select * into p from public.payments where id = pay for update;
  if not found then raise exception 'Payment not found.'; end if;
  if p.status = 'verified' then return (select id from public.memberships where payment_id = pay limit 1); end if;
  if p.status not in ('awaiting_verification','awaiting_payment') then raise exception 'This payment cannot be verified (status: %).', p.status; end if;
  if received is null or received < p.total then raise exception 'The amount received (%) is less than the price (%).', coalesce(received::text, 'none'), p.total; end if;
  rc := 'DR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.receipt_seq')::text, 6, '0');
  update public.payments set status = 'verified', received_amount = received, verified_by = verifier, verified_at = now(), receipt_no = rc where id = pay;
  mid := public._activate(p.user_id, p.plan_id, p.duration_id, 'purchase', pay, verifier, null, p.intent);
  if p.grant_id is not null then
    update public.dfap_grants set status = 'redeemed', payment_id = pay, membership_id = mid, redeemed_at = now() where id = p.grant_id and status in ('active','expired');
    update public.dfap_applications set membership_id = mid where id = (select application_id from public.dfap_grants where id = p.grant_id);
  end if;
  return mid;
end $$;

-- ---------- seed: launch configuration (every value is editable; the program stays closed until a period is opened) ----------
insert into public.dfap_levels(code, name, percent, description, sort_order) values
  ('level_1', 'Level 1 — 25% assistance', 25, 'A quarter off your membership', 1), ('level_2', 'Level 2 — 50% assistance', 50, 'Half off your membership', 2),
  ('level_3', 'Level 3 — 75% assistance', 75, 'Three quarters off your membership', 3), ('level_4', 'Level 4 — sponsored membership', 100, 'A fully sponsored membership', 4);
insert into public.dfap_criteria(key, name, weight, description, params, sort_order) values
  ('income_per_person', 'Household income relative to household size', 25, 'Monthly income per household member against a reference amount', '{"ref": 25000}', 1),
  ('essential_expenses', 'Essential expenses', 20, 'Essential spending as a share of income', '{"low": 0.4, "high": 1.0}', 2),
  ('dependents', 'Financial dependents', 15, 'Dependents per earning member', '{"ref_ratio": 3}', 3),
  ('education_burden', 'Education financial burden', 15, 'Education costs (after concessions) as a share of income', '{"ref": 0.5}', 4),
  ('income_stability', 'Income stability', 10, 'How stable the household income sources are', '{}', 5),
  ('exceptional_circumstances', 'Exceptional circumstances', 10, 'Circumstances the applicant listed', '{"max_flags": 3}', 6),
  ('existing_assistance', 'Existing financial assistance', 5, 'Education costs already covered by other support', '{}', 7);
insert into public.dfap_bands(min_score, label) values (80, 'Very high financial need'), (65, 'High financial need'), (45, 'Moderate financial need'), (0, 'Lower assessed financial need');
insert into public.dfap_settings(id, declaration_text, privacy_text) values (true,
  'I declare that the information I have given is true and complete to the best of my knowledge. I understand that DAIRA may ask me for more information, that giving false information can lead to my application being refused or any assistance being withdrawn, and that assistance applies only to DAIRA memberships and services.',
  'DAIRA collects this information only to assess your request for financial assistance. It is visible to you and to the small number of DAIRA staff assigned to review it, and is kept confidential. Documents are stored privately. Your application never affects your access to DAIRA''s free features, and the information is not used for any other purpose.');

-- ---------- scheduled job ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('daira-expire-dfap', '40 * * * *', 'select public.expire_dfap()');
  else
    raise notice 'pg_cron is not available: schedule  select public.expire_dfap()  hourly yourself.';
  end if;
exception when others then
  raise notice 'Could not schedule DFAP expiry automatically (%). Schedule public.expire_dfap() hourly.', sqlerrm;
end $$;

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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
  end if;
end $$;
