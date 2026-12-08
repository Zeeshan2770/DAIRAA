# Programs, university catalogue and learning resources — final report

Written to be honest, not impressive. "Tested" means run in this build environment (scratch PostgreSQL 16, a headless browser against a mocked API). Nothing here has been run on a real Supabase project.

## 1. What was inspected first
`docs/PROGRAMS_AUDIT.md`: the existing `universities`, `university_programs`, `university_scholarships`, `learning_resources` (members-only hub), `blog_posts`, `seo_*` tables, the public RPC pattern, the Markdown renderer and prerender script. Existing tables were **extended, not duplicated**.

## 2. Database (migration `0024_programs_resources.sql`, copy at `DAIRA_PROGRAMS_RESOURCES.sql`)
New: `program_families`, `program_family_aliases`, `program_relations`, `library_resources`, `program_resources`, `resource_collections` (+items), `source_verifications` (append-only). Extended: `university_programs` (family link, official title, study mode, eligibility, tests, URLs, fee note, availability, `last_verified_on`, `is_public`, `public_reviewed`). Apply **either** the migration **or** the root file, never both.

## 3. Program families vs university offerings
A family (e.g. MBBS) is general guidance and never claims a university offers it. An offering is a university-specific row with its own source, availability and verification date. A family page lists only universities with a **public** offering linked to it.

## 4. Seed data
20 families, 10 resources, 62 program–resource links, 26 related-program links, 2 collections. Against the universities seed: 127 existing listings linked by **exact** normalised name or alias (nothing fuzzy), 100 of them public and linked; 307 public listings overall. Re-running the seed changes nothing. Every family is `general_guidance` with no verification date.

## 5. Visibility rules
Visitors read only through whitelisted `public_*` functions (tables closed to anon). Official-sourced listings were made public once; secondary-sourced stay hidden until an administrator reviews them, and a re-run never re-publishes something an administrator hid. Draft families, resources, universities and collections are never returned.

## 6. Public pages
Six routes with search, filters, pagination, breadcrumbs, loading/empty/not-found states. Labels: "General guidance", "Not yet verified", source type, last-verified date, "Link not yet checked", "Opens another site", Download button only when a stored file exists.

## 7. Search
Programs, resources and `public_search` use case-insensitive substring matching (ILIKE) over names, aliases, subjects, careers, tests. **No typo tolerance and no relevance ranking beyond name-prefix.** "Most useful by engagement" was deliberately not built: no real engagement data exists.

## 8. SEO and redirects
Per-page title/description/canonical/JSON-LD (BreadcrumbList, WebPage, FAQPage, CollegeOrUniversity). Build-time prerender writes static HTML for every published catalogue page, `sitemap.xml` with `lastmod`, and `dist/_redirects`. **The sitemap and static pages are a snapshot at build time**: rebuild after publishing. Slug changes on published rows write 301 rows to `seo_redirects` (chains flattened, loops removed). In the browser an old address is followed via that table (client-side). On **Netlify** the build merges the redirect rows into `dist/_redirects` ahead of the app rules (verified by running the build step against a mock API; not tested on a real Netlify site), so old addresses get a true HTTP 301. The browser fallback still works if a redirect was added after the last deploy.

## 9. Admin screens (Manage → Programs & resources, admin only)
Resources (edit, upload to `library-files`, link to guides, link-check history), program guides (all fields, FAQs, sources, aliases), university listings (link/unlink, visibility, availability, verification, bulk "link exact matches" and "show official-sourced"), collections, CSV import with a preview before commit (imports are drafts, duplicates and bad rows reported, nothing overwritten), redirects. **These screens compile and follow existing patterns but were not exercised in a browser**: they need a signed-in admin on a real project.

## 10. Verification honesty
No resource URL could be fetched from this environment. All 10 seeded resources are `unchecked`; all 10 are published and show "Link not yet checked". The supplied SAT-LCAT Drive folder is published too (the DAIRA team confirmed sharing rights); its contents could not be inspected here, so no file is described and it stays `unchecked`.

## 11. Articles
The 11 supplied articles are imported as **drafts** by `supabase/content/daira_articles_batch01.sql` (idempotent, no fabricated authors or dates). The safe-Markdown renderer was extended (headings, lists, quotes, tables, table of contents, reading time).

## 12. Tests run
- Database: 1248/1248 security checks pass (120 new for 0024: anon access, RLS, slug redirects/chains/loops, import preview/commit, verification rules, audit rows, storage bucket, exact-match linking).
- Unit tests: 100+ pass (new: catalogue helpers, CSV parser, markdown renderer).
- Browser (headless, mocked API): 6 public routes plus not-found states, light and dark, desktop and 375 px, with data and with empty results: 0 axe violations, no horizontal overflow, no page errors.
- Prerender against a mock API: pages, sitemap `lastmod`, `_redirects`, HTML escaping verified.

## 13. Not done / limits
No typo-tolerant search; no engagement ranking; no real payment or hosting verification; resource links unchecked; fees, deadlines, requirements and scholarships were **not invented**: where the source data lacks them the page shows nothing. Only 20 priority families exist; further families go in later batches via the admin screen or `data/programs/families.py` and `scripts/build-programs-seed.py`.

## 14. Needs your action
Apply 0024, run the seeds in order (SETUP.md), create/confirm the `library-files` bucket, run `npm run links:check`, review hidden secondary-sourced listings, publish guides after a human read, rebuild with `VITE_SITE_URL` so the sitemap is written, set the three Netlify environment variables and trigger a deploy after publishing (SETUP.md).

## 15. Risks
Guides are general text written without a subject-expert review: have an advisor read each before publishing. Aliases/exact matching can leave real offerings unlinked (safe failure). Everything above that says "not tested on a real Supabase project" is exactly that.
