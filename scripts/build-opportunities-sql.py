#!/usr/bin/env python3
"""Builds supabase/migrations/0028_opportunities_import.sql (all rows UNPUBLISHED) from:
 - data/content/opportunities/plan_insert.sql  (29 plan rows, copied unchanged)
 - data/content/opportunities/verified_2026-11-13.csv (15 verified rows)
and supabase/content/daira_opportunities_publish.sql (what to publish, run after)."""
import csv, re, sys
root = sys.argv[1] if len(sys.argv) > 1 else '.'
q = lambda s: "'" + s.replace("'", "''") + "'"
plan = open(f'{root}/data/content/opportunities/plan_insert.sql', encoding='utf-8').read()
plan_body = plan[plan.index('insert into public.opportunities'):plan.index('-- Check:')].rstrip()
rows = list(csv.DictReader(open(f'{root}/data/content/opportunities/verified_2026-11-13.csv', encoding='utf-8-sig')))
def clean(v): return '' if v.strip().upper().startswith('NOT STATED') else v.strip()
vals = []; publish = []
for r in rows:
    extra = []
    if r['provider']: extra.append(f"Provider: {r['provider']}.")
    if clean(r['funding_details']): extra.append(f"Funding: {clean(r['funding_details'])}")
    if clean(r['eligibility_summary']): extra.append(f"Eligibility: {clean(r['eligibility_summary'])}")
    if clean(r['how_to_apply']): extra.append(f"How to apply: {clean(r['how_to_apply'])}")
    summary = r['summary'].strip() + ' ' + ' '.join(extra)
    d = r['deadline'].strip()
    dl = f"date '{d}'" if re.match(r'^\d{4}-\d{2}-\d{2}$', d) else 'null::date'
    vals.append(f"  select {q(r['title'])}, {q(r['kind'])}, {q(summary)}, {q(r['url'])}, {dl}")
    if r['confidence'].strip() == 'High': publish.append(r['title'])
head = f"""-- DAIRA opportunities import (29 rows from the LUMS plan + 14 rows verified on 2026-11-13).
-- Every row is inserted UNPUBLISHED. Publishing is a separate step: supabase/content/daira_opportunities_publish.sql.
-- Re-running is safe: a row is skipped when an opportunity with the same title exists.
-- Verified-CSV rows: the table has no provider/eligibility columns, so those details are written into the summary text.
-- 'Rolling' deadlines are stored as NULL. Fields the source marks NOT STATED are left out, not guessed.

{plan_body}

insert into public.opportunities (title, kind, summary, url, deadline, is_published)
select v.title, v.kind, v.summary, v.url, v.deadline, false
from (
"""
parts = [('  ' + v.strip()) if i == 0 else ('  union all ' + v.strip()) for i, v in enumerate(vals)]
sql = head + '\n'.join(parts) + '\n) as v(title, kind, summary, url, deadline)\nwhere not exists (select 1 from public.opportunities o where o.title = v.title);\n'
open(f'{root}/supabase/migrations/0028_opportunities_import.sql', 'w', encoding='utf-8').write(sql)
plan_pub = open(f'{root}/data/content/opportunities/plan_publish_open_now.sql', encoding='utf-8').read()
titles = re.findall(r"^  '((?:[^']|'')*)',?$", plan_pub, re.M)
titles = [t.replace("''", "'") for t in titles] + publish
pub = """-- Publishes the opportunities that are open on 13 Nov 2026. Run AFTER migration 0028_opportunities_import.sql.
--  * 18 from the plan: 3 upcoming Pak Wattan / Mock Trial events + 15 free courses (closed competitions stay unpublished).
--    Check the registration cut-off with the organiser before publishing the upcoming events.
--  * High-confidence rows from the 2026-11-13 verified list. Medium-confidence rows stay unpublished until checked.
update public.opportunities set is_published = true
where title in (
""" + ',\n'.join('  ' + q(t) for t in titles) + "\n);\n\nselect kind, count(*) as total, count(*) filter (where is_published) as published from public.opportunities group by kind order by kind;\n"
open(f'{root}/supabase/content/daira_opportunities_publish.sql', 'w', encoding='utf-8').write(pub)
print(len(rows), 'csv rows;', len(titles), 'titles to publish')
