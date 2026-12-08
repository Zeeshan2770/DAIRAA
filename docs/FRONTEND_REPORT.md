# Frontend transformation report (Soft Azure)

Honest scope note: DAIRA already had a React/TypeScript shell with role-based navigation, a command palette, glass primitives, light/dark/system themes, route-level code splitting and axe-clean pages. This pass **re-themed the whole application** to Soft Azure and **rebuilt the public front door**; it did not rewrite every page's layout.

## Done
1. **Design system**: new palette, Inter typography, glass surfaces, shadows, focus styles, dark alternative (`docs/DESIGN.md`). Applied app-wide through tokens, so all authenticated pages, auth pages, dashboards and admin tabs changed together.
2. **Public website**: new homepage (hero, trust points taken from existing platform rules, six service cards linking to real features, "free to start" and safeguarding panels, final call to action), sticky glass navigation with an "Explore" dropdown, a working mobile menu (previously there was none below the `sm` breakpoint), and a four-column footer.
3. **Navigation**: breadcrumbs added across the app. Sidebar collapse preference, command palette/global search, notifications and role-based menus already existed and are unchanged.
4. **University tools** (Batch 4) are built in the new style.
5. **Public statistics**: the homepage shows live counts of published universities, scholarship records, courses, programmes and opportunities from one anon-callable, aggregate-only function.
6. **Verification**: axe (light and dark) clean on the public pages and on student and admin app routes; the browser smoke run loads every route without page errors; 87 unit tests; 1128 database security checks.

## Not done, and why
- **Credential Vault and Account Creator**: built later (migration 0019, edge functions `vault` and `account-creator`); see `docs/ENTERPRISE_REPORT.md`. Untested against a real project.
- **Featured programmes and testimonials on the homepage**: the signed-out site cannot read those tables, and no approved testimonials exist. Nothing was invented. (Live published counts are now shown through `public_stats()`, migration 0017; any count of zero is hidden.)
- **Terms of service page**: a plain-language draft now exists at `/terms` (and an expanded `/privacy`), based on what the platform does. Not reviewed by a lawyer; open decisions are in `docs/LEGAL_DECISIONS.md`.
- **Admin tables**: the shared `DataTable` (search, sort, column visibility, paging, card layout on phones) is used for universities, users, audit log, accounts, vault, database results, payments and donations. Review queues (applications, volunteer applications, moderation reports, contact inbox) remain cards on purpose. Row context menus are not added.
- **Per-page layout rewrites** for mentor, volunteer and coordinator dashboards: they inherit the new look; their structure is unchanged.
- No real Supabase project, payment gateway or edge function has been exercised (unchanged known gaps).


See `docs/ENTERPRISE_REPORT.md` for the final 12-point report.
