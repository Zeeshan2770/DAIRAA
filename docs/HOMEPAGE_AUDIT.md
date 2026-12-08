# Homepage transformation — audit and content map

## What exists today (before)
- `PublicShell` (src/pages/public/PublicPages.tsx): sticky header with a simple Explore dropdown, 8 nav links, basic 4-column footer.
- `Home`: text hero from `src/content/publicPages.json`, live counts (`public_stats`, shown only when > 0), six service cards, mentors section (`public_mentors` view, admin-managed photos), two text cards, closing CTA.
- Public data already available: universities/programmes/resources (0024–0025 RPCs, `public_search`), blog posts (`blog_posts` published rows), mentors, `public_stats`, brand slots (logo, hero…) managed in the Brand & Media Studio.
- Tools in place: React 18, Framer Motion, Tailwind, Plus Jakarta Sans (self-hosted), prerender at build time, `useSeo` with JSON-LD.

## Gaps found
1. No public scholarships list (scholarship records only on university pages and in the signed-in app) → added `public_scholarships` + `/scholarships` (migration 0026).
2. Nothing live for a homepage university/scholarship spotlight → added `public_home_spotlight`.
3. No approved student stories exist anywhere in the data model → the homepage shows an honest invitation to share a story, never invented testimonials.
4. No authentic group photograph exists in the project and none may be generated or sourced as stand-ins → the hero uses a spatial composition of live platform cards and a "hero" brand slot: when an admin uploads a real photograph (with alt text) in the Brand & Media Studio it appears in the hero automatically.
5. Opportunities, University Matcher, Financial assistance live behind sign-in (`/app/...`) → the homepage describes them and links signed-in users straight in, signed-out visitors to registration (existing behaviour).
6. Footer lacked structure; nav lacked descriptions.

## Section → real source
| Section | Source / destination |
|---|---|
| Navigation (mega-menu) | Universities `/universities`, Scholarships `/scholarships`, Opportunities `/app/opportunities`, Resources `/resources`, University Matcher `/app/universities?tab=matcher`, Mentors `/mentors`, Students `/for-students`, Become a mentor `/for-mentors`, Blog `/blog`, About `/about`, Login/Dashboard |
| Hero | Static copy; floating cards from `public_home_spotlight`; optional brand `hero` slot photo |
| Discovery bar | `public_search` suggestions + links into `/universities?q`, `/programs?q`, `/resources?q`, `/scholarships?q` |
| Introducing DAIRA, Mission story, Why DAIRA | Static copy from the brief (no claims of impact) |
| Ecosystem modules | Real routes only |
| University spotlight | `public_home_spotlight().universities` |
| Scholarship spotlight | `public_home_spotlight().scholarships` (status shown exactly as recorded) |
| How it works | Static |
| Mentors | `public_mentors` (existing) |
| Student stories | None yet → invitation + `/contact` |
| Insights | latest published `blog_posts` (slug links) |
| Community pathways | `/register`, `/for-mentors`, `/support` |
| FAQ | Static, visible text matches FAQPage JSON-LD |
| Final CTA, Footer | Real routes; no social links (none configured) |

## Preserved
Routes, auth, dashboards, admin, RLS. No existing table changed.
