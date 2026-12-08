# DAIRA — The Circle of Opportunity

React + Vite + TypeScript + Tailwind + Framer Motion, backed by Supabase (Auth, Postgres + RLS, Realtime, Storage).

> **Start with [`SETUP.md`](SETUP.md)** — the complete step-by-step guide (Supabase, auth settings, first admin, deploy). The summary below is a quick reference.

## Setup
1. Create a Supabase project and paste `supabase/all_in_one.sql` into the SQL Editor and run it once on a **new, empty** project (or run `supabase/migrations/0001…0024` in order).
2. `cp .env.example .env` and fill in the project URL and publishable anon key.
3. `npm install && npm run dev`
4. In Supabase Auth settings, add `http://localhost:5173/verify`, `/reset-password` and `/app` to the redirect URLs.
5. **Make the first admin** (roles can only be changed by an admin, so the first one is set in SQL):
   `update public.profiles set role = 'admin' where id = '<your auth user id>';`
6. Schedule live-class reminders (every 5 minutes) with pg_cron:
   `select cron.schedule('daira-reminders', '*/5 * * * *', 'select public.send_session_reminders()');`

## Scripts
`npm run dev` · `npm run build` · `npm run typecheck` · `npm test`

## Security model (enforced in the database, not the UI)
- Role/status/restriction columns on `profiles` can only be changed by admins (trigger); signup metadata cannot set a role.
- Meeting URLs live in `live_session_links` (managers only) and are released only by `get_session_join_url()`, which checks login, access, registration, provider switch, and host-controlled status.
- "Live" is set only by a host via `set_session_status()`; a join click is stored as unverified and never counts as attendance.
- Chat has no 1:1 messaging. Membership, restrictions, rate limits, spam and edit windows are enforced by triggers + RLS; attachments use a private bucket with an allow-list.
- Peers see only `member_directory` (id, name, avatar, role) — never education, interests or the minor flag.
- Credits are public-read, admin-write, with an append-only audit log. The credit box stays hidden until an admin adds real contributors.

## Where things are
| Area | Route | Who |
|---|---|---|
| Student dashboard adds a "My DAIRA" panel: plan and expiry, usage bars, next steps, upcoming mentoring, assistance status; university recommendations/saved/applications appear once Batch 4 ships | `/app/student` | students |
| Public website: home, about, for students, for mentors, privacy (real HTML written at build time) | `/`, `/about`, `/for-students`, `/for-mentors`, `/privacy` | everyone |
| Manage → SEO: health checks, per-page title/description/preview image/noindex/structured data, site settings, verification codes, sitemap and robots preview, redirects | `/app/manage` | admin |
| Contact page (rate limited, honeypot) and public blog | `/contact`, `/blog`, `/blog/:slug` | everyone |
| Manage → Inbox (admin), Blog (coordinators draft, admin publishes), Analytics with CSV download (admin) | `/app/manage` | staff |
| Donations: public form (closed until opened), admin verification, receipts, optional top-up of an assistance pool, finance report with CSV | `/support`, Manage → Donations | everyone / admin |
| Assistant: chat page for members; Manage → Assistant: on/off, limits, facts it may use, usage | `/app/assistant` | members / admin |
| Dashboards (student, mentor, volunteer, coordinator, admin) | `/app/<role>` | each role |
| Mentors (discover, guided matching, profile, book) | `/app/mentors`, `/app/mentors/:id` | signed-in adults book; under-18 accounts cannot book directly |
| My sessions (bookings, payment reference, join link, review, reschedule, goals; mentor requests) | `/app/bookings` | participants and mentors |
| Become a mentor / Mentor workspace (profile, services, availability, credentials) | `/app/mentoring` | applicants / approved mentors |
| Membership: plan, entitlements, buy/renew by bank transfer, payment history, receipts | `/app/membership` | members |
| Financial assistance: 10-step application with saved progress, private documents, status tracker, appeals, renewal | `/app/assistance` | students |
| Assistance review desk: queue, score aid, documents, notes, recommendation, decision, appeals, funding pools, configuration, staff, audit | `/app/assistance/review` | assistance staff; configuration and staff: super admin |
| University tools (placeholder page, no data) | `/app/universities` | members |
| Courses: catalog, lesson player, quizzes, assignments, certificates | `/app/courses`, `/app/courses/:id`, `/app/courses/:id/certificate` | members |
| Teach: course editor, quiz/assignment builders, grading, roster, statistics | `/app/teach`, `/app/teach/:id` | staff and approved mentors |
| Public certificate check (no sign-in) | `/verify-certificate/:number` | everyone |
| Programmes (apply, status) and Volunteering (apply, tasks, hours) | `/app/programmes`, `/app/volunteering` | members |
| Manage → Applications, Volunteers, Mentorship (applications, payments, reviews, reports, sponsorship, payment details) | `/app/manage` | staff; Mentorship tab admin only |
| Learning Hub (resources + progress), Events (register / cancel) | `/app/learning`, `/app/events` | members; staff publish in Manage |
| Live classes, session page, editor | `/app/live`, `/app/live/:id`, `/app/live/new` | members / staff |
| Messages (+ manage members, archive, new chat) | `/app/messages` | members; staff create |
| Programmes, members, opportunities, people & roles | `/app/manage` | staff (people: admin) |
| Moderation queue | `/app/moderation` | moderators of the reported chat; admins see reported messages only |
| Credit manager | `/app/admin/credits` | admin |
| Profile, theme, notification preferences | `/app/profile` | everyone |

