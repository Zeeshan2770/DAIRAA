# Advanced profiles (migration 0035)

Every member can now build a fuller profile at **/app/profile**:

- **Photo** – uploaded to a private bucket (`profile-photos`, 2 MB, PNG/JPG/WebP). The browser crops it to a square, resizes it to 512 px and re-encodes it, which also drops camera metadata (such as location). It is shown through short-lived signed addresses.
- **Headline** (120 characters), **bio** (600), **city**, **skills** (up to 10), plus the existing name, country, school and interests.
- **Social links** – LinkedIn, GitHub, X, Instagram, Facebook, YouTube, TikTok, Behance, Medium and any website. Each network accepts only its real address (checked in the page and again in the database); https only, no passwords in addresses, no duplicates, up to 8 per person.
- **Visibility** – *Private* (default: you and staff) or *Signed-in members* (other signed-in members can open `/app/members/<id>`).
- **Profile strength** – a percentage based only on things the person can do on the page.
- A **live preview** of the card as others would see it.

## Safety rules (enforced in the database, not just the page)

- A card never contains email, phone, education level, interests, or the under-18 flag.
- **Under-18 accounts** are always private, cannot add social links, and their card is never returned to other members (staff can still see it for safeguarding).
- Suspended accounts return no card.
- A photo path must be in the owner's own folder. Other members can read a photo only when the owner chose "Signed-in members" and is not a minor.
- Links and visibility cannot be changed by anyone else; staff can remove a link.

## What to run

Run `supabase/migrations/0035_profiles_advanced.sql` in the SQL editor (it is also in `supabase/all_in_one.sql`). Nothing existing is changed. Then redeploy the site.

Not changed: the old `avatar_url` column still works for people who have one; a new photo takes priority.

## Mentors directory (migration 0038)
Listed mentors (approved, active, adult, visible) now show their uploaded photo on the directory, their profile page and the student dashboard. Their social links appear only if the mentor set their profile to "Signed-in members". Contact details are never part of the listing.
