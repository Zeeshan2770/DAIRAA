-- =====================================================================================
-- 0020  Content and SEO population (additive, conflict-safe, idempotent)
--
-- * Adds search-engine metadata for public pages that had none, and marks sign-in/utility pages noindex.
-- * Adds assistant knowledge entries that describe ONLY features that exist in this codebase.
-- * Adds three evergreen guidance posts as DRAFTS. Nothing is published; an administrator reviews and publishes.
-- Never overwrites anything an administrator has already edited (ON CONFLICT DO NOTHING / WHERE NOT EXISTS).
-- Contains no contact details, statistics, testimonials, opportunities, prices, deadlines or legal claims.
-- Safe to run more than once. No DROP, TRUNCATE or DELETE.
-- =====================================================================================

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

-- ---------- 2. Assistant knowledge (facts about DAIRA itself; the assistant is told to use only these) ----------
insert into public.assistant_knowledge(title, body, sort_order)
select v.title, v.body, v.sort_order from (values
  ('What DAIRA is', 'DAIRA is a community and learning platform for young people. It brings together opportunities such as scholarships and programmes, courses, live classes, mentors and university information in one place. The tagline is "Connecting Potential. Creating Possibilities."', 10),
  ('Who can use DAIRA', 'Students, mentors, volunteers, coordinators and administrators each have their own role. A free student account is the starting point. Students under 18 are given extra safeguards, for example in messaging and in which tools they can use.', 20),
  ('How to become a mentor', 'Create an account and apply to become a mentor from your profile. A DAIRA coordinator or administrator reviews every application, and a mentor only appears to students after being approved. Approval is not automatic.', 30),
  ('Finding opportunities', 'The Opportunities area lists scholarships, programmes and similar listings published by the DAIRA team. Each listing links to its official source. Always confirm the deadline and requirements on the official page before applying, because they can change.', 40),
  ('University tools', 'University tools let students browse universities, compare them, save favourites, track their own applications and get a match based on their preferences. Each record shows when its information was last checked and links to the official source. Fees, deadlines and scholarships change, so confirm them with the university. If something looks wrong, use the report button so the team can review it.', 50),
  ('Courses and certificates', 'Courses are made of lessons, quizzes and assignments. A certificate is issued when a course is completed and can be checked on the public Verify certificate page using the certificate code.', 60),
  ('Live classes', 'Live classes are scheduled sessions run on the meeting provider shown on each session page (for example Zoom or Google Meet). Students join from the session page when the session is open, and can add it to their calendar. DAIRA does not run the video call itself.', 70),
  ('Membership and limits', 'Some features have limits on the free plan and more on paid plans. Your Membership page shows exactly what your plan includes and how much of each limit you have used. Payment methods and plan details are shown there, not here.', 80),
  ('Financial assistance', 'Students who cannot afford a membership can apply for financial assistance from the Financial assistance page. Applications are reviewed by the DAIRA team, and sending an application does not guarantee approval.', 90),
  ('Safety and privacy', 'DAIRA is not a counselling or crisis service. If someone may be in danger or in distress, they should contact local emergency services or a trusted adult right away. Personal details are shared only as described on the Privacy page, and direct messages follow the safeguarding rules for students under 18.', 100),
  ('Getting help from the team', 'Use the Contact page to send a message to the DAIRA team. Do not include passwords or payment details in a message.', 110)
) as v(title, body, sort_order)
where not exists (select 1 from public.assistant_knowledge k where k.title = v.title);

-- ---------- 3. Draft guidance posts (status = draft: NOT published) ----------
insert into public.blog_posts(slug, title, excerpt, body, tags, author_name, status, seo_title, seo_description) values
('how-to-structure-a-scholarship-application', 'How to structure a scholarship application',
 'A simple, repeatable way to organise your documents, your story and your time before a scholarship deadline.',
 E'Most scholarship applications ask for the same few things in different wording. If you organise them once, every later application gets easier.\n\n## Start with the official page\n\nRead the official announcement from top to bottom before you write anything. Note the deadline, the eligibility rules, the documents required and how to submit. Rules change between years, so use the current official page, not a friend\'s old copy.\n\n## Build a document folder\n\nKeep scanned copies of the documents you will need again: identity document, transcripts, certificates and recommendation letters. Name files clearly and keep them in one folder.\n\n## Write your story in three parts\n\nWhere you are now, what you want to do and why, and how this opportunity helps. Use real examples from your own experience. Short and specific is better than long and general.\n\n## Work backwards from the deadline\n\nPick your own deadline a week before the real one. Leave time for a mentor or teacher to read your draft and for problems with uploads.\n\n## Check before you submit\n\nRead the checklist one last time, make sure every required file is attached, and keep a copy of what you sent.',
 array['scholarships','applications'], 'DAIRA team', 'draft', 'How to structure a scholarship application | DAIRA', 'A repeatable way to organise documents, your story and your time before a scholarship deadline.'),
('getting-the-most-from-a-mentoring-session', 'Getting the most from a mentoring session',
 'Simple preparation that helps students and mentors use their time well.',
 E'A mentoring session is short. A little preparation makes it count.\n\n## Before the session\n\nWrite down one or two specific questions. "How do I improve my personal statement?" is easier to answer than "Can you help me?". Share any document you want feedback on ahead of time if your mentor agrees.\n\n## During the session\n\nTake notes. If you do not understand something, ask. A mentor shares experience and opinions; the decision is always yours.\n\n## After the session\n\nWrite down the two or three things you agreed to do and a date for each. If something was helpful, say so. Feedback helps mentors too.\n\n## Stay within the platform\n\nKeep your conversations on DAIRA. Never share passwords or payment details with anyone, including mentors. If a conversation makes you uncomfortable, report it using the report button.',
 array['mentoring','students'], 'DAIRA team', 'draft', 'Getting the most from a mentoring session | DAIRA', 'Preparation tips that help students and mentors use a mentoring session well.'),
('using-university-information-wisely', 'Using university information wisely',
 'How to treat fees, deadlines and rankings you find online, including on DAIRA.',
 E'Information about universities changes often. Treat anything you read, here or elsewhere, as a starting point.\n\n## Always go to the source\n\nDeadlines, fees, entry tests and scholarship rules are decided by the university. Open the official admissions page and confirm before you plan around a number.\n\n## Check the date\n\nLook for when the information was last checked. If it is old, assume it may be out of date.\n\n## Compare on more than one thing\n\nCost matters, but so do the programme itself, location, the recognition of the degree and the support available. Make a short list of what matters most to you and compare against that list.\n\n## Report mistakes\n\nIf something on DAIRA looks wrong, use the report button on that university so the team can review it.',
 array['universities','guidance'], 'DAIRA team', 'draft', 'Using university information wisely | DAIRA', 'How to treat fees, deadlines and other university information: confirm with the official source.')
on conflict (slug) do nothing;
