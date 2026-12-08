#!/usr/bin/env python3
"""Merge the supplied DAIRA university research packages into one normalised dataset.

Inputs : data/universities/sources/<package>/*.csv|json   (copied verbatim from the research packages)
Outputs: data/universities/universities.json              (normalised, reviewable)
         supabase/seed/universities_seed.sql               (idempotent upserts; NOT a migration)

Rules: nothing is invented. Missing values stay null. Every record carries a source type
(official / secondary / unknown). All institutions are 'partially_verified' at best.
Institutions are merged by website domain; a re-run yields identical ids (uuid5).
"""
import csv, json, os, re, sys, uuid, collections
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data/universities/sources')
NS = uuid.UUID('6f1d1b8e-3b0a-4c55-9a52-0d41a1a7d4a1')
AS_OF = '2026-11-05'

def rd(pkg, name):
    f = os.path.join(SRC, pkg, name + '.csv')
    if not os.path.exists(f): return []
    return [{k: (v or '').strip() for k, v in r.items() if k} for r in csv.DictReader(open(f, encoding='utf-8-sig'))]

def js(pkg, name): return json.load(open(os.path.join(SRC, pkg, name + '.json'), encoding='utf-8'))

def dom(u):
    try:
        h = urlparse(u if '//' in u else '//' + u).netloc.lower()
        return re.sub(r'^www\.', '', h)
    except Exception:
        return ''

def first_url(s):
    m = re.search(r'https?://[^\s;,)]+', s or '')
    return m.group(0).rstrip('.') if m else None

def nn(s):
    s = (s or '').strip()
    return s or None

def stype(s):
    s = (s or '').lower()
    if not s or s == 'n/a': return 'unknown'
    if s.startswith('official') or 'official' in s and 'secondary' not in s and 'aggregator' not in s and 'ad' not in s.split(): return 'official'
    if 'secondary' in s or 'aggregator' in s or 'news' in s or 'ad' in s: return 'secondary'
    return 'unknown'

def uid(*p): return str(uuid.uuid5(NS, '|'.join(p)))
def norm(s): return re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()

def province(p):
    p = (p or '').strip()
    if p.lower().startswith('islamabad'): return 'Islamabad Capital Territory'
    return p or None

def sector(*vals):
    t = ' '.join(vals).upper()
    if 'PRIVATE' in t: return 'private'
    if 'PUBLIC' in t: return 'public'
    return 'unknown'

def year(s):
    m = re.search(r'\b(1[89]\d\d|20[0-2]\d)\b', s or '')
    return int(m.group(1)) if m else None

def slugify(n): return re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')[:70]

U = {}          # key(domain or name) -> record
BYID = {}       # any source institution id -> record key

def add_uni(srcid, name, urls, **kw):
    doms = [d for d in (dom(u) for u in urls if u) if d]
    key = next((d for d in doms if d in U), None) or (doms[0] if doms else 'name:' + norm(name))
    rec = U.get(key)
    if not rec:
        rec = U[key] = dict(id=None, name=name, doms=set(), srcids=set(), contact=[], campuses=[], sources=[], notes=[], packages=[])
    rec['doms'].update(doms)
    rec['srcids'].add(srcid)
    BYID[srcid] = key
    for k, v in kw.items():
        if k in ('contact', 'campuses', 'sources', 'notes', 'packages'):
            rec[k].extend(v)
        elif v not in (None, '', 'unknown') and (not rec.get(k) or rec.get(k) == 'unknown'):
            rec[k] = v
    return rec

# ---------- batch packages (canonical ids = their own institution_id UUIDs) ----------
for pkg in ['batch01', 'batch02', 'batch03', 'entries31_70']:
    for r in rd(pkg, 'initial_university_inventory'):
        urls = [r.get('verified_website_url'), r.get('observed_canonical_url'), r.get('supplied_website_url'), r.get('supplied_url')]
        site = next((u for u in urls if u), None)
        rec = add_uni(r['institution_id'], r['institution_name'], urls,
                      city=nn(r.get('main_campus') or r.get('city')),
                      province=province(r.get('province') or r.get('province_or_territory')),
                      sector=sector(r.get('public_private_status', ''), r.get('institution_category', '')),
                      established_year=year(r.get('establishment_year')),
                      website=site, notes=[r['research_notes']] if r.get('research_notes') else [],
                      packages=[pkg])
        if not rec.get('canon'): rec['canon'] = r['institution_id']
        elif rec['canon'] != r['institution_id']: pass

