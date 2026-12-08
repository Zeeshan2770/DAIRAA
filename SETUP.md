# DAIRA — Setup guide

Everything below is done once, in this order. Allow about 20 minutes.

## 1. Create the Supabase project
Create a **new, empty** project for DAIRA (the migrations create tables such as `profiles` and `messages`, so do not reuse a project that already has an app in it).
Note down: **Project URL** and the **publishable (anon) key** — Project Settings → API.

## 2. Turn on pg_cron (optional but recommended)
Database → Extensions → enable **pg_cron**. It sends the "starting soon" reminders every 5 minutes.
If you skip this, migration 0006 prints a notice instead of failing; enable it later and run:
```sql
select cron.schedule('daira-session-reminders', '*/5 * * * *', 'select public.send_session_reminders()');
```

## 3. Run the database setup
Open **SQL Editor** → New query, paste the entire contents of **`supabase/all_in_one.sql`**, and run it once.
(It is migrations `0001`–`0041` joined in order. You may instead run the forty-one files in `supabase/migrations/` one at a time, in order.)

It creates: 138 tables with row-level security, all functions, storage buckets (`chat-attachments` private, `credit-avatars` public, `dfap-documents` private, `payment-receipts` private), the realtime publication, and every policy.

Afterwards check **Storage** shows the buckets, and **Database → Replication** lists `messages`, `notifications`, `live_sessions`, `conversation_members` under `supabase_realtime`.

## 4. Authentication settings (Authentication → …)
| Setting | Value |
|---|---|
| URL Configuration → Site URL | your deployed address, e.g. `https://daira.example.com` |
| URL Configuration → Redirect URLs | `https://YOUR-DOMAIN/verify`, `https://YOUR-DOMAIN/reset-password`, `https://YOUR-DOMAIN/app` and the same three with `http://localhost:5173` for development |
| Providers → Email | enabled, **Confirm email = on** |
| Policies → Minimum password length | **10** (the sign-up form requires 10) |
| Providers → Google / GitHub (optional) | configure, then set `VITE_SOCIAL_PROVIDERS=google` in the app environment |

Customise the email templates (Authentication → Email Templates) so they carry the DAIRA name.

## 5. Configure and run the app
```bash
cp .env.example .env        # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev                 # http://localhost:5173
```

## 6. Create your first administrator
1. Open the app → **Create an account** and register yourself; verify the email.
2. In the SQL Editor run (use your own email):
```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'YOU@EXAMPLE.COM');
```
Roles can only be changed by an admin, so the first admin has to be set here. After this, sign in again; you land on the Administration dashboard and can promote others from **Manage → People**.

## 7. First things to do inside the app (as admin)
1. **Manage → Programmes**: create a programme, add coordinators (role *Coordinator*) and students by exact email.
2. **Messages → New conversation**: create the programme group chat. Members join automatically.
3. **Manage → Opportunities / Learning / Events**: publish the first scholarships, add learning resources (https links; scope them to a programme, or leave open to all as admin) and create events. Publishing an event notifies that programme's members.
4. **Live classes → New session**: paste a real Teams / Zoom / Meet invitation link, save, then **Publish**.
5. **Mentoring**: write how people should pay in **Manage → Mentorship → Payment details** (bank, JazzCash, Easypaisa). Approve mentor applications there; open a programme for applications under **Manage → Applications**; create volunteer roles under **Manage → Volunteers**. Run `select cron.schedule('daira-expire-unpaid-bookings','17 * * * *','select public.expire_unpaid_bookings()')` if pg_cron was enabled after migration 0008.
6. **Courses**: admins and programme coordinators publish courses; approved mentors build them under **Teach** and submit them for review. Certificates can be checked by anyone at `/verify-certificate/<number>`.
7. **Membership**: before anyone can buy, write your bank/wallet details in **Manage → Membership → Settings → Bank transfer** (members see them at checkout). Verify submitted payments under **Payments**. Launch plans are Free, Explorer PKR 299, Plus PKR 699, Premium PKR 1,499 for 12 months; change prices, durations and limits there (existing members keep what they bought). Schedule `expire_memberships()` hourly and `send_renewal_reminders()` daily if pg_cron is not enabled.
8. **Credits** (sidebar): add the real contributors, assign only accurate roles, tick **Visible**, then enable **Show the credit box**. It stays hidden until you do.

