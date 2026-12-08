# Admin Dashboard Redesign — Report

Scope: admin/staff surfaces only. Public site and student portal untouched. No routes, RLS policies, role guards or audit logging were removed or weakened. No database changes.

## What changed
1. **Grouped, role-aware sidebar** (`src/shell/AppShell.tsx`): member links stay together; staff get a *Manage* group; admins additionally get *People*, *Administration* and *Security*. Coordinators never see admin groups (route guards still enforce this server-side of the UI). Collapsed mode shows dividers, full labels via tooltips; mobile drawer unchanged in behaviour.
2. **Topbar**: *Create* quick menu (live session, programme, opportunity, event, blog post, course; admins also "Create account"), Help link (`/support`), existing search/command palette, notifications, account menu with theme. Mobile overflow fixed (Help hidden on narrow screens).
3. **Dashboard** (`/app/admin`): all figures remain live counts (no placeholder data). "Waiting for a decision" tiles now open the correct Manage tab; "All accounts" opens Users; activity panel now reads the real `admin_audit` log (admin-only RLS) and links to the Audit log; added Audit log button.
4. **Manage**: tabs grouped into Programmes / Content / Community / Insight & people instead of one 20-tab scroller; consistent `t-admin-title` heading.
5. **Bug fix**: Control centre deep links (`?tab=Mentorship`, `Brand studio`, …) never selected a tab; Manage now matches key or label, case-insensitively.
6. **Unsaved-changes protection**: every side panel (`Drawer`) tracks edits; closing by Escape, backdrop or X asks "Discard changes?" (Keep editing / Discard). Saving and code-initiated closes are unaffected; search inputs and `data-no-dirty` fields are ignored.
7. **Contrast fix** in Mentorship admin (credential rows).
8. Glass surfaces already have solid fallbacks (`@supports not (backdrop-filter)`) and reduced-motion rules.

## Verification
- `tsc` clean; unit tests 110/110; production build OK.
- Browser checks (mocked API, since no live Supabase is used): admin and coordinator × desktop and mobile — deep link opens correct tab, tab counts per role (admin 20, coordinator 8), Create menu and role-specific items, sidebar groups per role, discard-changes flow (Keep editing / Discard), dashboard tile links and activity panel, axe (WCAG 2 A/AA + best-practice) clean, no horizontal overflow at 390 px.
- Regression: admin catalogue screens (4 theme/viewport combos), public catalogue, public nav, typography checks all clean.

## Update: workspaces and individual screens
- **Workspace switcher** (`src/lib/workspace.ts`, sidebar): admin and coordinator accounts that also use the student side choose **Admin/Staff** or **Student**. Each workspace has its own sidebar, mobile bottom bar, dashboard and home redirect. Staff tools (Manage, Create menu, admin groups, Vault) appear only in the staff workspace; the student workspace shows only student pages (`/app/student` is now open to staff roles, showing their own data). Opening a page from the other side switches workspace automatically; shared pages (messages, notifications, profile) keep the current one. The choice is remembered per browser. It changes navigation only; roles, route guards and RLS decide what an account may do.
- **Student-side limit:** server-side rules that check `role = 'student'` still apply to an admin account, so a student-only action may be refused for it. That is the database working as designed.
- **Every admin screen** (Users, Audit log, Database, Vault, Credits, Account creator, Control centre, Moderation, Assistance review and all 20 Manage tabs): one heading style, one section/card title style, one table style (`t-table`, roomier cells, sticky header), consistent spacing; Control centre gained a "Find a tool" filter; mobile overflow fixed on Credits; mobile bottom bar made solid for contrast.
- **Unsaved changes** now also guard page forms: typing in a text field or form, then clicking a link, using the tab close or reload, asks first. Table search boxes are exempt.
- **Tests:** 114 unit tests; browser run over 30 admin routes at desktop and 390 px (axe clean, one h1 each, no overflow), workspace switching both ways, leave-page prompt, role differences.

## Not done / honest limits
- Not tested against a real Supabase project or real data (per your instruction you apply migrations yourself).
- Dashboard charts remain the single real 14-day sign-up series; no further charts were added because no other real time-series exists.
- Inside the larger Manage modules (e.g. Membership, Site admin) the internal layouts are unchanged apart from the shared title/table styles above.
