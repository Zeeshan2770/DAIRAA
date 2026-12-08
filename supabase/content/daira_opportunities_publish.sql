-- Publishes the opportunities that are open on 13 Nov 2026. Run AFTER migration 0028_opportunities_import.sql.
--  * 18 from the plan: 3 upcoming Pak Wattan / Mock Trial events + 15 free courses (closed competitions stay unpublished).
--    Check the registration cut-off with the organiser before publishing the upcoming events.
--  * High-confidence rows from the 2026-11-13 verified list. Medium-confidence rows stay unpublished until checked.
update public.opportunities set is_published = true
where title in (
  'Pak Wattan Talent Hunt Season 3: Science Model Competition',
  'International Mock Trial: December Tournament',
  'Pak Wattan Talent Hunt Season 3: Young Entrepreneur Pitch',
  'HP LIFE: Starting a Small Business',
  'HP LIFE: Basics of Finance',
  'HP LIFE: Effective Presentations',
  'IBM SkillsBuild: Artificial Intelligence Fundamentals',
  'Amnesty International Human Rights Academy: An Introduction to Human Rights',
  'HP LIFE: Design Thinking',
  'HP LIFE: Social Entrepreneurship',
  'IBM SkillsBuild: Data Fundamentals',
  'Amnesty International Human Rights Academy: Introduction to Human Rights Advocacy',
  'HP LIFE: AI for Business Professionals',
  'HP LIFE: Data Science and Analytics',
  'IBM SkillsBuild: Cybersecurity Fundamentals',
  'Amnesty International Human Rights Academy: Economic, Social and Cultural Rights',
  'HP LIFE: Agile Project Management',
  'HP LIFE: Social Media Marketing',
  'Merit-cum-Inaffordability Scholarship Scheme 2026–27',
  'Isra University MBBS and BDS Scholarships 2026–27',
  'Global Youth Mental Health Research Fellowship 2027',
  'GIHD Internship Programme',
  'LEADx Pakistan Storytelling Internship',
  'HEC Digital Learning & Skills Enrichment Initiative (DLSEI 3.0) – Cohort 4',
  'HP LIFE Free Online Courses and Certificates'
);

select kind, count(*) as total, count(*) filter (where is_published) as published from public.opportunities group by kind order by kind;
