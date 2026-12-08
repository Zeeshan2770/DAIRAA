import { useEffect, useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { Skeleton } from '@/ui/primitives';
import { PublicShell } from './PublicPages';
import { Badge, Crumbs, NotFound } from './Programs';
import { AVAILABILITY_LABEL, breadcrumbLd, graphLd, isHttpUrl, sourceLabel } from '@/lib/catalogue';

const PAGE = 24;
const origin = () => (typeof window === 'undefined' ? '' : window.location.origin);
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const SECTOR_LABEL: Record<string, string> = { public: 'Public sector', private: 'Private sector', unknown: 'Sector not confirmed' };
export const UNI_CATEGORY_LABEL: Record<string, string> = {
  general_business_social: 'General, business and social sciences', medical_health: 'Medical and health', engineering_tech: 'Engineering and technology', agriculture_veterinary_specialised: 'Agriculture, veterinary and specialised',
};
export const DEADLINE_LABEL: Record<string, { text: string; tone: 'ok' | 'warn' | 'muted' }> = {
  open_now: { text: 'Admissions open now', tone: 'ok' }, announced_upcoming: { text: 'Upcoming intake announced', tone: 'ok' }, expected_window: { text: 'Expected window, not announced', tone: 'muted' },
  not_announced: { text: 'No intake announced', tone: 'muted' }, closed: { text: 'Applications closed', tone: 'muted' }, reported: { text: 'Reported by secondary sources', tone: 'warn' },
};
const HEC_LABEL: Record<string, string> = { recognised: 'Recognised by HEC', not_confirmed: 'HEC recognition not confirmed by DAIRA', not_recognised: 'Not recognised by HEC' };
const VERIFY_LABEL: Record<string, string> = { verified: 'Verified', partially_verified: 'Partly verified', seen_in_search_snippet: 'Seen in search results only', unchecked: 'Not yet verified' };
const pretty = (v: string) => v.replace(/_/g, ' ');

type Row = { slug: string; name: string; city: string | null; province: string | null; sector: string | null; category: string | null; website: string | null; verification: string | null; programs_public: number; scholarships: number; deadline_status: string | null };
type Facets = { provinces: Record<string, number>; sectors: Record<string, number>; categories: Record<string, number> };

export function UniversitiesDirectory() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? ''; const province = sp.get('province') ?? ''; const sector = sp.get('sector') ?? ''; const category = sp.get('category') ?? '';
  const [draft, setDraft] = useState(q); const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [q, province, sector, category]);
  useSeo({ path: '/universities', title: 'Universities in Pakistan: directory with admission links — DAIRA', description: 'Browse universities in Pakistan with official admission, programme and scholarship links, entry tests and deadline status. Confirm details on each university\'s own site.' });
  const facets = useAsync(() => rpc<Facets>('public_university_facets', {}), []);
  const d = useAsync(() => rpc<{ total: number; items: Row[] }>('public_universities', { p_q: q || null, p_province: province || null, p_sector: sector || null, p_category: category || null, p_limit: PAGE, p_offset: offset }), [q, province, sector, category, offset]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const f = facets.data; const total = d.data?.total ?? 0;
  return (
    <PublicShell path="/universities" wide>
      <Crumbs items={[['Home', '/'], ['Universities', null]]} />
      <h1 className="mt-3 t-page">Universities in Pakistan</h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">Official admission links, programmes, scholarships and deadline status for each university. These details change every intake and DAIRA does not guarantee them: confirm on the university's own site.</p>
      <form role="search" className="mt-6 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); set('q', draft.trim()); }}>
        <label className="sr-only" htmlFor="uq">Search universities</label>
        <input id="uq" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={80} placeholder="Search by university or city" className="field min-w-0 flex-1" />
        <label className="sr-only" htmlFor="up">Province</label>
        <select id="up" value={province} onChange={(e) => set('province', e.target.value)} className="field"><option value="">All provinces</option>{Object.entries(f?.provinces ?? {}).sort().map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}</select>
        <label className="sr-only" htmlFor="us">Sector</label>
        <select id="us" value={sector} onChange={(e) => set('sector', e.target.value)} className="field"><option value="">Public and private</option>{Object.entries(f?.sectors ?? {}).map(([k, n]) => <option key={k} value={k}>{SECTOR_LABEL[k] ?? pretty(k)} ({n})</option>)}</select>
        <label className="sr-only" htmlFor="uc">Type</label>
        <select id="uc" value={category} onChange={(e) => set('category', e.target.value)} className="field"><option value="">All types</option>{Object.entries(f?.categories ?? {}).map(([k, n]) => <option key={k} value={k}>{UNI_CATEGORY_LABEL[k] ?? pretty(k)} ({n})</option>)}</select>
        <button className="btn-primary">Search</button>
      </form>
      {d.loading && !d.data ? <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-36" />)}</div>
        : d.error ? <p role="alert" className="mt-8">We could not load the universities. Please try again in a moment.</p>
        : (d.data?.items.length ?? 0) === 0 ? <p className="mt-8 text-[var(--muted)]">No universities match. Try a shorter word or clear the filters. <button className="underline" onClick={() => { setDraft(''); setSp({}); }}>Clear filters</button></p>
        : <>
          <p className="mt-6 text-sm text-[var(--muted)]" aria-live="polite">{total} universit{total === 1 ? 'y' : 'ies'}</p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{d.data!.items.map((u) => {
            const dl = u.deadline_status ? DEADLINE_LABEL[u.deadline_status] : null;
            return (
              <li key={u.slug}><Link to={`/universities/${u.slug}`} className="glass block h-full rounded-glass p-5 hover:border-gold">
                <h2 className="t-card">{u.name}</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{[u.city, u.province].filter(Boolean).join(', ') || 'Location not listed'}</p>
                <p className="mt-3 flex flex-wrap gap-1.5">
                  {u.sector && u.sector !== 'unknown' && <Badge>{u.sector === 'public' ? 'Public' : 'Private'}</Badge>}
                  {dl && <Badge tone={dl.tone}>{dl.text}</Badge>}
                  {u.scholarships > 0 && <Badge>{u.scholarships} scholarship{u.scholarships === 1 ? '' : 's'}</Badge>}
                </p>
                <p className="mt-3 text-xs text-[var(--muted)]">{u.programs_public > 0 ? `${u.programs_public} programme${u.programs_public === 1 ? '' : 's'} with an official source` : 'Programmes not yet reviewed'}</p>
              </Link></li>);
          })}</ul>
          {total > PAGE && <nav aria-label="Pagination" className="mt-8 flex items-center justify-between gap-3 text-sm">
            <button className="btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
            <span>{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
            <button className="btn-ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button></nav>}</>}
    </PublicShell>
  );
}

type Prog = { name: string; degree: string | null; level: string | null; duration: string | null; campus: string | null; availability: string; source_url: string | null; source_type: string | null; last_verified_on: string | null; family_slug: string | null; family_name: string | null };
type Contact = { purpose?: string | null; email?: string | null; phone?: string | null; address?: string | null; source?: string | null };
type Uni = {
  slug: string; name: string; city: string | null; province: string | null; sector: string | null; category: string | null; established_year: number | null; website: string | null; admissions_url: string | null; programs_url: string | null; fees_url: string | null; scholarships_url: string | null;
  entry_test: string | null; hec_status: string | null; verification: string | null; data_as_of: string | null; updated_at: string; contact: Contact[] | null; campuses: unknown; programs_total: number; programs: Prog[];
  deadlines: Array<{ status: string; intake: string | null; key_dates: string | null; source_url: string | null; source_type: string | null; checked_on: string | null }>;
  scholarships: Array<{ name: string; kind: string | null; detail: string | null; eligibility: string | null; amount_text: string | null; deadline_text: string | null; open_status: string | null; source_url: string | null; source_type: string | null }>;
  fees: Array<{ cycle: string | null; category: string | null; amount: number | null; currency: string | null; basis: string | null; note: string | null; source_url: string | null; source_type: string | null }>;
};
const Src = ({ url, type }: { url: string | null; type?: string | null }) => (<>{type && <Badge tone={type === 'official' ? 'ok' : 'warn'}>{sourceLabel(type)}</Badge>}{isHttpUrl(url) && <a href={url} target="_blank" rel="noopener noreferrer" className="ml-2 text-sm underline">Source<span className="sr-only"> (opens another site)</span></a>}</>);

export function UniversityProfile() {
  const { slug } = useParams();
  const d = useAsync(() => rpc<Uni | null>('public_university', { p_slug: slug }), [slug]);
  const u = d.data; const b = origin();
  const [q, setQ] = useState('');
  const place = u ? [u.city, u.province].filter(Boolean).join(', ') : '';
  useSeo({ path: `/universities/${slug}`, title: u ? `${u.name}: admissions, programmes and scholarships — DAIRA` : 'University — DAIRA',
    description: u ? `${u.name}${u.city ? ' in ' + u.city : ''}: official admission links${u.entry_test ? ', entry test' : ''}${u.scholarships.length ? ', scholarships' : ''} and deadline status. Always confirm on the university's own site.`.slice(0, 300) : '',
    noindex: !u && !d.loading && !d.error, // a missing record must never be indexed as a page (Programs, Resources, Blog and Events already do this)
    jsonLd: u ? graphLd(breadcrumbLd(b, [['Home', '/'], ['Universities', '/universities'], [u.name, `/universities/${u.slug}`]]), { '@type': 'CollegeOrUniversity', name: u.name, url: isHttpUrl(u.website) ? u.website : undefined, address: { '@type': 'PostalAddress', addressLocality: u.city ?? undefined, addressRegion: u.province ?? undefined, addressCountry: 'PK' } }) : null });
  const shown = (u?.programs ?? []).filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const links = u ? ([['Official website', u.website], ['Admissions', u.admissions_url], ['Programmes', u.programs_url], ['Fees', u.fees_url], ['Scholarships', u.scholarships_url]] as Array<[string, string | null]>).filter(([, h]) => isHttpUrl(h)) : [];
  const contacts = (u?.contact ?? []).filter((c) => c.email || c.phone || c.address);
  const campuses = Array.isArray(u?.campuses) ? (u!.campuses as unknown[]).map((c) => (typeof c === 'string' ? c : (c as { name?: string })?.name ?? '')).filter(Boolean) : [];
  return (
    <PublicShell path="/universities" wide>
      {d.loading && !u ? <Skeleton className="h-60" /> : d.error ? <p role="alert" className="mt-8">We could not load this university. Please try again in a moment.</p> : !u ? <NotFound what="university" back="Browse universities" to="/universities" /> : (
        <article>
          <Crumbs items={[['Home', '/'], ['Universities', '/universities'], [u.name, null]]} />
          <h1 className="mt-3 t-page">{u.name}</h1>
          <p className="mt-2 text-[var(--muted)]">{[place, u.sector && u.sector !== 'unknown' ? SECTOR_LABEL[u.sector] : null, u.category ? UNI_CATEGORY_LABEL[u.category] : null, u.established_year ? `Est. ${u.established_year}` : null].filter(Boolean).join(' · ')}</p>
          <p className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone={u.hec_status === 'recognised' ? 'ok' : 'muted'}>{HEC_LABEL[u.hec_status ?? ''] ?? 'HEC recognition not confirmed by DAIRA'}</Badge>
            <Badge tone={u.verification === 'verified' ? 'ok' : 'warn'}>{VERIFY_LABEL[u.verification ?? ''] ?? 'Not yet verified'}</Badge>
            {u.data_as_of && <Badge>Checked {u.data_as_of}</Badge>}
          </p>
          {links.length > 0 && <>
            <h2 className="mt-8 t-card">Official links</h2>
            <ul className="mt-2 flex flex-wrap gap-3 text-sm">{links.map(([l, h]) => <li key={l}><a href={h!} target="_blank" rel="noopener noreferrer" className="btn-ghost">{l}<span className="sr-only"> (opens another site)</span></a></li>)}</ul></>}
          <p className="mt-4 max-w-3xl text-sm text-[var(--muted)]">DAIRA collects this information from the sources shown on this page. It is not an official record and does not guarantee current admission: fees, seats, deadlines and requirements are set by the university.</p>

          {u.entry_test && <section className="mt-8"><h2 className="t-card">Entry test</h2><Rich text={u.entry_test} className="mt-2 max-w-3xl" compact={false} /></section>}

          <section className="mt-8" aria-labelledby="dl"><h2 id="dl" className="t-card">Admission deadlines</h2>
            {u.deadlines.length === 0 ? <p className="mt-2 text-[var(--muted)]">No intake information has been recorded yet. Check the admissions page above.</p> : (
              <ul className="mt-2 grid gap-3 sm:grid-cols-2">{u.deadlines.map((x, i) => { const l = DEADLINE_LABEL[x.status]; return (
                <li key={i} className="glass rounded-glass p-4">
                  <Badge tone={l?.tone ?? 'muted'}>{l?.text ?? pretty(x.status)}</Badge>
                  {x.intake && <p className="mt-2 font-medium">{x.intake}</p>}
                  {x.key_dates && <p className="mt-1 text-sm">{x.key_dates}</p>}
                  <p className="mt-2 text-xs text-[var(--muted)]">{x.checked_on ? `Checked ${x.checked_on}. ` : ''}Dates change: confirm on the official page.</p>
                  <p className="mt-1"><Src url={x.source_url} type={x.source_type} /></p>
                </li>); })}</ul>)}
          </section>

          <section className="mt-8" aria-labelledby="pg"><h2 id="pg" className="t-card">Programmes{u.programs.length > 0 ? ` (${u.programs.length})` : ''}</h2>
            {u.programs.length > 0 && <><label className="sr-only" htmlFor="pq">Filter programmes</label><input id="pq" className="field mt-3 w-full max-w-md" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" maxLength={80} /></>}
            {u.programs.length === 0 ? <p className="mt-2 max-w-3xl text-[var(--muted)]">No programmes with an official source are listed for this university yet. See its programmes page above for the current list.</p>
              : shown.length === 0 ? <p className="mt-4 text-[var(--muted)]">No programmes match that filter.</p> : (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">{shown.map((p, i) => (
                  <li key={p.name + (p.campus ?? '') + i} className="glass rounded-glass p-4">
                    <h3 className="t-card">{p.family_slug ? <Link to={`/universities/${u.slug}/programs/${p.family_slug}`} className="underline">{p.name}</Link> : p.name}</h3>
                    <p className="text-sm text-[var(--muted)]">{[p.degree, p.campus, p.duration].filter(Boolean).join(' · ')}</p>
                    <p className="mt-2 flex flex-wrap gap-1.5"><Badge tone={p.source_type === 'official' ? 'ok' : 'warn'}>{sourceLabel(p.source_type)}</Badge><Badge>{p.last_verified_on ? `Verified ${p.last_verified_on}` : 'Not yet verified'}</Badge><Badge>{AVAILABILITY_LABEL[p.availability] ?? p.availability}</Badge></p>
                    {isHttpUrl(p.source_url) && <p className="mt-2 text-sm"><a href={p.source_url} target="_blank" rel="noopener noreferrer" className="underline">Source<span className="sr-only"> (opens another site)</span></a></p>}
                  </li>))}</ul>)}
            {u.programs_total > u.programs.length && <p className="mt-3 text-sm text-[var(--muted)]">{u.programs_total - u.programs.length} more programme{u.programs_total - u.programs.length === 1 ? ' is' : 's are'} recorded but not shown because no official source has been confirmed yet.</p>}
          </section>

          {u.scholarships.length > 0 && <section className="mt-8" aria-labelledby="sc"><h2 id="sc" className="t-card">Scholarships and financial aid ({u.scholarships.length})</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">{u.scholarships.map((s) => (
              <li key={s.name} className="glass rounded-glass p-4">
                <h3 className="t-card">{s.name}</h3>
                {s.kind && <p className="text-sm text-[var(--muted)]">{pretty(s.kind)}</p>}
                {s.detail && <p className="mt-2 text-sm">{s.detail}</p>}
                {s.eligibility && <p className="mt-2 text-sm"><span className="font-medium">Eligibility:</span> {s.eligibility}</p>}
                {(s.amount_text || s.deadline_text) && <p className="mt-2 text-sm">{[s.amount_text, s.deadline_text].filter(Boolean).join(' · ')}</p>}
                <p className="mt-2"><Src url={s.source_url} type={s.source_type} /></p>
              </li>))}</ul></section>}

          {u.fees.length > 0 && <section className="mt-8" aria-labelledby="fe"><h2 id="fe" className="t-card">Published fees</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Amounts exactly as published at the source and for the cycle shown. Fees change: confirm before you plan.</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">{u.fees.map((f, i) => (
              <li key={i} className="glass rounded-glass p-4"><p className="font-medium">{[f.category, f.cycle].filter(Boolean).join(' · ') || 'Fee'}</p>
                <p className="mt-1 text-lg">{f.amount != null ? `${f.currency ?? 'PKR'} ${Number(f.amount).toLocaleString('en-PK')}` : 'Amount not listed'}{f.basis ? <span className="text-sm text-[var(--muted)]"> · {pretty(f.basis)}</span> : null}</p>
                {f.note && <p className="mt-1 text-sm">{f.note}</p>}<p className="mt-2"><Src url={f.source_url} type={f.source_type} /></p></li>))}</ul></section>}

          {(contacts.length > 0 || campuses.length > 0) && <section className="mt-8" aria-labelledby="ct"><h2 id="ct" className="t-card">Contact and campuses</h2>
            {contacts.length > 0 && <ul className="mt-3 grid gap-3 sm:grid-cols-2">{contacts.map((c, i) => (
              <li key={i} className="glass rounded-glass p-4 text-sm">
                {c.purpose && <p className="font-medium">{c.purpose}</p>}
                {c.email && <p className="mt-1"><a className="underline" href={`mailto:${c.email}`}>{c.email}</a></p>}
                {c.phone && <p className="mt-1">{c.phone}</p>}
                {c.address && <p className="mt-1">{c.address}</p>}
                {isHttpUrl(c.source ?? null) && <p className="mt-2"><a className="underline" href={c.source!} target="_blank" rel="noopener noreferrer">Where this came from<span className="sr-only"> (opens another site)</span></a></p>}
              </li>))}</ul>}
            {campuses.length > 0 && <p className="mt-3 text-sm"><span className="font-medium">Campuses:</span> {campuses.join(', ')}</p>}</section>}

          <p className="mt-10 text-sm text-[var(--muted)]">Something wrong or out of date? <Link to="/contact" className="underline">Tell us</Link> and we will check it against the official source.</p>
        </article>)}
    </PublicShell>
  );
}

