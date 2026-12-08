# Admin Redesign — Phase 1 Audit

Scope: admin/staff surfaces only. The public site and the student portal are not changed. All routes, RLS, audit logging and role checks are preserved.

## Real admin routes (from `src/App.tsx`)
| Route | Screen | Roles |
|---|---|---|
| `/app/admin` | Admin dashboard (`dashboards/admin`) | admin |
| `/app/admin/control` | Control centre (link hub) | admin |
| `/app/admin/users` | Users | admin |
| `/app/accounts` | Account creator | admin |
| `/app/admin/audit` | Audit log (`admin_audit`) | admin |
| `/app/admin/database` | Database workspace | admin |
| `/app/admin/credits` | Credit manager | admin |
| `/app/vault` | Credential vault | admin, coordinator, mentor, volunteer |
| `/app/manage?tab=…` | Manage (tabbed) | admin, coordinator (+ staff roles) |
| `/app/moderation` | Reports / moderation | staff |
| `/app/live/new`, `/app/live/:id/edit` | Session editor | staff |
| `/app/assistance/review` | Financial assistance review | per route guard |

## Manage tabs (real keys)
Everyone on staff: programmes, applications, volunteers, opportunities, learning, events, blog, universities.
Admin only: catalogue (Programs & resources), mentorspage, brand, media, inbox, donations, assistant, analytics, mentorship, membership, seo, people.

## Current shell (`src/shell/AppShell.tsx`)
One shell for all roles: flat list of up to ~25 sidebar links (no grouping), collapsible desktop sidebar, mobile drawer + bottom bar, search/command palette (Ctrl K), notification bell, account menu with theme, breadcrumbs. No admin-specific grouping, no quick-create, no help link.

## Findings
1. **Bug (fixed):** Control centre linked to `?tab=Mentorship`, `Mentors page`, `Brand studio` etc. (labels), but Manage only matched lowercase keys, so deep links never opened the intended tab. Manage now matches key or label, case-insensitively.
2. Admin sidebar is a flat list mixing member features and admin tools; admin tools should be a grouped section.
3. Dashboard tiles for "Waiting for a decision" mostly link to bare `/app/manage` rather than the relevant tab (Mentor applications → mentorship, Volunteer applications → volunteers, Donations → donations, Messages → inbox, University reports → universities).
4. Dashboard "Recent activity" reads `user_activity_logs`, while sensitive admin actions live in `admin_audit`; the panel's link says "Audit and logs" but goes to Manage.
5. Dashboard data is already real (live counts, 14-day sign-up series from `profiles`); no placeholder numbers exist and none will be added.
6. Manage tab strip is a long horizontally scrolling list (20 tabs for admin); needs grouping or a section selector.
7. Page headers are inconsistent (`Header` in dashboards kit vs `PageHeader` in enterprise vs ad-hoc `h1`s).
8. Forms: unsaved-changes protection is not present on admin editors.
9. Breadcrumb labels cover admin routes but not Manage tabs.

## Plan (maps to tasks #61–#64)
- Phase 2/3: grouped, role-aware admin sidebar sections; topbar quick-create, help; solid fallback when `backdrop-filter` unsupported; reduced-motion respected.
- Phase 4: dashboard — fix tile deep links, source activity from `admin_audit`, quick actions; real data only.
- Phase 5/6: consistent `PageHeader`, tab grouping in Manage, unsaved-changes guard on editors.
- Phase 7/8: tests (role visibility, route access, axe, smoke), `docs/ADMIN_REDESIGN_REPORT.md`, clean-room build, zip.
