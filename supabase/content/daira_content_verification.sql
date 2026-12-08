-- Read-only checks for migration 0020. Run in the Supabase SQL editor AFTER applying 0020. Changes nothing.
select 'seo_pages total' as check, count(*)::text as result from public.seo_pages
union all select 'seo_pages noindex', count(*)::text from public.seo_pages where noindex
union all select 'seo titles over 70 chars', count(*)::text from public.seo_pages where char_length(title) > 70
union all select 'seo descriptions over 160 chars', count(*)::text from public.seo_pages where char_length(description) > 160
union all select 'seo pages missing a description', count(*)::text from public.seo_pages where coalesce(description, '') = '' and not noindex
union all select 'assistant knowledge entries (enabled)', count(*)::text from public.assistant_knowledge where is_enabled
union all select 'blog posts: draft', count(*)::text from public.blog_posts where status = 'draft'
union all select 'blog posts: published (must be reviewed by you)', count(*)::text from public.blog_posts where status = 'published'
union all select 'RLS disabled on SEO/content tables (must be 0)', count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('seo_pages','seo_settings','seo_redirects','blog_posts','assistant_knowledge') and not c.relrowsecurity
union all select 'duplicate seo paths (must be 0)', (count(*) - count(distinct path))::text from public.seo_pages
union all select 'posts missing seo fields', count(*)::text from public.blog_posts where coalesce(seo_title, '') = '' or coalesce(seo_description, '') = '';
