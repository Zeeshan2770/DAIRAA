# Security hardening checklist

Done in this repository
- Content-Security-Policy is now **enforced** (`public/_headers`). If something breaks after deploy (a blank image, a blocked script), open the browser console, find the "Refused to load…" line and add only that host to the matching directive.
- Edge functions answer CORS requests only from `ALLOWED_ORIGIN` once you set it (see below). Until then they still allow `*`.
- CI (`.github/workflows/ci.yml`) runs typecheck, tests, build, database security tests and a high-severity `npm audit`. **Turn on "Require status checks" in GitHub branch protection and make Netlify deploy only from the protected branch**, so a failing build can never reach production.
- `public/.well-known/security.txt`: replace `YOUR-DOMAIN`, the contact email and renew `Expires` each year.

Do in Supabase (dashboard)
1. Functions → each function → Secrets: add `ALLOWED_ORIGIN = https://your-domain` (exact, no trailing slash). Redeploy the six functions.
2. Auth → Attack Protection: enable CAPTCHA (Cloudflare Turnstile) and leaks protection (HaveIBeenPwned). Auth → Rate Limits: lower sign-in, sign-up and token-refresh limits.
3. Auth → URL configuration: keep only your real domain(s) in the redirect list; remove localhost for production.
4. Database → Backups: enable daily backups; on a paid plan enable Point-in-Time Recovery.
5. Settings → API: never expose the service-role key; confirm "Enable RLS" advisor shows no warnings (Advisors → Security).
6. Re-enable two-step sign-in for admins before launch (`MFA_REQUIRED = true` in `src/App.tsx` and run `supabase/optional/mfa_on.sql`).

Do in Cloudflare (DDoS and bots; free plan is enough to start)
1. Add the domain, switch nameservers, set DNS records to **Proxied** (orange cloud).
2. SSL/TLS → Full (strict). Turn on Always Use HTTPS and HSTS.
3. Security → Bots: Bot Fight Mode on. Security → Settings: Security level Medium.
4. Security → WAF → Rate limiting rules: `/login*`, `/register`, `/forgot-password`, `/contact` → e.g. 10 requests per minute per IP, action Block/Challenge.
5. Turn on "Under Attack" mode only during an active attack.
6. In Netlify, restrict the site to Cloudflare if you want only proxied traffic.

Operations
- Add error monitoring (Sentry free plan) and uptime alerts.
- Write down who is called, and what is switched off first, if an incident happens (suspend accounts, rotate keys, revoke sessions).
- Rotate the Supabase keys and `VAULT_KEY` after anyone who had them leaves.
- Before launch with real users and money: independent review or penetration test of RLS policies, payments and the vault.
