# Public event registration (guests, members, both, restricted)

One reusable system for every event, webinar, workshop or live session. It extends the existing `events` and `event_registrations` tables (migration 0007); there is no second event system. **Beyond the Classroom** (13 December 2026) is simply the first event using it (migration 0048).

## What a visitor sees
- `/events` lists public events; `/events/<address>` is the event's own premium page (hero, live countdown to the date in Asia/Karachi, topics, people, registration).
- Registration is a 4-step form for the student-guidance form (2 steps for the basic form): About you → Academic background → Interests and questions → Review and confirm. No account, no password.
- After a real, saved registration they land on `/events/<address>/registration/<reference>#t=<secret>`: **YOU'RE ON THE LIST!**, their reference, copy buttons, an `.ics` calendar file, a private link, cancel, and the joining details once the organiser releases them.
- "Already registered? Find my registration" (reference + the email used) issues a fresh private link.
- Signed-in DAIRA members register with the same form, name and email filled from their account. `/app/events` shows public events and sends members to the event page.

## Registration modes (per event, Event desk → Settings)
| Mode | Who can register |
|---|---|
| Both (default) | guests without an account, and DAIRA members |
| Guests only | anyone, through the guest form |
| Members only | signed-in DAIRA members (any programme, if the event is public) |
| Restricted | members of the event's programme only (the event must belong to a programme) |

Other settings: public page on/off and address, capacity, deadline, registration open/closed, published, time zone, "only the date is known" (shows *Session timing to be announced*; calendar file is all-day; nothing is invented), the form (`basic` or `student_guidance`), page text, and the private joining details.

## Security model (the important part)
- Guests have **no table access at all**. They can only call `register_guest_for_event`, `public_event(s)`, `get_event_registration`, `find_event_registration`, `cancel_event_registration` and `claim_event_confirmation_email`. No Supabase Auth user or profile is ever created for a guest. No service-role key is used anywhere in this feature.
- All validation is repeated on the server (`_event_register` and its helpers); the browser's checks only give friendlier messages.
- **Duplicates:** unique index on (event, normalised email) and on (event, member). A cancelled registration can be re-opened; an organiser-**removed** one cannot.
- **Capacity:** the event row is locked while registering, so the last place cannot be oversold.
- **Abuse:** hidden honeypot field; attempts are counted per network address (from Supabase's gateway headers), per event, per email/reference (`event_rate_limits`); refused attempts count too. Limits: 20 registrations per address per 10 minutes, 300 per event per 10 minutes, lookups 15 per address per 10 minutes and 6 per reference per hour. A school lab sharing one address is not blocked by these numbers.
- **Confirmation access:** the secret token is 244 random bits shown once, stored only as a SHA-256 hash, and carried in the URL **fragment** (never sent to servers or referrers). Reference alone opens nothing.
- **Joining details** (`event_access`) are readable by organisers only and returned to a participant only with a valid token (or their own member session), only while their registration is active, and only after release (manual or at a set time).
- **Anonymous questions** live in `event_questions` with no registration id and only a date (no time), so they cannot be matched to a person by timing. Organisers see the text, never the sender. Questions with a name are shown with the name, because the person chose that.
- **Reads:** `event_registrations` exposes named columns only (never the token hash). Members read only their own row; organisers read via RLS and the `admin_*` functions, which check `can_manage_content` (admins, and coordinators of the event's programme). Every status change, delete and export is written to the audit log.
- Confirmation pages are `noindex` and disallowed in `robots.txt`.

## Organiser tools (Manage → Events → open an event)
Overview (capacity bar, guests vs members, by education level, institution, city, NOP interest, question counts) · Registrations (search, filter by type and status, change status, delete, **Export CSV**, audited; spreadsheet-formula-safe) · Questions (named and anonymous, mark selected/answered/hidden) · Settings.

## Deploy
1. Run, in order, in the Supabase SQL Editor (or apply `supabase/all_in_one.sql` on a fresh project): `0047_public_event_registration.sql`, then `0048_seed_beyond_the_classroom.sql` (optional: the first event; safe to skip or edit).
2. Deploy the app (no new environment variables are required for registration).
3. Optional confirmation emails: `supabase functions deploy event-registration-email` and set secrets `BREVO_API_KEY`, `ALERT_FROM_EMAIL`, `ALERT_FROM_NAME`, `SITE_URL=https://your-site`. Without them the page says nothing about email and everything else works. (These are the same Brevo secrets as `security-alert`.)
4. Add the joining link: Manage → Events → *Beyond the Classroom* → Settings → *Joining details*; tick **Release** when you are ready.

## Add a new event
Manage → Events → New event → tick *Public event page* → open it in the event desk and fill Settings. Reuse the `basic` form, or the `student_guidance` form. A new form means one entry in `src/lib/eventForms.ts` **and** the matching branch in `_event_register`; `src/lib/eventForms.test.ts` checks the option lists stay identical.

## Test it
- `supabase/tests/run.sh <throwaway-db-url>` runs the whole security suite, including new checks for: anonymous cannot read/insert anything, drafts and member-only events refuse guests, consent/email/honeypot, duplicates, capacity, token open/wrong/rotated, joining details hidden until released, rate limiting, members, anonymous-question separation, organiser authorisation, audited export, removal.
- `npm test` runs `eventForms.test.ts` (validation, payload, option parity with SQL, Asia/Karachi conversion, countdown, `.ics`, token, email text).
- Manual: open `/events/beyond-the-classroom` signed out on a phone; register; check the success page, copy the reference, download the calendar file, open the private link in a private window, cancel and re-register; as an admin open the event desk and export.

## Known limits (read these)
- No CAPTCHA on the guest form: protection is honeypot + database rate limits + capacity + organiser removal. If you are targeted, add Cloudflare Turnstile verification in front (an edge function that checks the token and then calls the same function).
- A duplicate message confirms that an email is already registered for that event (rate-limited; needed for a usable message).
- Rate limits use the gateway's address headers; behind an unusual proxy they may fall back to the per-email and per-event limits only.
- Programme-restricted events and per-programme organisers rely on the existing `can_manage_content` and programme membership rules.
- The page says "DAIRA" (the name used everywhere else in this project).