# ---------- priority set ----------
P = 'priority42'
profiles = {u['university_id']: u for u in js(P, 'daira_university_profiles')['universities']}
master = {r['university_id']: r for r in rd(P, 'daira_master_list')}
for pid, u in profiles.items():
    m = master.get(pid, {})
    urls = [u.get('official_website')]
    contact = []
    c = u.get('contact') or {}
    if isinstance(c, dict) and any(c.get(k) for k in ('email', 'phone', 'address')):
        contact.append({'purpose': 'admissions / general', 'email': nn(c.get('email')), 'phone': nn(c.get('phone')), 'address': nn(c.get('address')), 'source': nn(c.get('source'))})
    hec = 'seen_in_search_snippet' if (u.get('hec_recognition_status') or '').lower().startswith('appears') else 'not_confirmed'
    rec = add_uni(pid, u['name'], urls, city=nn(u.get('city_or_campus_base')), province=province(u.get('province_or_region')),
                  sector=sector(u.get('ownership_client_provided', '')), category=u.get('category_primary'),
                  website=u.get('official_website'), admissions_url=first_url(u.get('admissions_url')), programs_url=first_url(u.get('programs_url')),
                  fees_url=first_url(u.get('fee_url')), scholarships_url=first_url(u.get('scholarships_url')),
                  entry_test=nn(u.get('entry_test')), hec_status=hec, contact=contact,
                  notes=[x for x in [u.get('notes'), m.get('programs_note'), m.get('fee_note'), m.get('scholarships_note')] if x], packages=[P])
    hc = u.get('hec_recognised_campuses')
    if isinstance(hc, list): hc = '; '.join(str(x) for x in hc)
    if hc and 'Not listed' not in hc:
        rec['notes'].append('HEC campuses note: ' + hc)
    for s in (u.get('official_pages_seen') or []):
        rec['sources'].append({'url': s, 'type': 'official'})
    lc = u.get('latest_cycle_unverified')
    if isinstance(lc, dict) and lc.get('source'):
        for s in re.findall(r'https?://[^\s;]+', lc['source']):
            rec['sources'].append({'url': s, 'type': 'secondary'})

# deterministic ids: prefer a batch UUID if the institution exists in a batch package
def finalize_ids():
    used = set()
    for key, rec in U.items():
        batch_ids = [i for i in rec['srcids'] if not i.startswith('daira_uni_')]
        rec['id'] = sorted(batch_ids)[0] if batch_ids else uid('uni', sorted(rec['srcids'])[0])
        base = slugify(rec['name']); s = base; n = 2
        while s in used: s = f'{base}-{n}'; n += 1
        used.add(s); rec['slug'] = s
finalize_ids()

def uni_id(srcid):
    k = BYID.get(srcid)
    return U[k]['id'] if k else None

# batch campuses, contacts, sources
for pkg in ['batch01', 'batch02', 'batch03', 'entries31_70']:
    for r in rd(pkg, 'university_campuses'):
        k = BYID.get(r['institution_id']);
        if not k: continue
        nm = nn(r.get('campus_name')); city = nn(r.get('city_or_locality') or r.get('city_or_area'))
        typ = (r.get('campus_type') or r.get('record_type') or '').lower()
        if nm and not any(x['name'] == nm for x in U[k]['campuses']):
            U[k]['campuses'].append({'name': nm, 'city': city, 'kind': typ or None, 'provisional': True})
    for r in rd(pkg, 'university_contacts'):
        k = BYID.get(r['institution_id'])
        if not k: continue
        e = {'purpose': nn(r.get('contact_purpose') or r.get('office')), 'email': nn(r.get('email')), 'phone': nn(r.get('phone')), 'source': nn(r.get('source_url'))}
        if (e['email'] or e['phone']) and e not in U[k]['contact']: U[k]['contact'].append(e)
    for r in rd(pkg, 'institutional_sources'):
        k = BYID.get(r['institution_id'])
        if k and r.get('source_url'):
            t = (r.get('source_type') or '').lower()
            U[k]['sources'].append({'url': r['source_url'], 'type': 'official' if ('official' in t or 'homepage' in t or 'institution' in t) else 'unknown'})

# ---------- programmes ----------
PR = {}
def add_prog(u, name, degree, level, duration, campus, elig, status, url, st):
    if not u or not name: return
    key = (u, norm(name))
    if key in PR: return
    PR[key] = dict(id=uid('prog', u, norm(name)), university_id=u, name=name, degree=nn(degree), level=level, duration=nn(duration), campus=nn(campus),
                   eligibility_note=nn(elig), listing_status=nn(status), source_url=nn(url), source_type=st)

def lvl(s):
    s = (s or '').lower()
    if not s: return None
    if s in ('ug',) or 'undergrad' in s: return 'undergraduate'
    if s in ('pg', 'ms', 'phd') or 'postgrad' in s or 'graduate' in s or 'master' in s: return 'postgraduate'
    return 'other'

