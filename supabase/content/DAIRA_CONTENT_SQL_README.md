# DAIRA content and SEO population: SQL guide

Nothing here was run against your Supabase project. You apply it yourself.

## Files
| File | What it is |
|---|---|
| `supabase/migrations/0020_content_population.sql` | The real migration. Apply this one (it is also included in `supabase/all_in_one.sql`). |
| `supabase/content/daira_complete_content_population.sql` | Identical copy of 0020 for running by hand in the SQL editor. |
| `supabase/content/daira_seo_population.sql` | Only the SEO part (section 1 of 0020), if you want just that. |
| `supabase/content/daira_content_verification.sql` | Read-only checks to run afterwards. |

Run **either** the migration **or** the copy, not both (running twice is harmless: every insert skips rows that already exist).

## What it does
1. **SEO pages**: adds titles/descriptions for `/blog`, `/verify-certificate`, `/register`, and marks sign-in and utility pages (`/login`, `/forgot-password`, `/reset-password`, `/verify`, `/suspended`, `/unauthorized`, `/session-expired`, `/sign-out`) `noindex`. The eight main public pages already have copy in `src/content/publicPages.json`, which the build step uses, so they are not duplicated here.
2. **Assistant knowledge**: 11 factual entries about features that exist in this app (what DAIRA is, roles, mentor approval, opportunities, university tools, courses and certificates, live classes, membership limits, financial assistance, safety and privacy, contact). The assistant may only answer from these and from your plan data.
3. **Blog**: 3 evergreen guidance posts saved as **drafts**. They are not public until you publish them. Read and edit them first.

## Safety properties
Additive only: no DROP, TRUNCATE, DELETE or schema change. Never overwrites a row you edited (`ON CONFLICT DO NOTHING` / `WHERE NOT EXISTS`). Does not touch RLS. Contains no contact details, statistics, testimonials, prices, deadlines, opportunities or legal claims. The migration test suite checks that no email address or phone number appears in the seeded text.

## After applying
Run `daira_content_verification.sql`. Expected: 3 drafts, 0 RLS-disabled tables, 0 duplicate paths, 0 over-length titles/descriptions.

## Undo
Delete the rows yourself in the admin screens (SEO Centre, Blog, Assistant settings). Nothing else depends on them.

## Publishing blogs and opportunities (13 Nov 2026)
| File | What it does |
|---|---|
| `supabase/content/daira_publish_blogs.sql` | Publishes every draft blog post (blog only). |
| `supabase/migrations/0028_opportunities_import.sql` | Adds 43 opportunities (29 from the LUMS plan, 14 verified on 2026-11-13), all **unpublished**. Rebuild with `python3 scripts/build-opportunities-sql.py .` from the sources in `data/content/opportunities/`. |
| `supabase/content/daira_opportunities_publish.sql` | Publishes the 25 that are open today: 18 from the plan plus the 7 high-confidence verified rows. The 7 medium-confidence rows stay unpublished until checked. Run after 0028. |
Nothing here was run against a live Supabase project.

## SEO module, fully filled (13 Nov 2026)
`supabase/migrations/0029_seo_complete.sql` (copy: `supabase/content/daira_seo_complete.sql`; rebuild with `python3 scripts/build-seo-sql.py .`) fills every blank field of the admin SEO module for 16 public pages: title, description, canonical path and structured data (the homepage keeps its richer built-in graph). It only fills blanks and keeps anything an administrator saved. Titles are 20–60 and descriptions 70–160 characters, so the Health tab's length and uniqueness checks pass.
Still empty because they need real values from the site owner: site address, social preview image, logo, X/Twitter handle, Google and Bing verification codes. Nothing was invented for them.

## Social profiles, logo and social image (13 Nov 2026)
`supabase/migrations/0030_seo_social_profiles.sql` (copy: `supabase/content/daira_seo_social_profiles.sql`) sets the site address to https://dairaa.netlify.app (only if blank) and adds Facebook, Instagram, GitHub and WhatsApp links to `seo_settings` (X keeps using the handle field). Run it before using Manage → SEO → Site settings, otherwise saving the social links fails with a clear message.
In the admin: the logo and social preview image are uploaded with an "Upload image" button (same uploader and media library as the Brand studio; paste-a-link stays as a fallback). Each social field checks what you type live (a handle, a number or a pasted link all work) and a footer preview shows the animated buttons. The public footer shows only the profiles that are set; the homepage and the built static HTML list them as the organisation's `sameAs` profiles.
Also set `VITE_SITE_URL=https://dairaa.netlify.app` in Netlify's environment variables, then redeploy, so sitemap.xml and canonical links are written at build time.