type Sch = { name: string; kind: string | null; detail: string | null; eligibility: string | null; amount_text: string | null; deadline_text: string | null; open_status: string; source_url: string | null; source_type: string; university_slug: string; university_name: string; university_city: string | null };
const SCH_STATUS: Record<string, { text: string; tone: 'ok' | 'warn' | 'muted' }> = { open: { text: 'Open, per the source', tone: 'ok' }, not_confirmed: { text: 'Status not confirmed', tone: 'warn' }, unknown: { text: 'Status unknown', tone: 'muted' } };

export function ScholarshipsDirectory() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? ''; const status = sp.get('status') ?? '';
  const [draft, setDraft] = useState(q); const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [q, status]);
  useSeo({ path: '/scholarships', title: 'Scholarships at universities in Pakistan — DAIRA', description: 'Browse scholarship records from universities in Pakistan, with the source and the status each one reports. Always confirm eligibility and deadlines with the provider.' });
  const d = useAsync(() => rpc<{ total: number; items: Sch[] }>('public_scholarships', { p_q: q || null, p_status: status || null, p_limit: PAGE, p_offset: offset }), [q, status, offset]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const total = d.data?.total ?? 0;
  return (
    <PublicShell path="/scholarships" wide>
      <Crumbs items={[['Home', '/'], ['Scholarships', null]]} />
      <h1 className="mt-3 t-page">Scholarships</h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">Scholarship records collected from university sources. Each one shows where it came from and what that source says about its status. Eligibility, amounts and deadlines change: confirm with the provider before you apply.</p>
      <form role="search" className="mt-6 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); set('q', draft.trim()); }}>
        <label className="sr-only" htmlFor="sq">Search scholarships</label>
        <input id="sq" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={80} placeholder="Search by scholarship or university" className="field min-w-0 flex-1" />
        <label className="sr-only" htmlFor="ss">Status</label>
        <select id="ss" value={status} onChange={(e) => set('status', e.target.value)} className="field"><option value="">Any status</option><option value="open">Open, per the source</option><option value="not_confirmed">Status not confirmed</option><option value="unknown">Status unknown</option></select>
        <button className="btn-primary">Search</button>
      </form>
      {d.loading && !d.data ? <div className="mt-8 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40" />)}</div>
        : d.error ? <p role="alert" className="mt-8">We could not load the scholarships. Please try again in a moment.</p>
        : (d.data?.items.length ?? 0) === 0 ? <p className="mt-8 text-[var(--muted)]">No scholarships match. <button className="underline" onClick={() => { setDraft(''); setSp({}); }}>Clear filters</button></p>
        : <>
          <p className="mt-6 text-sm text-[var(--muted)]" aria-live="polite">{total} scholarship record{total === 1 ? '' : 's'}</p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">{d.data!.items.map((s, i) => { const st = SCH_STATUS[s.open_status] ?? SCH_STATUS.unknown; return (
            <li key={s.name + s.university_slug + i} className="glass flex flex-col rounded-glass p-5">
              <p className="flex flex-wrap gap-1.5"><Badge tone={st.tone}>{st.text}</Badge><Badge tone={s.source_type === 'official' ? 'ok' : 'warn'}>{sourceLabel(s.source_type)}</Badge></p>
              <h2 className="t-card mt-3">{s.name}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]"><Link to={`/universities/${s.university_slug}`} className="underline">{s.university_name}</Link>{s.university_city ? `, ${s.university_city}` : ''}{s.kind ? ` · ${pretty(s.kind)}` : ''}</p>
              {s.detail && <p className="mt-3 text-sm">{s.detail}</p>}
              {s.eligibility && <p className="mt-2 text-sm"><span className="font-medium">Eligibility:</span> {s.eligibility}</p>}
              {(s.amount_text || s.deadline_text) && <p className="mt-2 text-sm font-medium">{[s.amount_text, s.deadline_text].filter(Boolean).join(' · ')}</p>}
              {isHttpUrl(s.source_url) && <p className="mt-3 text-sm"><a href={s.source_url!} target="_blank" rel="noopener noreferrer" className="underline">Source<span className="sr-only"> (opens another site)</span></a></p>}
            </li>); })}</ul>
          {total > PAGE && <nav aria-label="Pagination" className="mt-8 flex items-center justify-between gap-3 text-sm">
            <button className="btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
            <span>{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
            <button className="btn-ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button></nav>}</>}
    </PublicShell>
  );
}