for p in js(P, 'daira_programs')['programs']:
    add_prog(uni_id(p['university_id']), p['name'], p.get('degree'), lvl(p.get('level')),
             (str(p['duration_years']) + ' years') if p.get('duration_years') else None, p.get('campus'), p.get('eligibility_note'), p.get('status'), p.get('source_url'), stype(p.get('source_type')))
for pkg in ['batch01', 'batch02', 'batch03', 'entries31_70']:
    for r in rd(pkg, 'university_programs'):
        s = (r.get('source_status') or r.get('evidence_note') or '').lower()
        st = 'official' if 'official' in s else 'unknown'
        add_prog(uni_id(r['institution_id']), r.get('program_name'), None, lvl(r.get('study_level') or r.get('degree_level')),
                 r.get('duration_as_published') or r.get('duration'), None, r.get('eligibility'), r.get('source_status') or r.get('verification_status'), None, st)

# ---------- fees (only rows with a stated numeric amount) ----------
FE = {}
def amt(s):
    s = (s or '').replace(',', '')
    m = re.fullmatch(r'\d+(\.\d+)?', s)
    return float(s) if m else None
for pkg in ['batch01', 'batch02', 'batch03', 'entries31_70']:
    for r in rd(pkg, 'university_fees'):
        a = amt(r.get('fee_amount') or r.get('published_total') or r.get('published_amount'))
        u = uni_id(r['institution_id'])
        if a is None or not u: continue
        cat = r.get('programme_or_category') or r.get('fee_source_title')
        FE[r.get('fee_id') or r.get('fee_record_id')] = dict(id=uid('fee', r.get('fee_id') or r.get('fee_record_id')), university_id=u, cycle=nn(r.get('fee_cycle')), category=nn(cat),
            amount=a, currency=r.get('currency') or 'PKR', basis=nn(r.get('fee_basis') or r.get('fee_period')), note=nn(r.get('evidence_note') or r.get('research_note')),
            source_url=nn(r.get('source_url')), source_type='official' if 'official' in (r.get('evidence_note', '') + r.get('research_note', '')).lower() else 'unknown')

# ---------- scholarships ----------
SC = {}
def open_status(s):
    s = (s or '').lower()
    if s in ('open', 'open_now'): return 'open'
    if 'not_confirmed' in s or 'not_verified' in s or 'cycle dependent' in s: return 'not_confirmed'
    return 'unknown'
for s in js(P, 'daira_scholarships')['scholarships']:
    u = uni_id(s['university_id'])
    detail = ' '.join(x for x in [s.get('detail'), s.get('application_note')] if x)
    SC[s['scholarship_id']] = dict(id=uid('sch', s['scholarship_id']), university_id=u, name=s['name'], kind=nn(s.get('type')), detail=nn(detail), eligibility=None,
        amount_text=None, deadline_text=None, open_status='unknown', source_url=nn(s.get('source_url')), source_type=stype(s.get('source_type')))
for pkg in ['batch01', 'batch02', 'batch03', 'entries31_70']:
    for r in rd(pkg, 'university_scholarships'):
        u = uni_id(r['institution_id'])
        if not u: continue
        nm = r.get('scheme_name') or r.get('scholarship_name')
        if not nm: continue
        sid = r['scholarship_id']
        SC[sid] = dict(id=uid('sch', sid), university_id=u, name=nm, kind=None, detail=nn(r.get('published_details') or r.get('evidence_note') or r.get('research_note')),
            eligibility=nn(r.get('eligibility')), amount_text=nn(r.get('benefit_amount') or r.get('amount')), deadline_text=nn(r.get('deadline')),
            open_status=open_status(r.get('open_status') or r.get('cycle_status')), source_url=nn(r.get('official_source_url')),
            source_type='official' if r.get('official_source_url') or 'official' in (r.get('evidence_note', '') + r.get('research_note', '')).lower() else 'unknown')

# ---------- deadlines / admission notices ----------
DL = {}
STATUS = {'open_now': 'open_now', 'announced_upcoming': 'announced_upcoming', 'expected_window': 'expected_window', 'not_announced': 'not_announced',
          'applications_closed': 'closed', 'applications_closed_placement_upcoming': 'closed'}
for d in js(P, 'daira_deadlines')['deadlines']:
    u = uni_id(d['university_id'])
    DL[d['university_id']] = dict(id=uid('dl', d['university_id']), university_id=u, status=STATUS.get(d['status_as_of_2026_11_05'], 'not_announced'),
        intake=nn(d.get('next_intake')), key_dates=nn(d.get('key_dates')), source_url=first_url(d.get('source_urls')), source_type=stype(d.get('source_type')), checked_on=AS_OF)
