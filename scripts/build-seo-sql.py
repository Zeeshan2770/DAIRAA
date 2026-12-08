#!/usr/bin/env python3
"""Builds supabase/migrations/0029_seo_complete.sql. Fills BLANK SEO fields only (coalesce); never overwrites an admin edit.
Titles must be 20-60 chars, descriptions 70-160 and titles unique: these are the admin 'Health' checks, asserted here."""
import json, sys
root = sys.argv[1] if len(sys.argv) > 1 else '.'
q = lambda s: "'" + s.replace("'", "''") + "'"
# path: (title, description, schema.org type)
P = {
 '/': ('DAIRA: Universities, Scholarships and Mentors in Pakistan', 'Discover universities, find scholarships, meet mentors and explore guidance in one place. DAIRA: Connecting Potential. Creating Possibilities.', None),
 '/about': ('About DAIRA: Connecting Students to Opportunity', 'DAIRA connects young people with scholarships, mentoring, learning and community, with safeguards for young people and open, fair access.', 'AboutPage'),
 '/for-students': ('DAIRA for Students: Scholarships, Courses, Mentors', 'Explore scholarships and programmes, learn with courses, meet mentors and get help with membership costs. Start free on DAIRA.', 'WebPage'),
 '/for-mentors': ('Become a DAIRA Mentor: Guide Students Forward', 'Share your experience with students. Apply to become a DAIRA mentor, set your availability and offer sessions after a review by the DAIRA team.', 'WebPage'),
 '/privacy': ('Privacy at DAIRA: How We Handle Your Information', 'How DAIRA handles personal information: what we collect, who can see it, how minors and financial assistance details are protected, and your choices.', 'WebPage'),
 '/contact': ('Contact DAIRA: Questions, Partnerships and Support', 'Send a message to the DAIRA team: questions for students, mentors, partners and press, technical problems and safeguarding concerns.', 'ContactPage'),
 '/support': ('Support DAIRA: Fund Student Financial Assistance', "Help young people access scholarships, mentors and learning. Donate to DAIRA's financial assistance fund by bank transfer and receive a receipt.", 'WebPage'),
 '/mentors': ('Meet DAIRA Mentors: Reviewed Guidance for Students', 'Meet the mentors who guide DAIRA students on scholarships, university applications, courses and careers. Every mentor is reviewed before they are listed.', 'CollectionPage'),
 '/terms': ('DAIRA Terms of Use: Accounts, Mentoring, Donations', 'The rules for using DAIRA: accounts, memberships, mentoring, financial assistance, donations, conduct and how to contact us.', 'WebPage'),
 '/blog': ('DAIRA Blog: Guidance for Students and Mentors', 'Practical guidance on universities, scholarships, admission tests and applications, written for students and mentors in the DAIRA community.', 'Blog'),
 '/programs': ('University Programs in Pakistan: Plain-Language Guides', 'Plain-language guides to common university programs: what they involve, who they suit, and where to find official admission information.', 'CollectionPage'),
 '/universities': ('Universities in Pakistan: Directory with Admission Links', "Browse universities in Pakistan with official admission, programme and scholarship links, entry tests and deadline status. Confirm details with each university.", 'CollectionPage'),
 '/scholarships': ('University Scholarships in Pakistan: Sources and Status', 'Browse scholarship records from universities in Pakistan, with each source and reported status. Always confirm eligibility and deadlines with the provider.', 'CollectionPage'),
 '/register': ('Create a DAIRA account', 'Create a free DAIRA account to explore opportunities, courses and mentors.', 'WebPage'),
 '/verify-certificate': ('Verify a DAIRA certificate', 'Check that a DAIRA course certificate is genuine by entering the certificate code printed on it.', 'WebPage'),
 '/resources': ('Free Learning Resources for Students: Test Prep, Guides', 'A curated library of admission-test preparation, study materials and career guidance, with each link labelled for cost and when it was last checked.', 'CollectionPage'),
}
titles = [v[0] for v in P.values()]
assert len(set(titles)) == len(titles), 'duplicate titles'
for k, (t, d, _) in P.items():
    assert 20 <= len(t) <= 60, (k, len(t), t)
    assert 70 <= len(d) <= 160, (k, len(d), d)
rows = []
for path, (t, d, typ) in P.items():
    ld = None
    if typ:  # the homepage keeps the richer graph built in code (Organization, WebSite, FAQ): a stored value would replace it
        o = {'@context': 'https://schema.org', '@type': typ, 'name': t, 'description': d, 'inLanguage': 'en', 'isPartOf': {'@type': 'WebSite', 'name': 'DAIRA'}}
        if path == '/for-students': o['audience'] = {'@type': 'Audience', 'audienceType': 'Students'}
        if path == '/for-mentors': o['audience'] = {'@type': 'Audience', 'audienceType': 'Prospective mentors'}
        ld = json.dumps(o, ensure_ascii=False)
    rows.append(f"  ({q(path)}, {q(t)}, {q(d)}, {q(path)}, false, {q(ld) + '::jsonb' if ld else 'null'})")
sql = f"""-- 0029  SEO: fill every blank field in the admin SEO module (Pages tab) and the safe Site-settings fields.
-- Fills BLANKS only: a value an administrator already saved is kept (coalesce). Safe to run again.
-- Titles are 20-60 characters, descriptions 70-160, all titles unique (the admin Health tab checks exactly this).
-- The homepage keeps json_ld empty on purpose: the page builds a richer Organization/WebSite/FAQ graph itself and a stored value would replace it.
-- NOT filled because they need real values only the site owner has: site address, social image, logo, X/Twitter handle, Google/Bing verification codes.
insert into public.seo_pages(path, title, description, canonical_path, noindex, json_ld) values
{chr(10).join(rows[:0])}{(','+chr(10)).join(rows)}
on conflict (path) do update set
  title = coalesce(nullif(btrim(seo_pages.title), ''), excluded.title),
  description = coalesce(nullif(btrim(seo_pages.description), ''), excluded.description),
  canonical_path = coalesce(seo_pages.canonical_path, excluded.canonical_path),
  json_ld = coalesce(seo_pages.json_ld, excluded.json_ld);

update public.seo_settings set
  site_name = coalesce(nullif(btrim(site_name), ''), 'DAIRA'),
  organization_name = coalesce(nullif(btrim(organization_name), ''), 'DAIRA'),
  default_description = coalesce(nullif(btrim(default_description), ''), 'DAIRA connects students to universities, scholarships, mentors, courses and programmes. Connecting Potential. Creating Possibilities.')
where id;

-- Check (read-only): indexable pages with a blank field. Expect 0 rows for title, description and canonical.
select path, (title is null) as no_title, (description is null) as no_description, (canonical_path is null) as no_canonical, (json_ld is null) as no_json_ld from public.seo_pages where not noindex and (title is null or description is null or canonical_path is null) order by path;
"""
open(f'{root}/supabase/migrations/0029_seo_complete.sql', 'w', encoding='utf-8').write(sql)
print(len(P), 'pages')
