# Staging verification kit

Nothing in DAIRA has yet been run against a real Supabase project. Do this on a **staging** project before real people use it. Tick each box; anything you cannot tick stays on the "not verified" list.

## 1. Automatic check (2 minutes)
```
SUPABASE_URL=https://STAGING.supabase.co SUPABASE_ANON_KEY=<anon key> SITE_URL=https://staging.yourdomain npm run staging:check
```
Uses only the public key. Confirms private tables return nothing, admin functions refuse the public, public functions work, anonymous writes are refused, and the site sends its security headers. `npm run staging:selftest` proves the checker itself catches leaks (it runs against a deliberately leaky fake and must report exactly two failures). Exit code 0 = all passed.

## 2. Database setup
- [ ] Applied `0001`–`0024` in order (or `supabase/all_in_one.sql`) with no errors.
- [ ] Created the first administrator (SETUP §6).
- [ ] Ran `0016` university seed and `supabase/content/*` if you want that content.

## 3. Storage
- [ ] Buckets exist: `site-media` (public, 5 MB, png/jpeg/webp/svg/ico), `mentor-photos`, `chat-attachments`, `credit-avatars`, `dfap-documents` (private), `payment-receipts` (private, 5 MB, png/jpeg/webp/pdf).
- [ ] As admin: upload a PNG, a JPEG and an SVG in Media library; each appears. Upload a `.exe` renamed `.png`: refused.
- [ ] As a student: the same upload is refused by the server (not just hidden).
- [ ] Signed out: a `site-media` file URL opens; a `dfap-documents` or `payment-receipts` URL does not.
- [ ] Receipts: a member attaches a receipt when paying for a membership and a mentoring session, a visitor attaches one on the donation form, and an administrator opens each one from the payment, booking or donation panel.

## 4. Edge functions and secrets
- [ ] Deployed `vault`, `account-creator` (and `assistant` if used). Secrets set: `VAULT_KEY` (32 random bytes, base64), `SUPABASE_SERVICE_ROLE_KEY`; `ANTHROPIC_API_KEY` only for the assistant.
- [ ] Vault: save an item, reload, reveal it with your password. Wrong password refuses. The audit log records the reveal but not the secret.
- [ ] Account creator: create ONE test account, sign in as it, confirm the role dashboard opens.
- [ ] Confirm `VAULT_KEY` is backed up somewhere safe: if it is lost, stored vault items cannot be decrypted.

## 5. Sign in as each role (use test accounts)
For each of student, mentor, volunteer, coordinator, admin:
- [ ] `/login/<role>` accepts that role and refuses another role's account with a clear message.
- [ ] The dashboard shows real counts, loads without errors, empty states are readable.
- [ ] Navigation shows only that role's pages; opening another role's URL shows "unauthorized".
- [ ] Sign out, then press Back: no private page content is visible.

## 6. Admin tools
- [ ] Users: change a test user's role; a reason is required; Audit log shows the entry. Demoting the only admin is refused.
- [ ] Brand studio: save a draft, publish, see the live site change, roll back.
- [ ] Database workspace: a `select` runs; `delete`/`update`/`drop` are refused; saved queries persist; the timeout message appears for a deliberately slow query (`select pg_sleep(30)`).
- [ ] Audit log export downloads a CSV.

## 7. Safeguarding and privacy
- [ ] A coordinator sees only their programme's students; an unrelated coordinator sees none.
- [ ] There is no private one-to-one chat anywhere; an under-18 account cannot book a mentor directly (it shows the "ask your coordinator" message).
- [ ] Student A cannot open student B's application, messages or certificates by URL.

## 8. Email and auth
- [ ] Sign-up email, password reset and email change arrive (Supabase SMTP settings); links open the right page.
- [ ] Rate limits are on (Authentication → Rate limits).

## 9. Headers and performance
- [ ] The site sends `Content-Security-Policy-Report-Only`. Browse every major page with the browser console open; if it reports violations, fix the policy, then rename the header to `Content-Security-Policy` to enforce it.
- [ ] Lighthouse on `/` and `/login` (mobile): note scores. Not measured in this build environment.
- [ ] Supabase **Advisors** (security + performance) show no unresolved warnings.

## 10. Backups and operations
- [ ] Enable point-in-time recovery or daily backups on the production project.
- [ ] Decide who holds the service-role key and `VAULT_KEY`; never place them in the front-end `.env`.

## Not verifiable from the code (needs you)
Payment processing (no gateway is built), legal text (Terms, Privacy review), email deliverability, real-device testing on phones, load testing.

## Programs, universities and resources (0024)
- [ ] Applied `0024_programs_resources.sql` (or `DAIRA_PROGRAMS_RESOURCES.sql`, not both) with no errors; ran the universities seed, then `daira_programs_resources_seed.sql` (twice: second run changes nothing).
- [ ] Storage bucket `library-files` exists (public read, admin-only write); uploaded a test PDF from Manage → Programs & resources → Resources and opened its download link.
- [ ] `/programs`, `/programs/mbbs`, `/resources` load while signed out; a draft guide or resource shows “not found”.
- [ ] Renamed the slug of a published guide: the old address redirected, and the `seo_redirects` row exists.
- [ ] CSV import: previewed a file with one good, one duplicate and one bad row; committed; rows arrived as drafts.
- [ ] Ran `npm run links:check` from your own computer and recorded the outcomes in the admin screen.
- [ ] Built with `VITE_SITE_URL` and the Supabase variables set: `dist/sitemap.xml` lists the guide and resource pages, and `dist/_redirects` exists if redirects exist.
