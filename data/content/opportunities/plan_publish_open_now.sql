-- Publish the opportunities that are still open on 13 Nov 2026 (the 3 upcoming Pak Wattan/Mock Trial events and the 15 free courses).
-- Run daira_opportunities_insert.sql first. Closed competitions stay unpublished so students are not shown expired deadlines.
-- Check the registration cut-off with the organiser before publishing the upcoming events.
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
  'HP LIFE: Social Media Marketing'
);
