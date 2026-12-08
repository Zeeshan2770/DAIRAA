# University data update (phase 1, batches 1–4) and public university pages

## Data merged
Source package `daira_phase1_4.zip` replaces `data/universities/sources/priority42/` (the earlier 42-university set) and is merged by `scripts/build-university-seed.py` with the other source batches, matched by website domain.

| | Before | Now |
|---|---|---|
| Universities | 81 | 93 |
| Programme rows | 379 | 1,115 |
| Scholarship records | 99 | 169 |
| Deadline records | 73 | 93 |

Nothing was invented or filled in. Rows keep their own source URL, source type and check date. The existing rule still holds: a programme appears on a public page only when it has an **official** source (about half of the rows). Everything else stays in the database and the page says how many records are not shown.

## What every university now has
A page at `/universities/<slug>` (93 pages, all in `sitemap.xml`) plus the directory `/universities` with search and province, sector and type filters. Each page shows: official links, entry test, deadline status with its source and check date, programmes with official sources, scholarships, published fees, contact details and campuses as given by the source, HEC status ("not confirmed by DAIRA" unless confirmed) and verification level. Internal research notes are never exposed. A "sector not confirmed" label is used where the sector is unknown.

## Files
- `supabase/migrations/0025_public_universities.sql`: `public_universities`, `public_university_facets`, richer `public_university`, sitemap and search now include every published university.
- `supabase/seed/universities_seed.sql` (regenerated), `data/universities/*` (regenerated).
- `src/pages/public/Universities.tsx`, `scripts/prerender.mjs` (static page per university), nav link "Universities".
- Tests: security suite 1260/1260 (14 new checks), unit tests 114, browser accessibility run over the catalogue pages (44 combinations clean).

## To apply (you run it)
1. Run `supabase/migrations/0025_public_universities.sql`.
2. Re-run `supabase/seed/universities_seed.sql` (safe to repeat; updates existing rows by slug).
3. Trigger a Netlify deploy so the new pages and sitemap are generated.
