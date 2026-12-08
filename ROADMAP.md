# DAIRA roadmap

Built in batches, each with a database migration, security tests, screens and docs. Nothing below is marked done until it has been tested.

| Batch | Scope | Status |
|---|---|---|
| Core | Auth, roles, dashboards, opportunities, live classes, chat + moderation, credits, learning resources, events | Done (migrations 0001-0007) |
| 1 | Mentorship (applications, verification, services, availability, booking, sponsorship, reviews, goals, reports), programme applications, volunteers | Done (0008) |
| 2 | LMS: courses, lessons, quizzes, assignments, learning paths, certificates with public verification | Done (0009) |
| 3 | Subscriptions, entitlements and usage limits, pricing and durations, payments abstraction with manual bank-transfer verification | Done (0010) |
| 4 | University explorer, compare, saved universities, scholarship and admission-date views, application tracker, matcher, data-report queue (`0016`) built on the supplied research data (partly verified; see README) | Done |
| 5 | DAIRA Financial Assistance Program (DFAP): 10-step application, assessment aid, reviewers, appeals, sponsorship pools | Done (0011) |
| 6 | Unified student dashboard (membership, usage, next steps, mentoring, assistance status; university panels link to the University tools). The "Student Opportunity Passport" is not in the spec you sent me, so it is not built. | Done (no migration) |
| 7 | SEO and search visibility centre, public website Done (0012): public pages, static HTML written at build time, sitemap, robots, SEO centre. Search Console / analytics are **not** connected (they need your Google account). |
| 8a (done, 0013) Contact inbox, blog CMS, analytics + CSV export. 8b (to do) finance/donations, 8c (to do) AI assistant | Donations and finance records, request inbox, AI assistant, analytics expansion, blog CMS | To do |

## Added since the last roadmap update
- 0018 public mentors page (admin-curated, consent required, public photos bucket).
- 0019 account creator (now creates accounts directly, see 0042) and credential vault (encrypted, shared by grant, audited).
- Live-session join improvements (calendar file, join help). Embedding Zoom inside the portal is deliberately not built.
- Still open: payment gateway, mentor packages, Lawyer review of Terms/Privacy (drafts exist, see docs/LEGAL_DECISIONS.md), content/SEO population, enterprise brief (role logins, five dashboards, brand and media studio, read-only database workspace), tests against a real staging Supabase project.
- Enterprise brief, delivered so far: audit (`docs/AUDIT.md`), permission matrix (`docs/PERMISSIONS.md`), role sign-in pages (`/login`, `/login/:role`), role-specific dashboards for mentor, volunteer, coordinator and admin (`src/dashboards/`). The student dashboard keeps the existing customisable layout.
- Enterprise brief, also delivered: Brand and Media Studio (0021), Admin Control Centre with audited user management and audit-log viewer (0022).
- Enterprise brief, also delivered: read-only Database workspace (0023).
- Enterprise brief: complete in code (animation system, component library, security hardening, staging kit, final report in `docs/ENTERPRISE_REPORT.md`). Still to do by you: run `docs/STAGING_CHECKLIST.md` on a real Supabase project.
