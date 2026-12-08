# Platform audit (Enterprise brief, step 1)

Scope: this repository at migration 0020. Measured, not guessed. Nothing was run against a real Supabase project.

## What exists and works (verified here)
- 20 migrations, 138 tables, all with RLS; 997 database security checks pass on a scratch Postgres 16.
- 42 unit tests, type-check and production build are clean from an unzipped copy.
- Browser smoke run over every route for each role with mocked data: no console errors; accessibility scans (axe, light and dark) clean on the pages scanned.
- Features: auth, profiles, opportunities, programmes, events, live sessions, courses/quizzes/certificates, mentors and bookings, messaging with minor safeguards, membership entitlements (no live payment), financial assistance, donations records, SEO centre, blog, assistant, university tools, public mentors page, account creator, credential vault.

## Incomplete or missing against the Enterprise brief
| Item | State | Plan |
|---|---|---|
| Role sign-in pages | Done this round (`/login`, `/login/:role`) | Staging test |
| Five different dashboards | One shared dashboard component with role sections | Task #44 |
| Brand and Media Studio, media library | Done (0021) | Staging test |
| Admin Control Centre | Done (0022): hub, audited users, audit log. A few older admin lists still use cards or client-side paging | Staging test |
| Database workspace | Done (0023): explorer, security checks, read-only SQL, migration view | Staging test (role creation untested on hosted Supabase) |
| Animation preferences | Reduced-motion respected; no user control | Task #48 |
| Re-authentication for sensitive admin actions | Vault and secrets re-check the password; other admin actions do not | Task #49 |
| Real payment gateway | Not built; no fake payments | Needs a provider decision |
| Terms of service | Not written | Needs legal text |

## Security observations
- Positive: RLS everywhere, function lockdown audit, append-only vault audit, no secrets in the browser bundle, password never stored by DAIRA.
- Open: Storage policies and edge functions untested on a real project; Google-only accounts cannot re-verify a password; rate limiting for sign-in relies on Supabase Auth defaults; no automated check that new tables are added to the permission docs.

## Performance and UX
- Routes are lazy-loaded. Large admin tables use the shared `DataTable` (client-side paging); server-side pagination is not yet in place for the biggest tables (planned in #46).
- No real-user performance data exists.

## Priorities
1. Finish role dashboards and admin control centre (daily use).
2. Brand/media studio (owner asked for direct logo and image uploads).
3. Read-only database workspace.
4. Run everything against a real staging project using the verification kit (#49), because that is the largest remaining risk.
