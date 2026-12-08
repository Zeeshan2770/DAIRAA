# SEO recovery: Soft 404 and "Discovered – currently not indexed"

## What was wrong (found in the code)
1. `/ → /_home.html 200` is a non-forced rewrite. Netlify does not apply a rewrite when a real file exists, and `/` always has `index.html`, so `/` served the empty app shell (generic title, no canonical, empty `#root`). Fixed: the prerendered home page is now written to `index.html`; the neutral shell is `app-shell.html`.
2. `/* → /index.html 200` made every unknown URL answer 200 with an empty page (Soft 404). Fixed: only real app screens get the shell; everything else gets `/404.html` with status 404.
3. `scripts/prerender.mjs` exited 0 when Supabase variables were missing or an RPC failed, shipping a site with no university/program/resource pages and no sitemap. Fixed: on Netlify production builds it now fails the build (a failed build never replaces the live site). Set `PRERENDER_STRICT=1` to get the same locally.

Search Console's 136 URLs are "Discovered – currently not indexed": Google has not crawled them yet. Code can only make sure that what it finds is real. Crawl timing is Google's.

## Netlify setup
Site configuration → Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. The site address is taken from Netlify's `URL` automatically (override with `VITE_SITE_URL`, for example after adding a custom domain).

## Publishing new content
Pages are generated at build time. A university, program, resource or post published after the last deploy returns 404 on a direct visit until the next deploy. Create a Netlify build hook (Site configuration → Build & deploy → Build hooks) and call it after publishing, or on a daily schedule (for example a GitHub Action cron `curl -X POST <hook>`).

## After deploying
1. `view-source:` of `/`: title should read "DAIRA: universities, scholarships and mentors for students in Pakistan", with a canonical and an `<h1>`.
2. `curl -I https://dairaa.netlify.app/universities/does-not-exist` → `404`. `curl -I .../universities` → `200`.
3. `/sitemap.xml` and `/robots.txt` load; robots.txt has the `Sitemap:` line.
4. Search Console → URL Inspection → Live test on `/`, `/universities` and 3–4 university pages. Use "View tested page" and check the HTML and screenshot show real content, not a skeleton.
5. Sitemaps → resubmit `/sitemap.xml`. Page indexing → "Discovered – currently not indexed" → Validate fix.
6. Prioritise "Request indexing" for `/`, `/universities`, `/scholarships`, `/programs`.
7. Recheck weekly. Expect weeks, not days.

## Checks
`npm run seo:verify` audits `dist/` (titles, descriptions, canonicals, one h1, word count, JSON-LD, duplicates, sitemap, robots, simulated statuses) and writes `seo-report.csv`. `npm run build` runs it. Statuses are simulated from `_redirects`; they are not a live crawl.

## Known gaps
- `/events` and `/events/:slug` still render only in the browser (not in the sitemap).
- The app uses `createRoot`, which replaces the prerendered HTML on load. Switching to hydration would remove the risk of a crawler snapshotting a loading state.
- `vercel.json` still has a catch-all rewrite. Netlify ignores it.
