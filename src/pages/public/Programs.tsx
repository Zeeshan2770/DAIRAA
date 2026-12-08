import { useEffect, useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { Skeleton } from '@/ui/primitives';
import { PublicShell } from './PublicPages';
import { ACCESS_LABEL, AVAILABILITY_LABEL, DISCIPLINES, RESOURCE_TYPES, breadcrumbLd, faqLd, graphLd, isHttpUrl, sourceLabel } from '@/lib/catalogue';

const PAGE = 24;
const origin = () => (typeof window === 'undefined' ? '' : window.location.origin);
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export function Crumbs({ items }: { items: Array<[string, string | null]> }) {
  return <nav aria-label="Breadcrumb" className="text-sm"><ol className="flex flex-wrap gap-1">{items.map(([l, to], i) => <li key={l + i}>{to ? <><Link to={to} className="underline">{l}</Link> /</> : <span aria-current="page">{l}</span>}</li>)}</ol></nav>;
}
export function Badge({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'ok' | 'warn' | 'muted' }) {
  const c = tone === 'ok' ? 'bg-emerald-50 text-emerald-900 border-emerald-300' : tone === 'warn' ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-[var(--bg-2)] text-[var(--heading)] border-[var(--glass-border)]';
  return <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs ${c}`}>{children}</span>;
}
function ErrorBox({ what }: { what: string }) { return <p role="alert" className="mt-8">We could not load {what}. Please try again in a moment.</p>; }
/** A missing page may be an old address: look for a 301 row written when its slug changed and follow it. */
export function NotFound({ what, back, to }: { what: string; back: string; to: string }) {
  const [state, setState] = useState<'looking' | 'none'>('looking');
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { data } = await supabase.from('seo_redirects').select('to_path').eq('from_path', window.location.pathname.toLowerCase()).eq('is_enabled', true).maybeSingle();
        const t = (data as { to_path?: string } | null)?.to_path;
        if (live && t && t.startsWith('/') && !t.startsWith('//')) { window.location.replace(t); return; }
      } catch { /* fall through to the not-found message */ }
      if (live) setState('none');
    })();
    return () => { live = false; };
  }, []);
  if (state === 'looking') return <p aria-live="polite" className="text-[var(--muted)]">One moment…</p>;
  return <div><h1 className="text-3xl">We could not find that {what}</h1><p className="mt-3">It may have been renamed or is not published. <Link to={to} className="underline">{back}</Link></p></div>;
}
function List({ title, items }: { title: string; items?: string[] | null }) {
  if (!items || items.length === 0) return null;
  return <section className="mt-8"><h2 className="text-2xl">{title}</h2><ul className="mt-2 grid list-disc gap-1 pl-5">{items.map((t) => <li key={t}>{t}</li>)}</ul></section>;
}
function Text({ title, text }: { title: string; text?: string | null }) {
  if (!text) return null;
  return <section className="mt-8"><h2 className="text-2xl">{title}</h2><Rich text={text} className="mt-2" compact={false} /></section>;
}
function Pager({ total, offset, setOffset }: { total: number; offset: number; setOffset: (n: number) => void }) {
  if (total <= PAGE) return null;
  return <nav aria-label="Pagination" className="mt-8 flex items-center justify-between gap-3 text-sm">
    <button className="btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
    <span>{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
    <button className="btn-ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button></nav>;
}

type Item = { slug: string; name: string; short_description: string; discipline: string; typical_duration: string | null; degree_titles: string[]; offering_count: number; university_count: number };

export function ProgramsList() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? ''; const disc = sp.get('field') ?? '';
  const [draft, setDraft] = useState(q); const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [q, disc]);
  useSeo({ path: '/programs', title: 'University programs in Pakistan — DAIRA', description: 'Plain-language guides to common university programs: what they involve, who they suit, and where to find official admission information.' });
  const d = useAsync(() => rpc<{ total: number; items: Item[] }>('public_programs', { p_q: q || null, p_discipline: disc || null, p_limit: PAGE, p_offset: offset }), [q, disc, offset]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <PublicShell path="/programs" wide>
      <Crumbs items={[['Home', '/'], ['Programs', null]]} />
      <h1 className="mt-3 t-page">University programs</h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">General guidance on fields of study. These pages describe a field, not any one university: fees, deadlines and requirements differ, so always confirm on the university's own page.</p>
      <form role="search" className="mt-6 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); set('q', draft.trim()); }}>
        <label className="sr-only" htmlFor="pq">Search programs</label>
        <input id="pq" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={80} placeholder="Search by program, subject or career" className="field min-w-0 flex-1" />
        <label className="sr-only" htmlFor="pf">Field</label>
        <select id="pf" value={disc} onChange={(e) => set('field', e.target.value)} className="field"><option value="">All fields</option>{Object.entries(DISCIPLINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="btn-primary">Search</button>
      </form>
      {d.loading && !d.data ? <div className="mt-8 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
        : d.error ? <ErrorBox what="the programs" />
        : (d.data?.items.length ?? 0) === 0 ? <p className="mt-8 text-[var(--muted)]">No programs match. Try a shorter word or clear the field filter. <button className="underline" onClick={() => { setDraft(''); setSp({}); }}>Clear filters</button></p>
        : <>
          <p className="mt-6 text-sm text-[var(--muted)]" aria-live="polite">{d.data!.total} program{d.data!.total === 1 ? '' : 's'}</p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">{d.data!.items.map((p) => (
            <li key={p.slug}><Link to={`/programs/${p.slug}`} className="glass block h-full rounded-glass p-5 hover:border-gold">
              <Badge>{DISCIPLINES[p.discipline] ?? 'Other'}</Badge>
              <h2 className="mt-2 text-xl">{p.name}</h2>
              <p className="mt-1 text-[var(--muted)]">{p.short_description}</p>
              <p className="mt-3 text-xs text-[var(--muted)]">{p.typical_duration ? `${p.typical_duration} · ` : ''}{p.university_count > 0 ? `Listed at ${p.university_count} universit${p.university_count === 1 ? 'y' : 'ies'}` : 'No university listings published yet'}</p>
            </Link></li>))}</ul>
          <Pager total={d.data!.total} offset={offset} setOffset={setOffset} /></>}
    </PublicShell>
  );
}

type Offering = { name: string; campus: string | null; duration: string | null; degree: string | null; availability: string };
type Program = {
  slug: string; name: string; short_description: string; overview: string; discipline: string; degree_titles: string[]; typical_duration: string | null; study_structure: string | null; eligibility_guidance: string | null;
  relevant_subjects: string[]; admission_tests: string[]; skills: string[]; core_subjects: string[]; practical_components: string | null; career_paths: string[]; employment_sectors: string[]; further_study: string[]; certifications: string[];
  faqs: Array<{ q: string; a: string }>; sources: Array<{ title: string; url: string; type?: string }>; verification: string; last_verified_on: string | null; seo_title: string | null; seo_description: string | null; updated_at: string;
  related: Array<{ slug: string; name: string }>;
  universities: Array<{ slug: string; name: string; city: string | null; province: string | null; sector: string | null; offerings: Offering[] }>;
  resources: Array<{ slug: string; title: string; short_description: string; resource_type: string; access_type: string; provider: string | null; is_recommended: boolean }>;
  scholarships: Array<{ name: string; university: string; university_slug: string; source_url: string | null; source_type: string | null }>;
};

export function ProgramPage() {
  const { slug } = useParams();
  const d = useAsync(() => rpc<Program | null>('public_program', { p_slug: slug }), [slug]);
  const p = d.data;
  const b = origin();
  useSeo({
    path: `/programs/${slug}`, title: p ? (p.seo_title || `${p.name} in Pakistan: what it is and where to study — DAIRA`) : 'Program — DAIRA', description: p ? (p.seo_description || p.short_description) : '', noindex: !p && !d.loading,
    jsonLd: p ? graphLd(breadcrumbLd(b, [['Home', '/'], ['Programs', '/programs'], [p.name, `/programs/${p.slug}`]]), { '@type': 'WebPage', name: p.name, description: p.short_description, url: b + `/programs/${p.slug}`, dateModified: p.updated_at }, faqLd(p.faqs ?? [])) : null,
  });
  return (
    <PublicShell path="/programs" wide>
      {d.loading && !p ? <Skeleton className="h-60" /> : d.error ? <ErrorBox what="this program" /> : !p ? <NotFound what="program" back="Browse all programs" to="/programs" /> : (
        <article>
          <Crumbs items={[['Home', '/'], ['Programs', '/programs'], [p.name, null]]} />
          <div className="mt-3 flex flex-wrap items-center gap-2"><Badge>{DISCIPLINES[p.discipline] ?? 'Other'}</Badge>
            {p.verification === 'general_guidance' ? <Badge>General guidance — not a statement about any one university</Badge> : <Badge tone="ok">{p.verification === 'verified' ? 'Verified' : 'Partly verified'}{p.last_verified_on ? ` ${p.last_verified_on}` : ''}</Badge>}</div>
          <h1 className="mt-3 t-page">{p.name}</h1>
          <p className="mt-3 max-w-3xl text-lg text-[var(--muted)]">{p.short_description}</p>
          <dl className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {p.typical_duration && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Typical duration</dt><dd>{p.typical_duration}</dd></div>}
            {p.degree_titles.length > 0 && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Degree titles</dt><dd>{p.degree_titles.join(', ')}</dd></div>}
            {p.admission_tests.length > 0 && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Admission tests commonly mentioned</dt><dd>{p.admission_tests.join(', ')}</dd></div>}
            {p.relevant_subjects.length > 0 && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Helpful school subjects</dt><dd>{p.relevant_subjects.join(', ')}</dd></div>}
          </dl>
          <div className="mt-2 max-w-3xl">
            <Text title="Overview" text={p.overview} />
            <Text title="How the study is usually structured" text={p.study_structure} />
            <Text title="Who can usually apply" text={p.eligibility_guidance} />
            <p className="mt-2 text-sm text-[var(--muted)]">Requirements are set by each university and the relevant regulator, and they change. Treat this as a starting point and confirm on the official page.</p>
            <List title="Skills that help" items={p.skills} /><List title="Typical subjects" items={p.core_subjects} /><Text title="Practical work" text={p.practical_components} />
            <List title="Career paths" items={p.career_paths} /><List title="Where graduates work" items={p.employment_sectors} /><List title="Further study" items={p.further_study} /><List title="Certifications and training" items={p.certifications} />
          </div>

          <section className="mt-10" aria-labelledby="unis"><h2 id="unis" className="text-2xl">Where it is listed</h2>
            {p.universities.length === 0 ? <p className="mt-2 text-[var(--muted)]">We have not published any university listings for this program yet. This does not mean it is not offered: check university websites directly.</p> : <>
              <p className="mt-2 text-sm text-[var(--muted)]">Listings come from the source shown on each university page. Availability can change each intake.</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">{p.universities.map((u) => (
                <li key={u.slug} className="glass rounded-glass p-4"><Link to={`/universities/${u.slug}/programs/${p.slug}`} className="text-lg underline">{u.name}</Link>
                  <p className="text-sm text-[var(--muted)]">{[u.city, u.province, u.sector].filter(Boolean).join(' · ')}</p>
                  <p className="mt-1 text-sm">{(u.offerings ?? []).map((o) => [o.name, o.campus, o.duration].filter(Boolean).join(', ')).join(' | ')}</p></li>))}</ul></>}
          </section>

          {p.resources.length > 0 && <section className="mt-10" aria-labelledby="res"><h2 id="res" className="text-2xl">Resources to prepare</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">{p.resources.map((r) => <li key={r.slug} className="glass rounded-glass p-4"><Link to={`/resources/${r.slug}`} className="underline">{r.title}</Link>{r.is_recommended && <> <Badge tone="ok">Recommended</Badge></>}<p className="mt-1 text-sm text-[var(--muted)]">{RESOURCE_TYPES[r.resource_type] ?? r.resource_type} · {ACCESS_LABEL[r.access_type]}{r.provider ? ` · ${r.provider}` : ''}</p></li>)}</ul></section>}

          {p.scholarships.length > 0 && <section className="mt-10"><h2 className="text-2xl">Scholarships at these universities</h2><ul className="mt-2 grid list-disc gap-1 pl-5">{p.scholarships.map((s) => <li key={s.university_slug + s.name}>{s.name} — <Link to={`/universities/${s.university_slug}`} className="underline">{s.university}</Link>{isHttpUrl(s.source_url) && <> (<a href={s.source_url} target="_blank" rel="noopener noreferrer" className="underline">source<span className="sr-only"> (opens another site)</span></a>)</>}</li>)}</ul></section>}

          {p.faqs.length > 0 && <section className="mt-10 max-w-3xl"><h2 className="text-2xl">Common questions</h2><div className="mt-3 grid gap-2">{p.faqs.map((f) => <details key={f.q} className="glass rounded-glass p-4"><summary className="cursor-pointer font-medium">{f.q}</summary><p className="mt-2">{f.a}</p></details>)}</div></section>}
          {p.related.length > 0 && <section className="mt-10"><h2 className="text-2xl">Related programs</h2><ul className="mt-2 flex flex-wrap gap-2">{p.related.map((r) => <li key={r.slug}><Link to={`/programs/${r.slug}`} className="btn-ghost">{r.name}</Link></li>)}</ul></section>}
          {p.sources.length > 0 && <section className="mt-10 max-w-3xl"><h2 className="text-2xl">Where to check</h2><ul className="mt-2 grid list-disc gap-1 pl-5">{p.sources.filter((s) => isHttpUrl(s.url)).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title}<span className="sr-only"> (opens another site)</span></a></li>)}</ul></section>}
          <p className="mt-10 text-sm text-[var(--muted)]">DAIRA offers general information, not admission or career advice. Need to talk it through? <Link to="/mentors" className="underline">Meet our mentors</Link>.</p>
        </article>)}
    </PublicShell>
  );
}

type Uni = { slug: string; name: string; city: string | null; province: string | null; sector: string | null; established_year: number | null; website: string | null; admissions_url: string | null; programs_url: string | null;
  programs: Array<{ name: string; degree: string | null; level: string | null; duration: string | null; campus: string | null; availability: string; source_url: string | null; source_type: string | null; last_verified_on: string | null; family_slug: string | null; family_name: string | null }> };

type UP = { university: { slug: string; name: string; city: string | null; province: string | null; sector: string | null; website: string | null; admissions_url: string | null; programs_url: string | null }; family: { slug: string; name: string; short_description: string };
  offerings: Array<Record<string, string | string[] | null>>; scholarships: Array<{ name: string; source_url: string | null; source_type: string | null }> };

export function UniversityProgramPage() {
  const { uni, prog } = useParams();
  const d = useAsync(() => rpc<UP | null>('public_university_program', { p_uni: uni, p_prog: prog }), [uni, prog]);
  const x = d.data; const b = origin(); const nav = useNavigate();
  const path = `/universities/${uni}/programs/${prog}`;
  useSeo({ path, title: x ? `${x.family.name} at ${x.university.name} — DAIRA` : 'Program — DAIRA', description: x ? `What is listed for ${x.family.name} at ${x.university.name}, with sources and verification dates. Confirm details on the official page.` : '', noindex: !x && !d.loading,
    jsonLd: x ? graphLd(breadcrumbLd(b, [['Home', '/'], ['Programs', '/programs'], [x.family.name, `/programs/${x.family.slug}`], [x.university.name, path]]), { '@type': 'WebPage', name: `${x.family.name} at ${x.university.name}`, url: b + path }) : null });
  const row = (label: string, v: unknown) => (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) ? null : <div key={label}><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</dt><dd className="whitespace-pre-line">{Array.isArray(v) ? v.join(', ') : String(v)}</dd></div>;
  return (
    <PublicShell path="/programs" wide>
      {d.loading && !x ? <Skeleton className="h-60" /> : d.error ? <ErrorBox what="this page" /> : !x ? <NotFound what="listing" back="Browse programs" to="/programs" /> : (
        <article>
          <Crumbs items={[['Home', '/'], ['Programs', '/programs'], [x.family.name, `/programs/${x.family.slug}`], [x.university.name, `/universities/${x.university.slug}`]]} />
          <h1 className="mt-3 t-page">{x.family.name} at {x.university.name}</h1>
          <p className="mt-2 text-[var(--muted)]">{[x.university.city, x.university.province, x.university.sector].filter(Boolean).join(' · ')}</p>
          <p className="mt-3 max-w-3xl rounded-lg border border-[var(--glass-border)] p-3 text-sm" role="note">Only what the university's own sources state is shown. A blank means we have not confirmed it, not that it is free or open. Fees, seats, deadlines and requirements change each intake: always confirm on the official page.</p>
          {x.offerings.map((o, i) => (
            <section key={i} className="glass mt-6 rounded-glass p-5" aria-label={`${o.name}${o.campus ? `, ${o.campus}` : ''}`}>
              <h2 className="text-2xl">{String(o.official_title || o.name)}{o.campus ? ` — ${o.campus}` : ''}</h2>
              <p className="mt-2 flex flex-wrap gap-1.5"><Badge tone={o.source_type === 'official' ? 'ok' : 'warn'}>{sourceLabel(o.source_type as string)}</Badge><Badge>{o.last_verified_on ? `Verified ${o.last_verified_on}` : 'Not yet verified'}</Badge><Badge>{AVAILABILITY_LABEL[o.availability as string] ?? String(o.availability)}</Badge></p>
              <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {row('Degree', o.degree)}{row('Level', o.level)}{row('Duration', o.duration)}{row('Study mode', o.study_mode)}{row('Admission session', o.admission_session)}
                {row('Eligibility', o.eligibility_note)}{row('Eligibility detail', o.eligibility_detail)}{row('Required subjects', o.required_subjects)}{row('Minimum marks', o.minimum_marks)}{row('Admission test', o.admission_test)}{row('Accepted alternatives', o.accepted_alternatives)}
                {row('Fees (as stated by the university)', o.fee_note)}{row('Financial aid', o.aid_note)}{row('Recognition', o.recognition_note)}
              </dl>
              <p className="mt-4 flex flex-wrap gap-2 text-sm">{[['Apply', o.application_url], ['Program page', o.program_url], ['Admission page', o.admission_url], ['Fee page', o.fee_source_url], ['Source', o.source_url]].filter(([, h]) => isHttpUrl(h as string)).map(([l, h]) => <a key={l as string} href={h as string} target="_blank" rel="noopener noreferrer" className="btn-ghost">{l as string}<span className="sr-only"> (opens the university's site)</span></a>)}</p>
            </section>))}
          {x.scholarships.length > 0 && <section className="mt-8"><h2 className="text-2xl">Scholarships at {x.university.name}</h2><ul className="mt-2 grid list-disc gap-1 pl-5">{x.scholarships.map((s) => <li key={s.name}>{isHttpUrl(s.source_url) ? <a href={s.source_url} target="_blank" rel="noopener noreferrer" className="underline">{s.name}<span className="sr-only"> (opens another site)</span></a> : s.name}</li>)}</ul></section>}
          <p className="mt-8 flex flex-wrap gap-3 text-sm"><Link to={`/programs/${x.family.slug}`} className="underline">About {x.family.name} in general</Link><Link to={`/universities/${x.university.slug}`} className="underline">All programs at {x.university.name}</Link><button className="underline" onClick={() => nav(-1)}>Go back</button></p>
        </article>)}
    </PublicShell>
  );
}
