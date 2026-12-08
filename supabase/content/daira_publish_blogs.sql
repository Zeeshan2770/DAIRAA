-- Publishes every drafted blog article (the 3 from the content migration, batch 01: 11 posts, batch 02: 29 posts). Blog only; nothing else is touched.
-- Run AFTER the article batches. Safe to run again. Posts with an empty title or body are skipped.
-- published_at = the moment you run this; a blank author is shown as "DAIRA". Run it as the service role / SQL editor (the guard trigger lets admins and the SQL editor publish).
-- Afterwards trigger a Netlify/Vercel deploy so sitemap.xml and the static blog pages are regenerated.
update public.blog_posts
   set status = 'published',
       published_at = coalesce(published_at, now()),
       author_name = case when btrim(author_name) = '' then 'DAIRA' else author_name end
 where status = 'draft' and btrim(body) <> '' and btrim(title) <> '';

select status, count(*) from public.blog_posts group by status order by status;
