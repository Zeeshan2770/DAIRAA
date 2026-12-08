import { useEffect, useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { Skeleton } from '@/ui/primitives';
import { PublicShell } from './PublicPages';
import { Badge, Crumbs, NotFound } from './Programs';
import { ACCESS_LABEL, RESOURCE_CATEGORIES, RESOURCE_TYPES, breadcrumbLd, graphLd, isHttpUrl, libraryFileUrl, linkStatus } from '@/lib/catalogue';

const PAGE = 24;
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> { const { data, error } = await supabase.rpc(fn, args); if (error) throw error; return data as T; }

type Card = { slug: string; title: string; short_description: string; category: string; resource_type: string; subject: string | null; provider: string | null; access_type: string; admission_test: string | null; is_download: boolean; verification: string; last_checked_on: string | null; is_featured: boolean };
type Facets = { categories: Record<string, number>; types: Record<string, number>; subjects: string[]; tests: string[] };
type Coll = Array<{ slug: string; title: string; description: string | null; items: Array<{ slug: string; title: string; resource_type: string }> }>;

export function ResourcesList() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? ''; const cat = sp.get('category') ?? ''; const typ = sp.get('type') ?? ''; const subj = sp.get('subject') ?? ''; const test = sp.get('test') ?? ''; const free = sp.get('free') === '1';
  const [draft, setDraft] = useState(q); const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [q, cat, typ, subj, test, free]);
  useSeo({ path: '/resources', title: 'Free learning resources for students — DAIRA', description: 'A curated library of admission-test preparation, study materials and career guidance, with each link labelled for cost and when it was last checked.' });
  const facets = useAsync(() => rpc<Facets>('public_resource_facets'), []);
  const colls = useAsync(() => rpc<Coll>('public_collections'), []);
  const d = useAsync(() => rpc<{ total: number; items: Card[] }>('public_resources', { p_q: q || null, p_category: cat || null, p_type: typ || null, p_subject: subj || null, p_test: test || null, p_free: free ? true : null, p_limit: PAGE, p_offset: offset }), [q, cat, typ, subj, test, free, offset]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const filtered = !!(q || cat || typ || subj || test || free);
  return (
    <PublicShell path="/resources" wide>
      <Crumbs items={[['Home', '/'], ['Resources', null]]} />
      <h1 className="mt-3 t-page">Learning resources</h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">Links and files that may help you prepare. Most are made by other organisations. We label whether each link has been checked, and we do not promise that a resource is still available or free: confirm on the provider's site.</p>
      <form role="search" className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); set('q', draft.trim()); }}>
        <div className="sm:col-span-2 lg:col-span-4 flex gap-2"><label className="sr-only" htmlFor="rq">Search resources</label><input id="rq" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={80} placeholder="Search by title, subject, test or provider" className="field min-w-0 flex-1" /><button className="btn-primary">Search</button></div>
        <div><label className="sr-only" htmlFor="rc">Category</label><select id="rc" className="field w-full" value={cat} onChange={(e) => set('category', e.target.value)}><option value="">All categories</option>{Object.entries(RESOURCE_CATEGORIES).filter(([k]) => !facets.data || facets.data.categories[k]).map(([k, v]) => <option key={k} value={k}>{v}{facets.data?.categories[k] ? ` (${facets.data.categories[k]})` : ''}</option>)}</select></div>
        <div><label className="sr-only" htmlFor="rt">Type</label><select id="rt" className="field w-full" value={typ} onChange={(e) => set('type', e.target.value)}><option value="">All types</option>{Object.entries(RESOURCE_TYPES).filter(([k]) => !facets.data || facets.data.types[k]).map(([k, v]) => <option key={k} value={k}>{v}{facets.data?.types[k] ? ` (${facets.data.types[k]})` : ''}</option>)}</select></div>
        <div><label className="sr-only" htmlFor="rs">Subject</label><select id="rs" className="field w-full" value={subj} onChange={(e) => set('subject', e.target.value)}><option value="">All subjects</option>{(facets.data?.subjects ?? []).map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
        <div><label className="sr-only" htmlFor="rx">Admission test</label><select id="rx" className="field w-full" value={test} onChange={(e) => set('test', e.target.value)}><option value="">Any admission test</option>{(facets.data?.tests ?? []).map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
        <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={free} onChange={(e) => set('free', e.target.checked ? '1' : '')} /> Free only</label>
      </form>
      {filtered && <p className="mt-3"><button className="underline" onClick={() => { setDraft(''); setSp({}); }}>Clear all filters</button></p>}
      {d.loading && !d.data ? <div className="mt-8 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
        : d.error ? <p role="alert" className="mt-8">We could not load the resources. Please try again in a moment.</p>
        : (d.data?.items.length ?? 0) === 0 ? <p className="mt-8 text-[var(--muted)]">{filtered ? 'No resources match those filters.' : 'No resources have been published yet.'}</p>
        : <>
          <p className="mt-6 text-sm text-[var(--muted)]" aria-live="polite">{d.data!.total} resource{d.data!.total === 1 ? '' : 's'}</p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">{d.data!.items.map((r) => { const ls = linkStatus(r.verification, r.last_checked_on); return (
            <li key={r.slug}><Link to={`/resources/${r.slug}`} className="glass block h-full rounded-glass p-5 hover:border-gold">
              <p className="flex flex-wrap gap-1.5"><Badge>{RESOURCE_TYPES[r.resource_type] ?? r.resource_type}</Badge><Badge tone={r.access_type === 'free' ? 'ok' : 'muted'}>{ACCESS_LABEL[r.access_type]}</Badge>{r.is_download && <Badge>Download</Badge>}</p>
              <h2 className="mt-2 text-xl">{r.title}</h2><p className="mt-1 text-[var(--muted)]">{r.short_description}</p>
              <p className="mt-3 text-xs text-[var(--muted)]">{[r.provider, r.subject, ls.text].filter(Boolean).join(' · ')}</p></Link></li>); })}</ul>
          {d.data!.total > PAGE && <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm"><button className="btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button><span>{offset + 1}–{Math.min(offset + PAGE, d.data!.total)} of {d.data!.total}</span><button className="btn-ghost" disabled={offset + PAGE >= d.data!.total} onClick={() => setOffset(offset + PAGE)}>Next</button></nav>}</>}
      {!filtered && (colls.data ?? []).length > 0 && <section className="mt-12" aria-labelledby="colls"><h2 id="colls" className="text-2xl">Collections</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">{colls.data!.map((c) => <div key={c.slug} className="glass rounded-glass p-5"><h3 className="text-lg">{c.title}</h3>{c.description && <p className="mt-1 text-sm text-[var(--muted)]">{c.description}</p>}<ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{(c.items ?? []).map((i) => <li key={i.slug}><Link to={`/resources/${i.slug}`} className="underline">{i.title}</Link></li>)}</ul></div>)}</div></section>}
    </PublicShell>
  );
}

