# Programs and resources: audit of what already existed

Done before any change, as the brief requires.

## Reused (extended, not duplicated)
| Existing | How it is reused |
|---|---|
| `universities`, `university_programs`, `university_fees`, `university_scholarships`, `university_deadlines` (0016) | These ARE the university-specific offerings. `university_programs` gets additive columns (family link, slug, eligibility detail, verification) instead of a second offerings table. |
| `supabase/seed/universities_seed.sql`, `data/universities/sources/*` (priority 42 plus three research batches) | Source of every offering. Nothing is re-researched or invented; each row keeps its `source_type` (official / secondary / unknown). |
| `seo_redirects` (0012) | Single redirect table. New triggers write to it when a program or resource slug changes. |
| `seo_pages`, `seo_settings`, `scripts/prerender.mjs` | Prerender and sitemap generation are extended to the new page types. |
| `blog_posts` (0013) + Blog pages | Article home. The 11 articles are imported here (as drafts). |
| `admin_audit` + `_admin_log` (0021/0022) | Audit trail for publishing and verification changes. |
| `DataTable`, `Drawer`, `StatusBadge`, `confirmDialog`, `promptDialog` | All admin screens. |

## Not duplicated, but different on purpose
`learning_resources` (0007) is the **members-only learning hub for DAIRA's own programmes** (per-student progress, signed-in read). The public library needs slugs, SEO, categories, verification status and anonymous read, so it is a separate table, `library_resources`. `learning_resources` is unchanged.

## Findings that shaped the design
1. **No public university or programme pages existed.** Universities were readable only when signed in (plan-gated). Public pages therefore read through small SECURITY DEFINER functions that return only non-sensitive columns of published rows; the tables themselves stay closed to visitors.
2. **The sitemap is generated at build time** (prerender), not live. New pages are included at the next build or deploy. The brief asks for a continuously updated sitemap; that needs a server function on your host and is documented as a remaining step, not claimed.
3. **None of the 11 articles was in the database.** Imported now from the supplied files, as drafts.
4. **The blog renderer only understood paragraphs, `##` and `-` lists.** The articles use tables, numbered lists, links and bold. A safe renderer (no HTML injection) now handles them.
5. **Source quality varies.** In the priority-42 programme data, 107 of 183 rows cite an official page, the rest cite news or aggregator pages. That distinction is preserved and shown to students.
6. A Google Drive folder was supplied (title “SAT-LCAT Preparation”). Its contents could not be inspected from the build environment, but the DAIRA team confirmed they gathered it and may share it, so it is published as an external collection without describing individual files.
