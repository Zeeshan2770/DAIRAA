-- =====================================================================================
-- DAIRA: publish everything so the first sitemap is complete. Run AFTER migrations 0001-0024,
-- the programs/resources seed and the article batches. Idempotent: safe to run again.
--  * Blog: publishes every draft article (batch 01 + batch 02). published_at = the moment you run this.
--    A blank author is shown as "DAIRA" (no personal author is invented).
--  * Programs, resources and universities: the seed already publishes them, including the SAT-LCAT shared
--    Drive folder (sharing rights confirmed by the DAIRA team). Its link is not machine-checked, so it stays
--    'unchecked' until an admin runs the link check.
--  * University offerings that cite an OFFICIAL source are made visible once (existing rule).
-- After running: trigger a Netlify deploy (build hook) so sitemap.xml and static pages are regenerated.
-- =====================================================================================
update public.blog_posts
   set status = 'published',
       published_at = coalesce(published_at, now()),
       author_name = case when btrim(author_name) = '' then 'DAIRA' else author_name end
 where status = 'draft' and btrim(body) <> '' and btrim(title) <> '';

-- SAT/LCAT shared Drive folder: the DAIRA team confirmed it may be shared, so it is published.
update public.library_resources
   set is_published = true, access_type = 'free', provider = coalesce(provider, 'DAIRA team'),
       title = 'SAT and LCAT preparation folder (shared Drive)',
       short_description = 'A Google Drive folder of SAT and LCAT preparation material gathered by the DAIRA team and shared with students.',
       description = 'A shared Google Drive folder of SAT and LCAT preparation material, collected by the DAIRA team and shared for students to use. Open the folder to see what it currently contains; files may be added or removed over time. Use it alongside the official test information from College Board and the university that sets the test.',
       attribution = 'Collected by the DAIRA team, who confirmed they may share it.'
 where slug = 'sat-lcat-preparation-drive-folder' and not is_published;

select public._publish_official_offerings();

-- Report (read-only)
select 'blog_posts published' as item, count(*) from public.blog_posts where status = 'published'
union all select 'program guides published', count(*) from public.program_families where is_published
union all select 'resources published', count(*) from public.library_resources where is_published
union all select 'universities published', count(*) from public.universities where is_published
union all select 'sitemap entries (catalogue)', count(*) from public.public_sitemap_entries();