### Financial assistance (before announcing it)
1. Sign in as admin → open `/app/assistance/review` → **Configuration**: review the criteria reference values and weights, the levels and the wording; add a funding pool under **Funding**; add reviewers/administrators under **Staff**.
2. Only then add an **application period**. Until one is open, nobody can apply.
3. Check **Storage** lists the private `dfap-documents` bucket, and that `expire_dfap()` is scheduled hourly (pg_cron does this automatically if enabled).

### Search visibility (before launch)
1. **Manage → SEO → Site settings**: enter the live site address (e.g. `https://daira.example.org`, no trailing path), your organisation name and, if you use Google Search Console, the verification code.
2. Set the same address as `VITE_SITE_URL` in your host's environment variables so the build can write `sitemap.xml`, canonical links and `robots.txt`. With `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` also set at build time, the build pulls your saved SEO edits.
3. Redeploy after any SEO change. Then submit `https://YOUR-SITE/sitemap.xml` in Search Console yourself.

### Donations (optional)
Manage → Donations: write the bank or wallet details, set the smallest amount, then tick **Accept donations**. Until then `/support` shows "not open yet".

### Assistant (optional)
1. Install the Supabase CLI and link your project, then: `supabase functions deploy assistant` and `supabase secrets set ANTHROPIC_API_KEY=your-key` (the key stays on the server; never add it to the website's environment).
2. Manage → Assistant: add a few true facts, set the daily and monthly limits (these cap your spending), review the notice, then switch it on.
3. Try a question as a student and watch the usage numbers before announcing it.

## 8. Deploy
The recommended host is **Netlify**: `netlify.toml` sets the build (`npm run build`, publish `dist`), `public/_redirects` holds the single-page-app rules and `public/_headers` the security headers. (`vercel.json` is only for people who choose Vercel; Netlify ignores it.)
```bash
npm run build               # outputs dist/
```
Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and optionally `VITE_SOCIAL_PROVIDERS`) in the host's environment settings, then add the live address to the Supabase Redirect URLs (step 4).

## 9. Post-setup check (5 minutes)
- [ ] A student cannot open `/app/manage` (redirected to "no access").
- [ ] As a student, a session's **Join** button stays disabled until 15 minutes before start or until the host presses **Start session**.
- [ ] After the host presses **Start session**, a registered student can join; an unregistered one cannot.
- [ ] A chat message sent in one browser appears instantly in another.
- [ ] Reporting a message makes it show in **Moderation** for the programme coordinator.
- [ ] A student books a free session at a mentor's open time; a second student cannot book the same slot; the mentor's meeting link appears only 15 minutes before the start.
- [ ] A paid booking shows your payment instructions; after the student sends a reference you can verify it under Manage → Mentorship → Payments.
- [ ] Database → **Advisors** (Security): no tables without RLS. Two "security definer view" notices for `member_directory` and `mentor_directory` are expected and intentional: each view filters rows itself so peers only ever see name, avatar and role.

## Verifying the security rules yourself
`supabase/tests/run.sh <url-of-a-throwaway-Postgres>` re-applies all migrations to a disposable database and runs 1248 checks. **Never point it at your real Supabase project.** CI runs it automatically on every push.

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| `type "app_role" already exists` | The SQL was already run once. Use a fresh project, or drop the `public` objects first. |
| Sign-up works but no profile row appears | Migration `0001` did not finish (the trigger on `auth.users` is created there). Re-run on an empty project. |
| "permission denied for table …" in the app | Migration `0006` ran before earlier ones, or a table was added later without a `grant`. Run migrations in order. |
| Chat shows messages only after refresh | Realtime is off for the project, or the publication step in `0003` failed. Re-run the `alter publication` line. |
| Reminders never arrive | pg_cron is not enabled; see step 2. |
| Verification email links open a blank page | The redirect URLs in step 4 are missing the `/verify` entry. |


