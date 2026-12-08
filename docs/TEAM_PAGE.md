# Leadership & Our Team

**Public page:** `/our-team` (linked in the header and footer). **Admin:** Manage → Team & leadership (administrators only; "Super Admin" in this project is the existing `admin` role).

## How it works
- **Draft and publish.** Everything you save is a draft. The public page reads one function, `public_team_page()`, which returns the snapshot made when you last pressed **Publish**. Editing never changes the live page. "Preview page" shows exactly what Publish will put live. "Unpublish" takes it down.
- **One person, many designations.** Tick every title a person holds, choose one as the main title, and order the rest. The same designation cannot be added twice to one person (database-enforced). Up to 8 per person.
- **Designations, departments and groups are data.** Create, rename, reorder, turn off or delete them. Turning a designation off hides it on the website but keeps who held it. A department head is added to that department automatically.
- **Top leadership section is explicit.** Only people you tick "Show in the top leadership section" appear there, in the order you arrange. A title containing "Founder" does nothing by itself.
- **Groups.** Sections such as Directors or Volunteers. A section with nobody visible is hidden. People with no group, or in a turned-off group, are listed under "Team members".
- **Department filter** appears on the public page when departments have visible people.
- **Consent.** A person can be made visible only after you confirm they agreed to a public listing. Never list anyone under 18.
- **Privacy.** Team profiles hold no email, phone or account link. The published snapshot contains only name, text, photo, links, designations and departments.
- **Photos** go to the public `team-photos` bucket (PNG/JPEG/WebP, 2 MB; only administrators can write). Replaced or deleted photos are removed from storage on the next Publish, so the live page never shows a broken image.
- **Duplicates.** Two profiles cannot share a name (ignoring case); add a middle name to tell two real people apart.
- **Audit.** Publish, unpublish and member deletion are written to the admin audit log.

## Honest notes
- No real people are seeded; the page shows an empty state until you add and publish them.
- Tested against a scratch Postgres (SQL suite) and a mocked browser harness, not a live Supabase project.
- The page is client-rendered, so search engines see the heading and introduction from the pre-built shell, not the people list.

## Coordinators add their own profile (migration 0043)
Coordinators open **My team profile** (sidebar, or the Coordinator desk) and fill in their name, a title from the everyday team titles, one line about what they do, a short bio, up to 4 https links and a photo. They must tick that they agree to be listed publicly and are 18 or older. That sends a **request**; nothing is public.
- **You review in Manage → Team & leadership**: waiting requests appear at the top with a photo, bio and links. **Accept** creates the person's team card (linked to their account, consent and 18+ recorded from their ticks, visible) or updates their existing card. **Decline** can carry a short note they will see. A tick lets you publish the team page in the same step.
- Rejecting, withdrawing or replacing a photo removes the unused file. The Control centre's *Needs attention* list shows how many requests are waiting.
- Same safeguards as before: only active adults, an under-18 account can never be listed, names are unique (a clash gives a clear message), the public page still shows no e-mail or account details. If no title is chosen the card gets "Team Member"; change titles, group or departments afterwards in the normal editor.
- Coordinators can write only to their own folder of the `team-photos` bucket; the page they see is for the *coordinator* role (an extra "coordinator" role is accepted by the database, but the menu link and route follow the main role).
- Run `supabase/migrations/0043_team_profile_requests.sql` (after 0033, 0037, 0039, 0040, 0041). No new edge function.
- **Pre-filled (migration 0044):** the form starts from the coordinator's own DAIRA profile: name, headline (as "what you do"), bio and up to four social links, so they only check and tweak. The profile photo is not reused because it is stored smaller than the 1000 × 1000 px the team page needs; they upload one in the form.