for pkg in ['batch03', 'entries31_70']:
    for r in rd(pkg, 'university_admissions'):
        u = uni_id(r['institution_id'])
        if not u: continue
        txt = r.get('deadline') or r.get('published_details')
        DL[r['admission_id']] = dict(id=uid('dl', r['admission_id']), university_id=u, status='reported', intake=nn(' '.join(x for x in [r.get('admission_title'), r.get('cycle')] if x)),
            key_dates=nn(txt), source_url=None, source_type='official' if 'official' in (r.get('status', '') + r.get('published_details', '')).lower() else 'unknown', checked_on=AS_OF)

# ---------- output ----------
unis = []
for rec in U.values():
    srcs = []; seen = set()
    for s in rec['sources']:
        if s['url'] not in seen: seen.add(s['url']); srcs.append(s)
    unis.append(dict(id=rec['id'], slug=rec['slug'], name=rec['name'], city=nn(rec.get('city')), province=rec.get('province'), sector=rec.get('sector') or 'unknown',
        category=rec.get('category'), established_year=rec.get('established_year'), website=rec.get('website'), admissions_url=rec.get('admissions_url'),
        programs_url=rec.get('programs_url'), fees_url=rec.get('fees_url'), scholarships_url=rec.get('scholarships_url'), entry_test=rec.get('entry_test'),
        contact=rec['contact'], campuses=rec['campuses'], hec_status=rec.get('hec_status') or 'not_confirmed', verification='partially_verified',
        notes=' '.join(dict.fromkeys(rec['notes'])) or None, sources=srcs[:25], data_as_of=AS_OF, packages=sorted(set(rec['packages']))))
unis.sort(key=lambda x: x['name'])
out = dict(as_of=AS_OF, universities=unis, programs=list(PR.values()), fees=list(FE.values()), scholarships=list(SC.values()), deadlines=[d for d in DL.values() if d['university_id']])
os.makedirs(os.path.join(ROOT, 'data/universities'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'data/universities/universities.json'), 'w'), indent=1, ensure_ascii=False)

def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(v)
    if isinstance(v, (dict, list)): return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    return "'" + str(v).replace("'", "''") + "'"

def upsert(table, cols, rows):
    if not rows: return ''
    sets = ', '.join(f'{c} = excluded.{c}' for c in cols if c != 'id')
    vals = ',\n'.join('  (' + ', '.join(q(r[c]) for c in cols) + ')' for r in rows)
    return f"insert into public.{table} ({', '.join(cols)}) values\n{vals}\non conflict (id) do update set {sets};\n\n"

ucols = ['id', 'slug', 'name', 'city', 'province', 'sector', 'category', 'established_year', 'website', 'admissions_url', 'programs_url', 'fees_url', 'scholarships_url', 'entry_test', 'contact', 'campuses', 'hec_status', 'verification', 'notes', 'sources', 'data_as_of']
pcols = ['id', 'university_id', 'name', 'degree', 'level', 'duration', 'campus', 'eligibility_note', 'listing_status', 'source_url', 'source_type']
fcols = ['id', 'university_id', 'cycle', 'category', 'amount', 'currency', 'basis', 'note', 'source_url', 'source_type']
scols = ['id', 'university_id', 'name', 'kind', 'detail', 'eligibility', 'amount_text', 'deadline_text', 'open_status', 'source_url', 'source_type']
dcols = ['id', 'university_id', 'status', 'intake', 'key_dates', 'source_url', 'source_type', 'checked_on']
sql = ['-- GENERATED by scripts/build-university-seed.py from data/universities/sources. Do not edit by hand.\n',
       '-- Run AFTER migration 0016_universities.sql. Idempotent: safe to run again after regenerating.\n',
       '-- Data is PARTIALLY VERIFIED research output as of ' + AS_OF + '. Nothing here is an admission, fee, deadline or recognition guarantee.\n\nbegin;\n\n']
sql.append(upsert('universities', ucols, unis))
for t, c, r in [('university_programs', pcols, out['programs']), ('university_fees', fcols, out['fees']), ('university_scholarships', scols, out['scholarships']), ('university_deadlines', dcols, out['deadlines'])]:
    for i in range(0, len(r), 200): sql.append(upsert(t, c, r[i:i + 200]))
sql.append('commit;\n')
os.makedirs(os.path.join(ROOT, 'supabase/seed'), exist_ok=True)
open(os.path.join(ROOT, 'supabase/seed/universities_seed.sql'), 'w', encoding='utf-8').write(''.join(sql))

C = collections.Counter
print('universities', len(unis), C(u['sector'] for u in unis), C(u['province'] for u in unis).most_common(6))
print('programs', len(PR), 'fees(with amount)', len(FE), 'scholarships', len(SC), 'deadlines', len(out['deadlines']))
print('no-province', sum(1 for u in unis if not u['province']), 'no-website', sum(1 for u in unis if not u['website']), 'unknown-sector', sum(1 for u in unis if u['sector'] == 'unknown'))
print('orphan children', sum(1 for s in SC.values() if not s['university_id']))