## Loading the university data (after migration 0016)

1. Run `supabase/seed/universities_seed.sql` in the SQL Editor (as the project owner). It is idempotent, so you can run it again after regenerating it.
2. To regenerate it from the research packages: `python3 scripts/build-university-seed.py` (reads `data/universities/sources`, writes `data/universities/universities.json` and the seed file).
3. The data is partly verified. Use Manage, then Universities, to unpublish a record while you correct it and to work through student data reports. Replace or add records only from official sources.

## Account creator and credential vault (migration 0019)

Both need edge functions; the database parts are in `0019_vault_accounts.sql`.

1. `supabase functions deploy account-creator` — creates the accounts of a batch **immediately** (already confirmed, with a password you set or the page generates), so no invitation e-mail is sent and no SMTP is needed for this. It uses the built-in service role only after confirming the caller may create accounts. Then run `supabase/migrations/0042_direct_account_creation.sql` (if you set the project up before 0042 existed). Run `supabase/migrations/0043_team_profile_requests.sql` too: it lets coordinators ask to be shown on the Our team page for you to accept then `0044_team_profile_prefill.sql` so the form is pre-filled from their profile (see `docs/TEAM_PAGE.md`).
2. `supabase secrets set VAULT_KEY=$(openssl rand -base64 32)` then `supabase functions deploy vault`. **Back this key up somewhere safe**: if it is lost, every stored secret is unrecoverable. Never commit it.
3. Admins use **Account creator** (`/app/accounts`; creates accounts straight away and shows the passwords once) and **Vault** (`/app/vault`). Other staff see only vault items an admin shares with them, for a limited time.

Design notes: secrets are AES-256-GCM encrypted by the edge function (bound to the item id), stored only as ciphertext, and the ciphertext column is not selectable by any signed-in user. Reveal requires re-entering the password, is rate-limited (10 per 10 minutes) and is written to an append-only audit table. Accounts that sign in only with Google have no password and cannot reveal secrets. This vault is for *organisation* logins only; do not store students' or donors' credentials. If you would rather keep secrets in a dedicated secrets manager, store only references here. None of this has been exercised against a real Supabase project.

## Content and SEO population (migration 0020)
Adds SEO rows, 11 assistant knowledge entries and 3 **draft** blog posts. Review and publish the drafts yourself. See `supabase/content/DAIRA_CONTENT_SQL_README.md`, run `supabase/content/daira_content_verification.sql` afterwards, and read `docs/CONTENT_REPORT.md` for the list of things only you can supply (site address, contact details, legal text, social image).

## Brand and media studio (migration 0021)
1. Apply `0021_brand_media.sql`. It creates the public bucket `site-media` (5 MB limit; PNG, JPG, WebP, SVG, ICO only; only administrators can write), the media library, brand versions and an append-only admin audit log. After applying, open Storage in the Supabase dashboard and confirm the `site-media` bucket exists and is public. This has not been tested against a real Storage service.
2. As an administrator: **Manage → Media library** to upload and organise images, **Manage → Brand studio** to choose logos/favicon/social image, save a draft, publish, or restore an earlier version. Until something is published the built-in DAIRA mark is shown.
3. Uploads are checked by their real contents, not their file names; SVGs are rebuilt through an allow-list (no scripts, links, styles or embedded images); alt text is required unless an image is marked decorative; deleting is blocked while a file is on the live site.
4. The social preview image and logo URL used by the SEO tools are still set in **Manage → SEO**; the brand studio does not change them automatically.

