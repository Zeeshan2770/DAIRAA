-- SEO metadata only (section 1 of migration 0020). Conflict-safe; never overwrites admin edits.
-- ---------- 1. SEO metadata for public pages (titles <= 60 chars, descriptions <= 160 where possible) ----------
insert into public.seo_pages(path, title, description, noindex) values
  ('/blog', 'DAIRA blog: guidance for students and mentors', 'Practical guidance on scholarships, applications and learning, written for students and mentors in the DAIRA community.', false),
  ('/verify-certificate', 'Verify a DAIRA certificate', 'Check that a DAIRA course certificate is genuine by entering the certificate code printed on it.', false),
  ('/login', 'Sign in to DAIRA', 'Sign in to your DAIRA account.', true),
  ('/register', 'Create a DAIRA account', 'Create a free DAIRA account to explore opportunities, courses and mentors.', false),
  ('/forgot-password', 'Reset your DAIRA password', 'Request a link to reset your DAIRA password.', true),
  ('/reset-password', 'Choose a new password', 'Choose a new password for your DAIRA account.', true),
  ('/verify', 'Verify your email', 'Confirm your email address to finish setting up your DAIRA account.', true),
  ('/suspended', 'Account suspended', 'This DAIRA account is currently suspended.', true),
  ('/unauthorized', 'Access not allowed', 'You do not have access to this page.', true),
  ('/session-expired', 'Session expired', 'Your session has ended. Please sign in again.', true),
  ('/sign-out', 'Sign out of DAIRA', 'Sign out of your DAIRA account.', true)
on conflict (path) do nothing;

-- Organisation name only where an administrator has not set one.
update public.seo_settings set organization_name = 'DAIRA' where id and organization_name is null;

