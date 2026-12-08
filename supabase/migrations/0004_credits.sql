-- DAIRA Digital Credit System. Public (even signed-out) read of enabled credits; admin-only writes; full audit trail.

create type public.credit_category as enum
  ('founder','project_lead','software_development','ui_ux_design','content_development','programme_coordination','community_contribution','technical_support');
create type public.credit_mode as enum ('compact','expanded');
create type public.credit_placement as enum ('bottom_right','bottom_left','footer');

create table public.credit_profiles (
  id smallint primary key default 1 check (id = 1),
  attribution_prefix text not null default 'Developed by' check (attribution_prefix in ('Developed by','Powered by','Designed by','Built by')),
  project_description text,
  copyright_text text,
  website_url text,
  updated_at timestamptz not null default now()
);
insert into public.credit_profiles(id) values (1);

create table public.credit_display_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,       -- off until an admin enters real contributors
  default_mode public.credit_mode not null default 'compact',
  placement public.credit_placement not null default 'bottom_right',
  visible_pages text[] not null default array['*'],   -- '*' = everywhere; otherwise route prefixes
  updated_at timestamptz not null default now()
);
insert into public.credit_display_settings(id) values (1);

create table public.credit_contributors (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 120),
  headline text,
  avatar_url text,
  profile_url text,
  portfolio_url text,
  website_url text,
  social_links jsonb not null default '[]',   -- [{"label":"LinkedIn","url":"https://..."}]
  display_order int not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index credit_contrib_order_idx on public.credit_contributors(display_order);

create table public.credit_contributions (
  id uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.credit_contributors(id) on delete cascade,
  category public.credit_category not null,
  description text,
  created_at timestamptz not null default now(),
  unique (contributor_id, category)
);

create table public.credit_audit_logs (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text,
  action text not null,
  old_row jsonb,
  new_row jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create or replace function public.audit_credit_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.credit_audit_logs(table_name, row_id, action, old_row, new_row, changed_by)
  values (tg_table_name, coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id')), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end, auth.uid());
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['credit_profiles','credit_display_settings','credit_contributors','credit_contributions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_credit_change()', t || '_audit', t);
  end loop;
  foreach t in array array['credit_profiles','credit_display_settings','credit_contributors'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_upd', t);
  end loop;
end $$;

alter table public.credit_profiles enable row level security;
alter table public.credit_display_settings enable row level security;
alter table public.credit_contributors enable row level security;
alter table public.credit_contributions enable row level security;
alter table public.credit_audit_logs enable row level security;

create policy cp_read on public.credit_profiles for select to anon, authenticated using (true);
create policy cp_admin on public.credit_profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cds_read on public.credit_display_settings for select to anon, authenticated using (true);
create policy cds_admin on public.credit_display_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cc_read on public.credit_contributors for select to anon, authenticated using (enabled or public.is_admin());
create policy cc_admin on public.credit_contributors for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ccn_read on public.credit_contributions for select to anon, authenticated
  using (exists (select 1 from public.credit_contributors c where c.id = contributor_id and (c.enabled or public.is_admin())));
create policy ccn_admin on public.credit_contributions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cal_admin on public.credit_audit_logs for select to authenticated using (public.is_admin());

grant select on public.credit_profiles, public.credit_display_settings, public.credit_contributors, public.credit_contributions to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Audit log is append-only for everyone, including admins.
revoke insert, update, delete on public.credit_audit_logs from authenticated;
revoke update, delete on public.live_session_attendance_audit from authenticated;

-- Public avatar bucket (contributor photos), admin-writable only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('credit-avatars', 'credit-avatars', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy credit_avatar_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'credit-avatars' and public.is_admin()) with check (bucket_id = 'credit-avatars' and public.is_admin());