## Admin control centre (migration 0022)
Apply `0022_admin_control.sql`. It adds: an audit trail for every change to role, status, under-18 flag, mentor approval and messaging restriction (whoever makes it, including the SQL editor); a rule that the last active administrator cannot be demoted or suspended; `admin_set_user_access` (needs a written reason; nobody can change their own role); and server-side user listing with search, filters and 100-row pages. In the app: **Control centre** (`/app/admin/control`), **Users** (`/app/admin/users`) and **Audit log** (`/app/admin/audit`). CSV exports neutralise spreadsheet formulas and are themselves recorded in the audit log. Existing people and permission screens in Manage still work; the old "People" tab edits profiles directly (still audited by the database trigger, but without a required reason).

## Database workspace (migration 0023)
Apply `0023_db_workspace.sql`. It creates a login-less read-only role (`daira_readonly`), a schema `dbw` with one executor function, and admin-only RPCs for the explorer and read-only queries. Open **Control centre → Database workspace**. Read `docs/DATABASE_WORKSPACE.md` first: it explains why nothing here can change data, the runtime-limit caveat, and that the role creation has not been tried on a real project. After every later migration that adds tables, press **Refresh read access**.


## Programs, universities & learning resources (migration 0024)
Apply `0024_programs_resources.sql` (or the identical `DAIRA_PROGRAMS_RESOURCES.sql` in the project root — one or the other, never both). Seed order afterwards: 1) `supabase/seed/universities_seed.sql`, 2) `supabase/seed/daira_programs_resources_seed.sql` (20 programme families, 10 resources, links; safe to re-run), 3) optionally `supabase/content/daira_articles_batch01.sql` (11 article drafts) and `supabase/content/daira_articles_batch02.sql` (29 article drafts, Articles 12–40; see `docs/ARTICLES_BATCH02.md`). All seeded resources are `unchecked` and nothing is claimed as verified: run `node scripts/check-resource-links.mjs` from your own machine, then record outcomes in the admin screens. Create the Storage bucket `library-files` only if the migration reports it missing (it normally creates it).


### Netlify: build variables and keeping the sitemap fresh
Set these in Netlify → Site configuration → Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SITE_URL` (your live address, no trailing slash). At build time the prerender step reads published programs, resources and redirects from Supabase and writes static pages, `sitemap.xml` (with last-modified dates) and the 301 rules (placed **before** the app rules in `_redirects`).
The published pages and sitemap are a snapshot of that moment. After you publish or rename things, trigger a new deploy: Netlify → Deploys → Trigger deploy, or create a **Build hook** (Site configuration → Build & deploy) and call its URL (a plain POST) whenever you want a refresh. This was not tested against a real Netlify site.

## Publishing everything for the first sitemap
1. Apply migrations 0001–0041, then `supabase/seed/daira_programs_resources_seed.sql` and the article batches.
2. Run `supabase/content/daira_publish_all.sql` (publishes all drafted articles; the SAT-LCAT Drive folder is published too, sharing rights confirmed).
3. In Netlify set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and **`VITE_SITE_URL`** (your live address). Without `VITE_SITE_URL` no sitemap.xml is produced.
4. Trigger a deploy (or build hook). The build writes `sitemap.xml` with every published article, program guide, resource and university page.
5. Submit `https://your-site/sitemap.xml` in Google Search Console.

## University pages (migration 0025)
After 0024, run `supabase/migrations/0025_public_universities.sql`, then re-run `supabase/seed/universities_seed.sql` (updated data: 93 universities). Every published university then has its own page under `/universities/<slug>` and appears in the sitemap. Redeploy on Netlify afterwards. Details: `docs/UNIVERSITIES_BATCH4.md`.

## Homepage and scholarships page (migration 0026)
After 0025, run `supabase/migrations/0026_public_scholarships_home.sql` (adds `public_scholarships`, `public_home_spotlight`, and `/scholarships` in the sitemap). The homepage university and scholarship spotlights read these live; with no published rows they show an honest empty state. Redeploy on Netlify afterwards so `/scholarships` and the homepage are re-prerendered. Details: `docs/HOMEPAGE_REPORT.md`.

