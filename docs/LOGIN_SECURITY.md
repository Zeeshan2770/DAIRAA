# Sign-in security

## What was wrong
Sign-in trusted Supabase's "Confirm email" switch and nothing else. With it off, registering with a wrong, mistyped or someone else's address returned a live session and the person was taken straight into the app.

## What is enforced now
| Layer | Control | Where |
|---|---|---|
| Database (strongest) | No session is issued for an unconfirmed email or a suspended account | `custom_access_token_hook` (migration 0027; you enable it in Auth → Hooks) |
| Database | Staff with an authenticator enrolled only get staff rights from a session that passed the code (aal2) | `mfa_ok()`, `is_admin()`, `is_staff()`, `current_role_name()` |
| App | Sign-up never enters the app on an unconfirmed address; the user is told to check email | `Register.tsx` |
| App | Login signs out any unconfirmed session; every protected page shows a "Confirm your email" screen with resend | `Login.tsx`, `Protected` in `App.tsx`, `Gates.tsx` |
| App | Admins and coordinators must set up and then use an authenticator app | `Gates.tsx`, `Protected` |
| App | Sign-up refuses mistyped domains (gmial.com), known throw-away inboxes, and guessable passwords; password reset checks the same | `authSecurity.ts` |
| App | Login cool-down after 4 wrong passwords (15 s doubling to 15 min) and neutral error messages | `Login.tsx` |
| App | Everyone can add or remove a second factor | `/app/security` |

## What this does not do (be honest with yourself)
- The hook and the two-step requirement exist only once you switch them on in Supabase (SETUP.md). Until then the app-side checks still apply, but they run in the browser and cannot stop someone calling the API directly.
- The browser cool-down can be cleared by an attacker. Real brute-force protection is Supabase's rate limiting and CAPTCHA.
- The disposable-address list is short and cannot be complete. Only the confirmation email proves an address.
- A staff member who has not enrolled an authenticator is not blocked at the database (so roll-out cannot lock you out); the app forces enrolment. If you want that enforced in the database too, enrol everyone first and then ask for a follow-up migration.
- Lost authenticator device: an administrator removes the factor in the Supabase dashboard (Authentication → Users) after verifying the person. There is no self-service bypass by design.
- Verified by: 1283-check SQL suite (hook refuses unconfirmed, suspended and unknown users; only the auth service can call it; staff rights follow aal2; students unaffected), 126 unit tests, and 8 browser scenarios (verify screen, challenge, enrolment, aal2 pass-through, student unaffected, security page, cool-down, sign-up checks) with accessibility checks. Not tested against a live Supabase project.

## Suggested next steps
Turnstile CAPTCHA on login and sign-up; "sign out everywhere" and active-session list; login alert emails for admins; audit-log entry for each admin sign-in; session time-box; backup recovery codes for staff.

## Added in migration 0032: recovery codes and staff sign-in alerts
- **Recovery codes.** Staff with two-step sign-in can make 10 single-use codes at /app/security. Only hashes are stored. A code does not sign anyone in: with a valid password it lets the `mfa-recovery` function remove the lost authenticator so a new one can be set up. 5 wrong guesses an hour are allowed.
- **Sign-in log and alerts.** Each staff session is recorded once (time, network address, browser). A device not seen in 90 days alerts the owner and all active admins in the app and writes an audit entry; the optional `security-alert` function also emails them. The first ever sign-in is recorded quietly.
- **CAPTCHA.** Optional Cloudflare Turnstile; appears only when `VITE_TURNSTILE_SITE_KEY` is set.
- **Limits.** Nothing here has been run against a live Supabase project. Network address and browser strings can be spoofed, so alerts are a hint, not proof. Staff without an enrolled authenticator are not blocked by the database.
Full steps: docs/EMAIL_AND_CAPTCHA_SETUP.md.