type Res = Card & { description: string; difficulty: string | null; audience: string | null; language: string; url: string | null; file_path: string | null; attribution: string | null; seo_title: string | null; seo_description: string | null; updated_at: string;
  university: { slug: string; name: string } | null; programs: Array<{ slug: string; name: string }>; related: Array<{ slug: string; title: string; resource_type: string; short_description: string }> };

export function ResourcePage() {
  const { slug } = useParams();
  const d = useAsync(() => rpc<Res | null>('public_resource', { p_slug: slug }), [slug]);
  const r = d.data; const b = typeof window === 'undefined' ? '' : window.location.origin;
  useSeo({ path: `/resources/${slug}`, title: r ? (r.seo_title || `${r.title} — DAIRA resources`) : 'Resource — DAIRA', description: r ? (r.seo_description || r.short_description) : '', noindex: !r && !d.loading,
    jsonLd: r ? graphLd(breadcrumbLd(b, [['Home', '/'], ['Resources', '/resources'], [r.title, `/resources/${r.slug}`]]), { '@type': 'WebPage', name: r.title, description: r.short_description, url: b + `/resources/${r.slug}`, dateModified: r.updated_at }) : null });
  const file = r ? libraryFileUrl(r.file_path) : null;
  const ls = r ? linkStatus(r.verification, r.last_checked_on) : null;
  return (
    <PublicShell path="/resources" wide>
      {d.loading && !r ? <Skeleton className="h-60" /> : d.error ? <p role="alert" className="mt-8">We could not load this resource. Please try again in a moment.</p> : !r ? <NotFound what="resource" back="Browse all resources" to="/resources" /> : (
        <article className="max-w-3xl">
          <Crumbs items={[['Home', '/'], ['Resources', '/resources'], [r.title, null]]} />
          <p className="mt-3 flex flex-wrap gap-1.5"><Badge>{RESOURCE_CATEGORIES[r.category] ?? r.category}</Badge><Badge>{RESOURCE_TYPES[r.resource_type] ?? r.resource_type}</Badge><Badge tone={r.access_type === 'free' ? 'ok' : 'muted'}>{ACCESS_LABEL[r.access_type]}</Badge>{ls && <Badge tone={ls.tone}>{ls.text}</Badge>}</p>
          <h1 className="mt-3 t-page">{r.title}</h1>
          <p className="mt-3 text-lg text-[var(--muted)]">{r.short_description}</p>
          <p className="mt-6 flex flex-wrap gap-3">
            {isHttpUrl(r.url) && <a href={r.url} target="_blank" rel="noopener noreferrer" className="btn-primary">Open on {r.provider || 'the provider’s site'}<span className="sr-only"> (opens another site)</span></a>}
            {file && <a href={file} className="btn-primary" download>Download file</a>}
          </p>
          {isHttpUrl(r.url) && <p className="mt-2 text-sm text-[var(--muted)]">This opens a site run by someone else. DAIRA does not control it, and its terms and availability may change.</p>}
          {r.description && <section className="mt-8"><h2 className="text-2xl">About this resource</h2><Rich text={r.description} className="mt-2" compact={false} /></section>}
          <dl className="mt-8 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {r.provider && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Provider</dt><dd>{r.provider}</dd></div>}
            {r.subject && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Subject</dt><dd>{r.subject}</dd></div>}
            {r.admission_test && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Admission test</dt><dd>{r.admission_test}</dd></div>}
            {r.difficulty && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Level</dt><dd className="capitalize">{r.difficulty}</dd></div>}
            {r.audience && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Suited to</dt><dd>{r.audience}</dd></div>}
            <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Language</dt><dd>{r.language}</dd></div>
            {r.university && <div><dt className="text-xs uppercase tracking-wide text-[var(--muted)]">University</dt><dd><Link to={`/universities/${r.university.slug}`} className="underline">{r.university.name}</Link></dd></div>}
          </dl>
          {r.attribution && <p className="mt-6 text-sm text-[var(--muted)]">{r.attribution}</p>}
          {r.programs.length > 0 && <section className="mt-8"><h2 className="text-2xl">Useful for these programs</h2><ul className="mt-2 flex flex-wrap gap-2">{r.programs.map((p) => <li key={p.slug}><Link to={`/programs/${p.slug}`} className="btn-ghost">{p.name}</Link></li>)}</ul></section>}
          {r.related.length > 0 && <section className="mt-8"><h2 className="text-2xl">Related resources</h2><ul className="mt-2 grid gap-2">{r.related.map((x) => <li key={x.slug}><Link to={`/resources/${x.slug}`} className="underline">{x.title}</Link> <span className="text-sm text-[var(--muted)]">· {RESOURCE_TYPES[x.resource_type] ?? x.resource_type}</span></li>)}</ul></section>}
          <p className="mt-10 text-sm">Something wrong with this link? <Link to="/contact" className="underline">Tell us</Link> and we will review it.</p>
        </article>)}
    </PublicShell>
  );
}
