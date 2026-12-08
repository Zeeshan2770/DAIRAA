# Permission matrix

Derived from `src/App.tsx` (route guards) and the migrations, then checked by the database security suite (997 checks). **The browser is never the security boundary**: route guards only decide what to show. Every read and write is enforced by row-level security (RLS) or a `SECURITY DEFINER` function in Postgres, and each role lookup comes from the server-side `profiles` row.

## Routes
| Area | Student | Mentor | Volunteer | Coordinator | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Public pages, blog, mentors page, certificate check | ✓ | ✓ | ✓ | ✓ | ✓ |
| Own dashboard `/app/<role>` | ✓ | ✓ | ✓ | ✓ | ✓ |
| Opportunities, live classes, messages, notifications, profile, learning, events, programmes, courses, membership, assistance (apply), assistant, university tools | ✓ | ✓ | ✓ | ✓ | ✓ |
| Mentor directory and bookings | ✓ | ✓ | ✓ | ✓ | ✓ |
| Mentor hub `/app/mentoring` | – | ✓ | – | ✓ | ✓ |
| Volunteering | ✓ | ✓ | ✓ | ✓ | ✓ |
| Teach / course authoring | – | when granted | – | ✓ | ✓ |
| Manage hub, moderation, create/edit live sessions | – | – | – | ✓ | ✓ |
| Credential vault | – | shared items only | shared items only | shared items only | ✓ |
| Account creator, credits manager, users, audit log, database workspace | – | – | – | – | ✓ |
| Mentors page admin, SEO, universities admin, donations, analytics | – | – | – | per tab | ✓ (some tabs admin-only) |

"Guard" and "enforcement" are different layers: a coordinator who types an admin-only URL is redirected, and even a hand-made request is refused by RLS.

## Data (measured on the migrated test database)
- 138 tables, **all with RLS enabled**.
- Visitors (not signed in) can read only 10 tables, each limited by policy to public rows: `blog_posts` (published), `credit_*` (4, public credits), `donation_settings`, `public_mentors` (published), `seo_*` (3).
- State changes go through `SECURITY DEFINER` RPCs with `set search_path = public`. Every function is revoked from `public`/`anon` and re-granted per need; the suite's lockdown audit fails if a new function is left open.
- Minors: direct messaging, mentor booking and vault sharing are restricted by database rules (tested), not by the interface.
- Service-role functions (`apply_verified_payment`, `account_item_done`, etc.) are callable only by the service role.

## Not enforced by the database (be aware)
- Role in the URL of the new sign-in pages is only a convenience: after sign-in the app reads the real role from `profiles` and signs out a mismatch.
- Storage policies were checked as policy text only; they have not been exercised against a real Supabase Storage service.
