# Typography & Font System Report

## Font selected
**Plus Jakarta Sans** (variable, weights 200–800), self-hosted via `@fontsource-variable/plus-jakarta-sans`.
- Subsets shipped: `latin` (~27 KB WOFF2) and `latin-ext` (~22 KB WOFF2); the browser downloads only what a page needs (`unicode-range`).
- `font-display: swap` with a metric-adjusted fallback (`Plus Jakarta Sans Fallback`) to limit layout shift.
- No third-party font requests: Google Fonts `<link>` tags removed from `index.html`; CSP in `public/_headers` and `vercel.json` no longer lists Google font hosts.
- DM Sans (the prompt's alternative) was not needed.

## Urdu
No Urdu body content exists in the product (only the "اردو (Urdu)" language label), so Noto Nastaliq Urdu was **not** added, to avoid shipping an unused font. If Urdu content is added later, add a `:lang(ur)` rule with a Nastaliq face and a taller line-height.

## Tokens (`src/index.css`, `:root`)
`--font-primary`, `--font-mono`, size scale `--text-xs … --text-4xl`. Tailwind `fontFamily` maps to `var(--font-primary)`, so there is a single source of truth.

## Role classes
`.t-hero`, `.t-page`, `.t-section`, `.t-sub`, `.t-card`, `.t-lead`, `.t-meta`, `.t-label`, `.t-admin-title`, `.t-metric`, `.t-table`, and `.prose-reading` for long-form articles (comfortable measure and line height). Hero/page titles use fluid `clamp()` sizes.

## Components updated
Public hero and page headings, navigation, blog article reader (`RichText` now takes `variant: 'ui' | 'article'`), catalogue pages, admin `PageHeader` (`t-admin-title`), prerender inline fallback font.

## Testing
- Browser check, 24 combinations (light/dark × desktop/mobile × pages incl. 200 % zoom emulation): font loads, no external font requests, no horizontal overflow, no clipped headings, no text under 12 px, axe clean.
- Regression after the change: public catalogue (8 routes × 4 themes/viewports), admin catalogue screens (4 combos) and public nav (4 states) axe-clean.
- Unit tests: 110/110 (includes `typography.test.ts`); `tsc` clean; production build OK.

## Performance
+~49 KB of WOFF2 (latin + latin-ext, cached long-term), minus two Google Fonts round trips and their render-blocking CSS. The latin subset is the only one used by typical English pages.

## Remaining notes
- No italic face is shipped; italics are browser-synthesized (rare in the UI).
- Admin tables and sidebar use the shared scale but will be re-checked during the admin redesign.