## Mentorship rules enforced in the database
- Bookings are only created or changed by functions (`request_booking`, `reschedule_booking`, `cancel_booking`, ...). An exclusion constraint makes double-booking impossible even under concurrent requests; open slots are computed on the server in the mentor's time zone.
- DAIRA does **not** process payments. A paid session is held for 48 hours; the participant sends a transaction reference and an admin verifies it by hand (payment instructions are text an admin writes under Manage → Mentorship → Payment details). Refunds are recorded, not paid, by DAIRA.
- Sponsored sessions are never charged; sponsorship balances are consumed and released atomically.
- Only an admin can approve a mentor, verify a credential, publish a review or feature a profile. Ratings show only after 3 moderated reviews. Services that look like counselling/therapy are rejected by a database constraint.

## Known gaps
- Mentorship: no mentor packages or subscriptions yet, no calendar-file (ICS) export, no external calendar sync, and mentor profile edits are not moderated before going live.
- LMS: lesson content is plain text plus https links (DAIRA does not host video/PDF files); no SCORM/LTI import, no peer review, no per-learner drip schedules. Live-class lessons complete only after the host confirms attendance. Quiz answers are graded on the server and short answers match exact text (case-insensitive).
- Membership: no payment gateway exists (JazzCash, Easypaisa and cards are listed but cannot be enabled until server code is written; the service-role-only `apply_verified_payment()` is the entry point for a future verified webhook). Bank transfers are confirmed by an administrator. There is no automatic billing, no proration on upgrade (the old period is ended), and downgrades happen by waiting for the current period to end. Limits are enforced by `consume_feature()`/`feature_status()`; the features that use them (university matcher, saved universities, comparison, included mentoring sessions) arrive in later batches, so for now only the Membership page reads them. Plus/Premium "unlimited" matching has a fair-use cap of 300 a month that I chose: change it under Manage → Membership → Features & limits.
- SEO: public page text lives in `src/content/publicPages.json` (edit it, then redeploy). The privacy and terms pages are plain drafts (see docs/LEGAL_DECISIONS.md) and must be reviewed by your legal adviser. Search engines read static files made at build time, so redeploy after changing SEO settings. Ranking and indexing reports need Google Search Console, which is not connected. Redirects run in the browser after load; add permanent ones in your host too.
- Inbox: DAIRA cannot send email from the database. Staff reply from their own mailbox and mark the message replied. Analytics show only real database counts. Blog text is plain text (blank line = paragraph, `## ` heading, `- ` bullet), never HTML. Published posts reach search engines at the next build (set the three build variables in SETUP).
- Donations are manual: a donor pays through their own bank and enters the transaction number; an admin confirms the amount that actually arrived. No gateway, no card payments, no emailed receipts (the receipt number is shown to the admin and the donor's notification). Donations stay closed until an admin writes payment instructions and opens them.
- Assistant: off by default. It answers only from facts you write in Manage → Assistant plus general study guidance, refuses to invent university/fee/deadline details, never sees private member data, stores no conversations, and replies to crisis wording with a fixed caring message without calling the AI. The edge function and its prompt are tested only with unit tests; it has never been run against the real AI service or a real Supabase project.
- University tools (Explorer, Scholarships, Admission dates, Saved, Compare, Application tracker, Matcher) use the research data you supplied: 81 institutions, 379 programmes, 99 scholarship records, 73 admission notices and 24 fee amounts. It is **partly verified**: every record shows its source type, HEC recognition is unconfirmed for most, most scholarships are "not confirmed open", and fee amounts exist for only a few. The matcher compares a student's own filters with recorded data. It never predicts admission. Load the data with `supabase/seed/universities_seed.sql` after migration 0016 (see SETUP.md).
- Financial assistance: the program stays **closed** until an admin opens an application period. Scoring reference values (e.g. 25,000 income per person) are placeholders to review before opening. Percentages below 100 become a discount applied at checkout; 100% issues a sponsored membership from a funding pool. Document uploads use a private storage bucket and have not been run against real Supabase Storage. Nothing here is tuition funding.
- Roadmap (not built yet):  student passport, SEO centre and public website, donations and finance, AI assistant, analytics expansion. See `ROADMAP.md`.
- Attendance: registration + host confirmation + **import of the provider's downloadable participant report** (Zoom/Teams/Meet CSV). There is no live API integration with the providers (that needs each provider's OAuth app credentials).
- Embedded meetings are intentionally off: providers block iframes for ordinary invite links.
- i18n: the language preference is stored but the UI is English only.
- Adding a function in a new migration? End that migration with the lockdown block from 0007 (see note in 0006); the test suite fails if a function leaks to signed-out users.
- Verified with mocked responses in a browser and a plain-Postgres RLS suite; not yet run against a live Supabase project (Realtime/Storage untested).

