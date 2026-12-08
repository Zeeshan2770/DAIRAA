# Free confirmation emails, sign-in alerts and CAPTCHA — step by step

Everything here is done in dashboards (Supabase, Brevo, Cloudflare, Netlify). Nothing in this guide has been tested against your live project; test each step with a throwaway account.

## Part A. Confirmation emails that really arrive (free)

**Why this is needed.** Supabase's built-in mailer only delivers to members of your Supabase organisation and is limited to a few emails an hour. Real students will not receive anything until you plug in your own sender (SMTP).

### A1. Turn confirmation on
Supabase → Authentication → Sign In / Providers → Email → switch **Confirm email** ON. Save.

### A2. Choose a free sender
**Option 1 (recommended): Brevo, free plan, about 300 emails/day.**
1. Create an account at brevo.com.
2. Senders, Domains → add a **sender** (an address you can open, e.g. your own mailbox) and verify it by the link Brevo emails you.
3. If you own a domain, also add it under Domains and add the DKIM and SPF/DMARC DNS records Brevo shows. Without a domain, mail from a Gmail/Outlook sender address often lands in spam; a domain fixes that.
4. SMTP & API → SMTP tab: note the server (smtp-relay.brevo.com), port 587, your login, and click **Generate a new SMTP key**. Copy the key now; it is shown once.

**Option 2 (no domain, testing only): a Gmail account.** Turn on 2-step verification, create an App Password, and use smtp.gmail.com, port 587, your Gmail address and that app password. Gmail limits daily sending and is not meant for production; treat these details as unverified and check Google's current rules.

### A3. Plug it into Supabase
Authentication → Emails (or Settings → SMTP) → **Enable custom SMTP**.
- Sender email: the verified sender. Sender name: DAIRA.
- Host / port / username / password: from Brevo (the SMTP key is the password).
Save.

### A4. Raise the email rate limit
Authentication → Rate Limits → increase "emails sent per hour" (the default after custom SMTP is low). Keep it under your Brevo daily quota.

### A5. Redirect URLs
Authentication → URL Configuration: **Site URL** = your Netlify address (e.g. https://your-site.netlify.app). Add the same plus `http://localhost:5173` to **Redirect URLs**.

### A6. Check the email text
Authentication → Email Templates → Confirm signup. Keep `{{ .ConfirmationURL }}`. Plain wording, no promises about scholarships.

### A7. Test
Register with a new address you control. Expected: the app says "check your email", nothing opens until you click the link, and an unconfirmed account cannot sign in. If nothing arrives, check Brevo → Logs, then spam.

## Part B. Staff sign-in alerts by email (optional)
The in-app alert (bell) works without any of this. For email as well:
1. Run migration 0032.
2. Brevo → SMTP & API → **API keys** → create one.
3. Supabase → Edge Functions → deploy `mfa-recovery` and `security-alert` (from `supabase/functions/`). Keep "Verify JWT" ON for both.
4. Edge Functions → Secrets: `BREVO_API_KEY`, `ALERT_FROM_EMAIL` (your verified sender), `ALERT_FROM_NAME` (DAIRA).
`mfa-recovery` needs no extra secrets. Test: sign in as staff from a new browser profile and watch for the bell alert and email.

## Part C. CAPTCHA (Cloudflare Turnstile, free)
1. dash.cloudflare.com → Turnstile → **Add widget**. Name: DAIRA. Hostnames: your Netlify domain (and `localhost` for testing). Mode: Managed. Create.
2. Copy the **Site key** (public) and **Secret key** (private).
3. **Netlify first:** Site settings → Environment variables → add `VITE_TURNSTILE_SITE_KEY` = Site key. Trigger a new deploy. The widget now appears on sign-in, register and forgot-password.
4. **Then Supabase:** Authentication → Attack Protection (Bot and Abuse Protection) → enable CAPTCHA → provider Turnstile → paste the **Secret key**. Save.
   Order matters: if Supabase enforces CAPTCHA before the site sends tokens, nobody can sign in. If you cannot find the toggle on your plan, tell me and we will adjust.
5. Test: sign in and register. If the widget does not show, check the Turnstile hostname list and that the Netlify deploy finished.
To switch off: remove the Supabase setting first, then the Netlify variable.

## Do these in this order
Migrations to 0033 → Confirm email + SMTP → rate limit and URLs → Auth hook and MFA (see LOGIN_SECURITY.md) → deploy the two functions and secrets → Turnstile (Netlify, then Supabase) → test every flow.
