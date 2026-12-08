-- =====================================================================================
-- 0018  Public mentor profiles for the website
-- Admin-curated cards ("who will guide you") shown to visitors on the homepage and /mentors. This is deliberately
-- separate from mentor_profiles (the booking system): nothing becomes public unless an administrator publishes it,
-- and publishing requires confirming that the mentor agreed to a public listing. Photos live in a public bucket that
-- only administrators can write to. No function is added, so no lockdown block is needed.
-- =====================================================================================
create table public.public_mentors (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  headline text not null default '' check (char_length(headline) <= 160),
  bio text not null default '' check (char_length(bio) <= 1500),
  expertise text[] not null default '{}' check (cardinality(expertise) <= 12),
  languages text[] not null default '{}' check (cardinality(languages) <= 8),
  photo_path text check (photo_path is null or photo_path ~ '^[A-Za-z0-9._/-]{3,200}$'),
  photo_alt text check (char_length(photo_alt) <= 200),
  profile_url text check (profile_url is null or profile_url ~* '^https://[^\s]{4,300}$'),
  mentor_user_id uuid references public.profiles(id) on delete set null,
  sort_order int not null default 100,
  is_featured boolean not null default false,
  consent_confirmed boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint public_mentor_consent check (not is_published or consent_confirmed)
);
create index public_mentors_pub_idx on public.public_mentors(sort_order, full_name) where is_published;
create trigger public_mentors_updated before update on public.public_mentors for each row execute function public.set_updated_at();

alter table public.public_mentors enable row level security;
create policy pm_read_public on public.public_mentors for select to anon using (is_published);
create policy pm_read on public.public_mentors for select to authenticated using (is_published or public.is_admin());
create policy pm_admin on public.public_mentors for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.public_mentors to anon;
grant select, insert, update, delete on public.public_mentors to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mentor-photos', 'mentor-photos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy mentor_photo_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'mentor-photos' and public.is_admin()) with check (bucket_id = 'mentor-photos' and public.is_admin());