## Tests
- `npm test`: 110 unit tests (links, catalogue, CSV, articles, typography, enterprise helpers). The database security suite (`supabase/tests/rls_test.sql`) has 1248 checks.
- Reports: `docs/ADMIN_REDESIGN_REPORT.md`, `docs/TYPOGRAPHY_REPORT.md`, `docs/PROGRAMS_RESOURCES_REPORT.md`, `docs/ARTICLES_BATCH02.md`.
- `npm run staging:check`: after you set up a real project, checks (with the public key only) that private data and admin functions are closed. `docs/STAGING_CHECKLIST.md` lists the manual checks. `docs/ENTERPRISE_REPORT.md` is the final report.
- `supabase/tests/run.sh <url>`: applies all migrations to a **disposable plain-Postgres** database and runs 1248 security checks (privilege escalation, link secrecy, chat access, safeguarding scope, credit integrity). It uses stand-ins for Supabase's `auth`/`storage` schemas, so never point it at a real Supabase project.
- CI (`.github/workflows/ci.yml`) runs typecheck, unit tests, build and the security suite on every push.
- Accessibility: all pages were audited with axe-core (WCAG 2.1 AA + best practices) in light and dark themes with zero violations at the time of writing.

## Design
The interface uses the DAIRA Soft Azure design system (light first; dark optional). See `docs/DESIGN.md` for tokens and `docs/FRONTEND_REPORT.md` for what was and was not changed.

## Programs, universities and learning resources
Migration `0024` adds program guides (general, field-level), university-specific listings (extending `university_programs`), a public resource library, collections, a verification history and 301 redirects. Public pages: `/programs`, `/programs/:slug`, `/universities/:slug`, `/universities/:slug/programs/:program`, `/resources`, `/resources/:slug`. Admin: Manage → Programs & resources. Read `docs/PROGRAMS_RESOURCES_REPORT.md` for exactly what is and is not verified.
