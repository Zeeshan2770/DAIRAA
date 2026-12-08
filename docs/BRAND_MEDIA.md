# Brand and media studio

| Piece | Where |
|---|---|
| Tables, RPCs, bucket, policies, audit log | `supabase/migrations/0021_brand_media.sql` |
| Image checks and crop maths | `src/lib/imageTools.ts` (+ tests) |
| SVG sanitiser (allow-list rebuild) | `src/lib/svgSanitize.ts` (+ 12 tests) |
| Reusable uploader (check, rotate, crop, resize, alt text, upload, register) | `src/ui/ImageUploader.tsx` |
| Media library and brand studio screens | `src/pages/manage/BrandMedia.tsx` (Manage → Brand studio, Media library) |
| Published brand in the app (logo, favicon) | `src/lib/brand.ts`, `Logo` in `src/ui/primitives.tsx` |

## Rules enforced by the database (tested)
Administrators only; path must start `brand/` or `media/` with no `..`; only image types; 5 MB cap; alt text (3+ characters) unless decorative, favicon or icon; one draft and one published version at a time; ICO only as favicon; no SVG as social image; a file in the live brand or search settings cannot be deleted; rollback re-checks that every file still exists; every action is written to an append-only audit table.

## Honest limits
- Browser-side image processing means a determined admin could upload something the database cannot inspect; the database and bucket limit type and size but cannot read pixels.
- SVGs are served from the storage domain and only shown through `<img>`, which never runs scripts.
- Image *resizing* happens on the admin's device; there is no server-side image pipeline or CDN transformation.
- Not tested against a real Supabase Storage service. Only mocked requests were checked in a browser.