## Sign-in security (migration 0027) — do these in order
Problem this fixes: if Supabase's **Confirm email** switch is off (or a wrong or mistyped address is used), a new account can sign in without ever proving the address. The app now refuses this in three places, but the strongest one is a database hook that you switch on yourself.

1. Run `supabase/migrations/0027_auth_hardening.sql`.
2. **Authentication → Providers → Email → Confirm email = ON**, minimum password length 10, and turn on **Prevent use of leaked passwords** if your plan has it.
3. **Authentication → Hooks → Custom Access Token → Postgres function → `public.custom_access_token_hook`**. From then on Supabase issues no session to an unconfirmed or suspended account. Test first: register a throwaway account and check you cannot sign in until you click the email link, and that your own admin account still signs in. If anything goes wrong, disable the hook (one click) and nothing else changes.
4. **Authentication → Multi-factor → enable TOTP**. Admins and coordinators are then asked to set up an authenticator app at their next sign-in and to enter a code on every later sign-in. The database also stops treating them as staff until the code is entered (once an authenticator is enrolled). Do this with your own admin account first and keep a second admin as a fallback.
5. **Authentication → Attack Protection**: turn on CAPTCHA (Cloudflare Turnstile or hCaptcha) if you can, and keep the default rate limits. The browser cool-down after repeated wrong passwords is only a convenience; these server settings are the real brute-force protection.
6. **Authentication → Sessions**: consider a time-box (for example 7 days) and an inactivity timeout if your plan supports it.
Details and what is and is not covered: `docs/LOGIN_SECURITY.md`.

## Already running this version? Run only the new migrations
If your Supabase project already has migrations up to `0031` (opportunities, SEO, social profiles, payment receipts), run just these ten, in order, in the SQL Editor. Do not re-run the older ones.
1. `supabase/migrations/0032_staff_security.sql` — recovery codes and staff sign-in alerts.
2. `supabase/migrations/0033_team.sql` — the Our team page and its manager.
3. `supabase/migrations/0034_live_meeting_links.sql` — several meeting links per live class. Existing links are copied in automatically as each class's primary link.
4. `supabase/migrations/0035_profiles_advanced.sql` — profile photo, headline, bio, skills, social links and visibility (see `docs/PROFILES.md`).
5. `supabase/migrations/0036_account_registry.sql` — Accounts & access registry, vault permissions and account history; then `supabase functions deploy account-admin` (see `docs/ACCOUNT_VAULT.md`).
6. `supabase/migrations/0037_team_account_link.sql` — optionally link a Team & leadership card to a person's sign-in (private; needs the "link accounts" permission).
7. `supabase/migrations/0038_mentor_directory_photos.sql` — mentors directory shows real photos, and social links for mentors who chose to share their profile.
8. `supabase/migrations/0039_extra_roles.sql` — a person can hold extra roles (student, mentor, volunteer, coordinator) on top of the main role.
9. `supabase/migrations/0040_team_enhancements.sql` — seeded designations, departments and groups; adult/consent safeguards; richer page content; 5 MB team photos (see `docs/TEAM_ENHANCEMENTS.md`).
10. `supabase/migrations/0041_admin_attention.sql` — read-only counts for the Control centre "Needs attention" panel.
Then follow `docs/EMAIL_AND_CAPTCHA_SETUP.md` (confirm emails, alerts, CAPTCHA) and `docs/TEAM_PAGE.md` (adding people and publishing). Deploy the `mfa-recovery` and `security-alert` functions if you want recovery codes and alert emails.

## Public event registration (0047, 0048)
Guests can register for public events without an account. Run `supabase/migrations/0047_public_event_registration.sql`, then (optionally) `0048_seed_beyond_the_classroom.sql`. Optional confirmation emails: `supabase functions deploy event-registration-email` with the Brevo secrets listed in `docs/PUBLIC_EVENTS.md`. Full guide, security model and test steps: `docs/PUBLIC_EVENTS.md`.
