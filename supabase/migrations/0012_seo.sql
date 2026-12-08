-- =====================================================================================
-- 0012  SEO and search visibility settings
--
-- Public, read-only to everyone (this is information search engines see anyway); only administrators can change it.
-- Used by (a) the build step that writes static HTML, sitemap.xml and robots.txt, and (b) the running site.
-- No analytics or search-ranking numbers are stored here: those need Google credentials and are not connected.
-- =====================================================================================
create table public.seo_settings (
  id boolean primary key default true check (id),
  site_name text not null default 'DAIRA' check (char_length(site_name) between 1 and 80),
  site_url text check (site_url is null or site_url ~ '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$'),
  default_description text check (char_length(default_description) <= 320),
  default_og_image text check (default_og_image is null or default_og_image ~ '^https://'),
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  organization_name text check (char_length(organization_name) <= 120),
  twitter_handle text check (twitter_handle is null or twitter_handle ~ '^@[A-Za-z0-9_]{1,15}$'),
  google_verification text check (google_verification is null or google_verification ~ '^[A-Za-z0-9_-]{10,120}$'),
  bing_verification text check (bing_verification is null or bing_verification ~ '^[A-Za-z0-9_-]{10,120}$'),
  updated_at timestamptz not null default now()
);
create table public.seo_pages (
  path text primary key check (path ~ '^/[a-z0-9/_-]*$' and char_length(path) <= 200),
  title text check (char_length(title) <= 120),
  description text check (char_length(description) <= 320),
  og_image text check (og_image is null or og_image ~ '^https://'),
  canonical_path text check (canonical_path is null or canonical_path ~ '^/[a-z0-9/_-]*$'),
  noindex boolean not null default false,
  json_ld jsonb check (json_ld is null or (jsonb_typeof(json_ld) = 'object' and pg_column_size(json_ld) < 10000)),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
create table public.seo_redirects (
  from_path text primary key check (from_path ~ '^/[a-z0-9/_-]*$' and char_length(from_path) <= 200),
  to_path text not null check (to_path ~ '^/[a-z0-9/_-]*$' and to_path <> from_path),
  status int not null default 301 check (status in (301, 302)),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create trigger seo_settings_updated before update on public.seo_settings for each row execute function public.set_updated_at();
create trigger seo_pages_updated before update on public.seo_pages for each row execute function public.set_updated_at();

alter table public.seo_settings enable row level security;
alter table public.seo_pages enable row level security;
alter table public.seo_redirects enable row level security;
create policy seo_settings_read on public.seo_settings for select to anon, authenticated using (true);
create policy seo_settings_write on public.seo_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy seo_pages_read on public.seo_pages for select to anon, authenticated using (true);
create policy seo_pages_write on public.seo_pages for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy seo_redirects_read on public.seo_redirects for select to anon, authenticated using (is_enabled or public.is_admin());
create policy seo_redirects_write on public.seo_redirects for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.seo_settings, public.seo_pages, public.seo_redirects to anon, authenticated;
grant update on public.seo_settings to authenticated;
grant insert, update, delete on public.seo_pages, public.seo_redirects to authenticated;

insert into public.seo_settings(id, site_name, default_description) values (true, 'DAIRA', 'DAIRA connects students to scholarships, mentors, courses and programmes. Connecting Potential. Creating Possibilities.');
