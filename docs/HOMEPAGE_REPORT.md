# Homepage transformation report

## Implemented
Premium navigation (Explore mega-menu, mobile drawer, Login / Get started); cinematic hero "Your Potential Deserves an Opportunity."; discovery bar wired to real search (`/universities`, `/scholarships`, mentors, resources); intro; scroll-driven mission story; ecosystem modules; university and scholarship spotlights from the live database; How DAIRA works; mentors; student stories; articles; Why DAIRA; community pathways; FAQ accordion; final CTA; dark premium footer. Font: Plus Jakarta Sans.

## Routes connected
/universities, /universities/:slug, /scholarships (new public page), /programs, /resources, /mentors, /blog, /about, /contact, /support, /login, /register, /app/matcher.

## Data integrations
- `public_home_spotlight()` and `public_scholarships()` (migration 0026), whitelisted for anonymous visitors; internal notes never exposed.
- Scholarship status shown exactly as recorded (open / not confirmed / unknown). University deadline status shown as "not confirmed by DAIRA" unless confirmed.
- Mentors and articles come from existing published data.

## Honesty decisions
- No student stories table exists, so the section is an invitation and a link to /contact. No testimonials were invented.
- No authentic photography is bundled; the hero is a composition of live cards. An admin can upload a "hero" image in Brand & Media Studio.
- No statistics, partners, or social links are invented.

## Motion and accessibility
CSS/IntersectionObserver reveals, floating cards, orbit and network animation, scroll-linked path line (with fallback). All gated by the motion setting and `prefers-reduced-motion`. axe clean in light/dark x desktop/tablet/mobile and reduced motion; no horizontal overflow.

## SEO
Prerendered `_home.html` (served for `/`) with the h1, FAQ text, Organization + WebSite (search action) + FAQPage JSON-LD; `/scholarships` prerendered; sitemap includes /scholarships. FAQ text lives in `src/content/homeFaqs.json` so page and JSON-LD stay identical.

## Verified
tsc clean; 114 unit tests; SQL suite; browser + axe on home (9 combos), public catalogue, admin/coordinator shells, routes. Verified against a mocked API, not your live Supabase.

## Limitations
Spotlights stay empty until universities/scholarships are published; Urdu font not added; no social links until you supply them; live data not tested against your Supabase.
