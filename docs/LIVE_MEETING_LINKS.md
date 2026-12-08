# Live classes: several meeting links per class

## For administrators and coordinators
Open a class (New session or Edit) and use **Meeting Platforms & Access Links**.
- **Add another platform** as many times as you like: Zoom, Google Meet, Microsoft Teams, YouTube Live, or "Other / custom" with any name you type (for example Jitsi).
- Each entry has a platform, a name shown on the button, the address, an optional label ("Backup link"), optional access instructions (passcodes) and a **Primary meeting option** choice.
- Use the arrows to reorder, the bin to remove one. Saving updates the existing links in place; the class is never recreated.
- Known platforms must use their real address (a Zoom entry must be a zoom.us address, and so on). "Other" accepts any `https://` address. `http://`, `javascript:` and addresses containing a password are refused, in the form and again in the database.
- There is no maximum number of links.

## For students
The class page shows **Join live class** with one button per link: "Join via Zoom", "Join via Google Meet", "Join via Microsoft Teams", "Watch on YouTube Live", "Join via <custom name>". The primary one is marked and listed first. Each opens in a new tab. Access instructions appear after pressing the button. A class with no links shows no buttons.

## Security (unchanged in spirit)
- Meeting addresses are never readable by students or the public. The class page lists only platform names; each address is released one at a time by `get_session_join_link()`, which re-checks sign-in, access to the class, registration, the 15-minute join window and cancelled/completed status.
- Passcodes in access instructions are released only with the address.
- Only people who could already manage a class can read or change its links.
- The read-only database workspace cannot read meeting addresses.
- Joining is still recorded as an unverified click, never as verified attendance.

## Upgrade notes
- Run `supabase/migrations/0034_live_meeting_links.sql`. Every existing link becomes that class's primary link (kept as "other" if it did not look like its provider's real address). The old single-link table is kept in step with the primary link, so older features keep working.
- The class's `provider` field (used for reminders and join tips) is set automatically from the primary link, or the first Zoom/Meet/Teams link.
