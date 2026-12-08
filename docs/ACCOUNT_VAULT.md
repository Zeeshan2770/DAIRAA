# Accounts & access (migration 0036, edge function `account-admin`)

**Where:** Administration → *People* → **Accounts & access** (`/app/accounts/registry`). The old "Credential vault" for shared class logins is now called **Shared logins**.

## What it does
- Lists **every account** (name, e-mail, account ID, category, role, how it was created, registered, last sign-in, active/suspended, whether a password has been set, last credential activity) with search, filters and sorting.
- *How created*: registered independently, created by an administrator (Account creator), invitation link (older accounts only), through a mentor application, or linked. Every new sign-in is registered automatically by a database trigger; existing accounts were back-filled.
- **Actions** (each needs its own permission, each needs a short reason where it changes access, each is written to the account's history and the admin audit log): send password reset, change role/category, suspend, reactivate.
- **Permissions** ("Who may use this vault"): view records, create accounts, link accounts, manage roles, reset passwords, suspend, reactivate, view audit logs. *Until you grant anything, every administrator keeps full access* so nobody is locked out. After the first grant only people holding a permission can use it (the first grant also gives you all of them, and at least one person must always keep "manage roles"). Students, mentors and coordinators never see the vault.

## Passwords
No password, hash, token or reset link is stored or shown in the registry; Supabase Auth holds credentials and the database only reads a yes/no "has a password been set". The exception is the **Account creator**: accounts it creates are active immediately, with a password the administrator typed or the page generated. That password is shown once on the creation screen so you can hand it over, travels only to Supabase Auth, and is never saved by DAIRA. Anyone can be sent a password-reset e-mail from here afterwards.

## One account, one profile
A profile row **is** the account (its key is the Supabase Auth user id), so duplicates are impossible and linking never creates a second profile. People who exist only as a *Team & leadership* card have no sign-in; create their account with the Account creator when they need one.

## Deploy
1. Run `supabase/migrations/0036_account_registry.sql`.
2. `supabase functions deploy account-admin` (uses the built-in service role only after the permission check). Needs working e-mail (SMTP) settings, see `EMAIL_AND_CAPTCHA_SETUP.md`.
3. In Supabase → Authentication → URL configuration, make sure your site address and `/reset-password` are allowed redirect URLs.

## Not covered / honest notes
- Not run against a live Supabase project; password-reset e-mails depend on your e-mail settings.
- "Last credential activity" is the latest recorded event (creation, reset request, role or status change); the registry does not see password resets completed by the user.
- Suspension takes effect through the existing status checks (a suspended account has no platform role); a signed-in session stays valid until its token refreshes.
- The older Users page can still change roles/status; those changes are now recorded in the account history by a trigger.

## Linking a team card to a sign-in (migration 0037)
In Team & leadership → People → edit a person → *Linked DAIRA sign-in*, enter the e-mail of their existing account. One account can be on one card. The link is private (never in the public snapshot) and is recorded in that account's history. Remove it the same way.

## Additional roles (migration 0039)
A person keeps one **main role** and can hold **additional roles** on top (student, mentor, volunteer, coordinator). Set them in Accounts & access → open a person → *Additional roles* (needs the "manage roles" permission, a short reason, and is recorded in history).
- An extra **coordinator** gives staff tools (still behind two-step sign-in); not available to anyone under 18. Anything in the database that asks "is this person staff?" now includes them.
- Extra **mentor / volunteer** are labels: real mentor or volunteer powers still need DAIRA's own approval, as before.
- **Administrator** can only be a main role.
- A few older database rules that check the main role directly (for example who is notified of certain requests) still look at the main role only.
- Team-page titles (Co-Founder + CTO + Mentor...) are separate and already allow several per person.
