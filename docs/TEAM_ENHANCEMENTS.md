# Team & Leadership enhancements (migration 0040)

## 1. Schema assessment (what already existed, from migrations 0033 and 0037)
| Spec item | Already there | Added in 0040 |
|---|---|---|
| Designations | table with name, description, order, active; many per person, one primary (unique index), no duplicates | `slug`, `category` (executive / directorate / team / other); **24 designations seeded** |
| Departments | name, description, order, head, active; many per person | `slug`; **8 departments seeded** |
| Groups | name, order, active; per-person group; featured flag; per-group ordering | `slug`, `description`; **6 groups seeded** |
| People | name, responsibilities, bio ≤ 800, photo + alt text, group, leadership rank, featured, visible, consent, created/updated, linked account (0037) | `created_by`, `adult_confirmed` |
| Links | up to 4 per person (label ≤ 30, https address), order = array order | UI can now reorder them; client validation |
| Page content | headline + intro, published snapshot, draft flag | `subtitle`, `mission`, `approach`, `seo_title`, `seo_description`; intro limit 400 → 1200 |
| Security | RLS: administrators only; public page reads one function returning the published snapshot | eligibility rules below |
| Storage | public `team-photos` bucket, admins write, PNG/JPEG/WebP, 2 MB | limit raised to **5 MB** |

## 2. What changed, and why
- **Seeds** are idempotent (skipped if the name or slug already exists) and no person is created, assigned a designation, or linked to an account. Wording of the page is added only where the page still has its original default text, so customised content is kept.
- **Eligibility (under-18 rule).** DAIRA stores no dates of birth, and none are invented. A person can be made visible only when an administrator ticks both *public consent* **and** *this person is 18 or older*. A person linked to a DAIRA account flagged as under 18 can never be visible, and if that flag is set later they are taken off the draft **and the live page** immediately. Publishing refuses while any visible person is not eligible. The check is `NOT VALID` for rows that were visible before this migration: they are untouched but must be confirmed before they can be edited or published, and the public snapshot skips them meanwhile.
- **Public data.** The snapshot contains names, bios, photos, links, titles and departments only; never an account id, e-mail, phone, consent flags or the adult confirmation.
- **Photos.** The browser checks the real file type from its first bytes, 5 MB, and **at least 1000 × 1000 pixels (minimum, not exact)**, crops to a centred square, keeps up to 2000 px, and re-encodes (which removes EXIF such as location). A description is required with every photo. A database cannot read pixel sizes, so the pixel rule is enforced in the browser only; the bucket enforces type and 5 MB. Existing photos are not touched.
- **Page content** has its own save (`team_save_page`) covering all fields; drafts stay private until *Publish*.

## 3. RLS / permissions
Unchanged architecture: administrators only (`is_admin()`, which includes two-step sign-in). New functions are revoked from visitors; `team_save_page` is for signed-in administrators and re-checks the role inside.

## 4. Tests (all in `supabase/tests/rls_test.sql`, run against a scratch database)
Seeds (24/8/6, categories, unique slugs, nothing auto-assigned), consent/adult/visibility rules, minor-linked blocking and live-page removal, publish refusal, no private fields in the snapshot, page-content save and validation, students and visitors blocked. Browser/unit tests cover photo rules (`teamPhoto.test.ts`) and the admin screens.

## 5. Manual steps
1. Run `0040_team_enhancements.sql` (after 0033 and 0037).
2. If you already had visible people, open each and tick the 18+ confirmation, then Publish again.
3. Supabase → Storage → `team-photos`: the migration sets 5 MB; confirm it shows 5 MB. Nothing else to configure.
4. Not run against your live project: apply and check on a copy first if you can.
