import { useState, type FormEvent, type ReactNode } from 'react';
import DataTable, { type Col } from '@/ui/DataTable';
import { Drawer, StatusBadge, confirmDialog } from '@/ui/enterprise';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { parseCsv } from '@/lib/csv';
import { ACCESS_LABEL, AVAILABILITY_LABEL, DISCIPLINES, RESOURCE_CATEGORIES, RESOURCE_TYPES, isHttpUrl, libraryFileUrl } from '@/lib/catalogue';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;
const opts = (o: Record<string, string>, blank?: string) => [...(blank ? [{ value: '', label: blank }] : []), ...Object.entries(o).map(([value, label]) => ({ value, label }))];
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
function Area({ label, value, onChange, rows = 3, hint }: { label: string; value: string; onChange: (v: string) => void; rows?: number; hint?: string }) {
  const id = 'a-' + label.replace(/\W+/g, '-').toLowerCase();
  return <div><label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label><textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className="field" aria-describedby={hint ? id + '-h' : undefined} />{hint && <p id={id + '-h'} className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}</div>;
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) { return <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>; }

type Section = 'resources' | 'programs' | 'listings' | 'collections' | 'import' | 'redirects';
export default function ProgramsResourcesAdmin() {
  const [s, setS] = useState<Section>('resources');
  const tabs: Array<[Section, string]> = [['resources', 'Resources'], ['programs', 'Program guides'], ['listings', 'University listings'], ['collections', 'Collections'], ['import', 'Import resources (CSV)'], ['redirects', 'Redirects']];
  return (
    <div className="grid gap-4">
      <div className="glass-solid flex max-w-full overflow-x-auto rounded-xl p-1" role="tablist" aria-label="Programs and resources">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={s === k} onClick={() => setS(k)} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', s === k && 'bg-forest text-ivory')}>{l}</button>)}
      </div>
      {s === 'resources' && <ResourcesSection />}{s === 'programs' && <ProgramsSection />}{s === 'listings' && <ListingsSection />}
      {s === 'collections' && <CollectionsSection />}{s === 'import' && <ImportSection />}{s === 'redirects' && <RedirectsSection />}
    </div>
  );
}

/* ---------------- resources ---------------- */
type Res = { id: string; slug: string; title: string; short_description: string; description: string; category: string; resource_type: string; subject: string | null; admission_test: string | null; difficulty: string | null; audience: string | null; language: string; provider: string | null; url: string | null; file_path: string | null; access_type: string; attribution: string | null; verification: string; last_checked_on: string | null; is_featured: boolean; is_published: boolean; seo_title: string | null; seo_description: string | null };
const blankRes = { id: '', slug: '', title: '', short_description: '', description: '', category: 'academic_learning', resource_type: 'website', subject: '', admission_test: '', difficulty: '', audience: '', language: 'English', provider: '', url: '', file_path: '', access_type: 'unknown', attribution: '', verification: 'unchecked', last_checked_on: null, is_featured: false, is_published: false, seo_title: '', seo_description: '' };

function ResourcesSection() {
  const [edit, setEdit] = useState<Res | null>(null);
  const q = useAsync(async () => unwrap(await supabase.from('library_resources').select('*').order('created_at', { ascending: false }).limit(1000)) as unknown as Res[], []);
  const cols: Col<Res>[] = [
    { key: 'title', label: 'Title', render: (r) => <button className="text-left underline" onClick={() => setEdit(r)}>{r.title}</button> },
    { key: 'category', label: 'Category', value: (r) => RESOURCE_CATEGORIES[r.category] },
    { key: 'resource_type', label: 'Type', value: (r) => RESOURCE_TYPES[r.resource_type] },
    { key: 'is_published', label: 'Status', value: (r) => (r.is_published ? 'published' : 'draft'), render: (r) => <StatusBadge status={r.is_published ? 'published' : 'draft'} /> },
    { key: 'verification', label: 'Link check', value: (r) => r.verification, render: (r) => <span>{r.verification.replace('_', ' ')}{r.last_checked_on ? ` · ${fmtDate(r.last_checked_on)}` : ''}</span> },
    { key: 'access_type', label: 'Cost', value: (r) => ACCESS_LABEL[r.access_type], hideByDefault: true },
  ];
  return (
    <GlassCard className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]">Nothing is public until you publish it. “Link not yet checked” is shown to visitors until you record a check.</p><Button onClick={() => setEdit({ ...blankRes } as Res)}>New resource</Button></div>
      {q.loading && !q.data ? <Skeleton className="h-40" /> : q.error ? <Banner kind="error">Could not load resources.</Banner> : <DataTable rows={q.data ?? []} cols={cols} rowId={(r) => r.id} label="resources" />}
      {edit && <ResourceEditor key={edit.id || 'new'} r={edit} onClose={() => setEdit(null)} onSaved={async () => { await q.reload(); }} />}
    </GlassCard>
  );
}

function ResourceEditor({ r, onClose, onSaved }: { r: Res; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState<Res>(r); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');
  const isNew = !r.id; const set = <K extends keyof Res>(k: K, v: Res[K]) => setF((x) => ({ ...x, [k]: v }));
  const fams = useAsync(async () => unwrap(await supabase.from('program_families').select('id,name').order('name')) as unknown as Array<{ id: string; name: string }>, []);
  const links = useAsync(async () => (isNew ? [] : (unwrap(await supabase.from('program_resources').select('family_id').eq('resource_id', r.id)) as unknown as Array<{ family_id: string }>).map((x) => x.family_id)), [r.id]);
  const hist = useAsync(async () => (isNew ? [] : unwrap(await supabase.from('source_verifications').select('id,checked_on,outcome,note,url').eq('entity_id', r.id).order('created_at', { ascending: false }).limit(20)) as unknown as Array<{ id: string; checked_on: string; outcome: string; note: string | null; url: string | null }>), [r.id]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const cur = picked ?? links.data ?? [];
  async function save(e?: FormEvent) {
    e?.preventDefault(); setMsg(null);
    if (f.is_published && !isHttpUrl(f.url) && !f.file_path) { setMsg({ kind: 'error', text: 'A published resource needs a link or an uploaded file.' }); return; }
    if (f.is_published && !r.is_published && !(await confirmDialog('Publish this resource? It becomes visible to everyone, including search engines.', { confirmLabel: 'Publish' }))) return;
    setBusy(true);
    try {
      let slug = f.slug.trim();
      if (!slug) { const { data, error } = await supabase.rpc('next_free_slug', { p_kind: 'resource', p_base: f.title }); if (error) throw error; slug = data as string; }
      const row = { slug, title: f.title.trim(), short_description: f.short_description, description: f.description, category: f.category, resource_type: f.resource_type, subject: f.subject || null, admission_test: f.admission_test || null, difficulty: f.difficulty || null, audience: f.audience || null, language: f.language || 'English', provider: f.provider || null, url: f.url?.trim() || null, file_path: f.file_path || null, access_type: f.access_type, attribution: f.attribution || null, is_featured: f.is_featured, is_published: f.is_published, seo_title: f.seo_title || null, seo_description: f.seo_description || null };
      let id = r.id;
      if (isNew) { const { data, error } = await supabase.from('library_resources').insert(row).select('id').single(); if (error) throw error; id = (data as { id: string }).id; }
      else { const { error } = await supabase.from('library_resources').update(row).eq('id', id); if (error) throw error; }
      if (picked) {
        const old = links.data ?? [];
        const del = old.filter((x) => !picked.includes(x)); const add = picked.filter((x) => !old.includes(x));
        if (del.length) { const { error } = await supabase.from('program_resources').delete().eq('resource_id', id).in('family_id', del); if (error) throw error; }
        if (add.length) { const { error } = await supabase.from('program_resources').insert(add.map((family_id) => ({ family_id, resource_id: id }))); if (error) throw error; }
      }
      setMsg({ kind: 'success', text: 'Saved.' }); await onSaved(); if (isNew) onClose();
    } catch (x) { setMsg({ kind: 'error', text: err(x) }); } finally { setBusy(false); }
  }
  async function upload(file: File | null) {
    if (!file) return; setMsg(null);
    if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setMsg({ kind: 'error', text: 'Only PDF, PNG, JPEG or WebP files up to 20 MB.' }); return; }
    if (file.size > 20 * 1024 * 1024) { setMsg({ kind: 'error', text: 'That file is over 20 MB.' }); return; }
    const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
    const base = (f.slug || f.title || 'file').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';
    const path = `resources/${base}-${Date.now().toString(36)}.${ext}`;
    const { error } = await supabase.storage.from('library-files').upload(path, file, { contentType: file.type, upsert: false });
    if (error) setMsg({ kind: 'error', text: `Upload failed: ${error.message}. Check that the library-files bucket exists (see SETUP.md).` }); else { set('file_path', path); setMsg({ kind: 'success', text: 'Uploaded. Press Save to attach it.' }); }
  }
  async function verify(outcome: 'ok' | 'broken' | 'changed' | 'unverified') {
    if (outcome === 'broken' && !(await confirmDialog('Mark this link as broken? It will be unpublished.', { danger: true, confirmLabel: 'Mark broken' }))) return;
    const { error } = await supabase.rpc('record_verification', { p_entity: 'library_resource', p_id: r.id, p_outcome: outcome, p_url: f.url || null, p_note: note || null });
    if (error) { setMsg({ kind: 'error', text: err(error) }); return; }
    setNote(''); setMsg({ kind: 'success', text: 'Check recorded.' }); await onSaved(); await hist.reload(); onClose();
  }
  return (
    <Drawer open onClose={onClose} title={isNew ? 'New resource' : 'Edit resource'} footer={<div className="flex gap-2"><Button onClick={() => void save()} loading={busy}>Save</Button><Button variant="ghost" onClick={onClose}>Close</Button></div>}>
      <form onSubmit={save} className="grid gap-3">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={160} />
        <TextField label="Address slug" value={f.slug} onChange={(e) => set('slug', e.target.value)} hint={isNew ? 'Leave blank to generate one. Changing the slug of a published resource creates a permanent redirect.' : 'Changing this on a published resource creates a permanent redirect from the old address.'} />
        <TextField label="Short description (max 300)" value={f.short_description} onChange={(e) => set('short_description', e.target.value)} maxLength={300} />
        <Area label="Description" value={f.description} onChange={(v) => set('description', v)} rows={5} />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Category" value={f.category} onChange={(e) => set('category', e.target.value)} options={opts(RESOURCE_CATEGORIES)} />
          <SelectField label="Type" value={f.resource_type} onChange={(e) => set('resource_type', e.target.value)} options={opts(RESOURCE_TYPES)} />
          <SelectField label="Cost" value={f.access_type} onChange={(e) => set('access_type', e.target.value)} options={opts(ACCESS_LABEL)} />
          <SelectField label="Level" value={f.difficulty ?? ''} onChange={(e) => set('difficulty', e.target.value)} options={opts({ beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', mixed: 'Mixed' }, 'Not set')} />
          <TextField label="Subject" value={f.subject ?? ''} onChange={(e) => set('subject', e.target.value)} /><TextField label="Admission test" value={f.admission_test ?? ''} onChange={(e) => set('admission_test', e.target.value)} />
          <TextField label="Provider" value={f.provider ?? ''} onChange={(e) => set('provider', e.target.value)} /><TextField label="Language" value={f.language} onChange={(e) => set('language', e.target.value)} />
        </div>
        <TextField label="Audience" value={f.audience ?? ''} onChange={(e) => set('audience', e.target.value)} />
        <TextField label="Link (https://…)" type="url" value={f.url ?? ''} onChange={(e) => set('url', e.target.value)} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="rf">Or upload a file (PDF or image, max 20 MB)</label><input id="rf" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0] ?? null)} />
          {f.file_path && <p className="mt-1 text-sm">Attached: {libraryFileUrl(f.file_path) ? <a className="underline" href={libraryFileUrl(f.file_path)!} target="_blank" rel="noopener noreferrer">{f.file_path}</a> : f.file_path} <button type="button" className="underline" onClick={() => set('file_path', '')}>Remove</button></p>}</div>
        <Area label="Attribution / licence note" value={f.attribution ?? ''} onChange={(v) => set('attribution', v)} rows={2} hint="Only upload files you have the right to share. Credit the source." />
        <TextField label="Search title (optional)" value={f.seo_title ?? ''} onChange={(e) => set('seo_title', e.target.value)} maxLength={120} /><TextField label="Search description (optional)" value={f.seo_description ?? ''} onChange={(e) => set('seo_description', e.target.value)} maxLength={320} />
        <fieldset className="rounded-lg border border-[var(--glass-border)] p-3"><legend className="px-1 text-sm font-medium">Useful for these program guides</legend>
          <div className="grid max-h-48 gap-0.5 overflow-auto sm:grid-cols-2">{(fams.data ?? []).map((x) => <Check key={x.id} label={x.name} checked={cur.includes(x.id)} onChange={(v) => setPicked(v ? [...cur, x.id] : cur.filter((i) => i !== x.id))} />)}</div></fieldset>
        <Check label="Featured" checked={f.is_featured} onChange={(v) => set('is_featured', v)} /><Check label="Published (visible to everyone)" checked={f.is_published} onChange={(v) => set('is_published', v)} />
      </form>
      {!isNew && <section className="mt-6 grid gap-2 border-t border-[var(--glass-border)] pt-4" aria-label="Link checks">
        <h3 className="text-lg">Link check</h3><p className="text-sm">Current: {f.verification.replace('_', ' ')}{f.last_checked_on ? ` on ${fmtDate(f.last_checked_on)}` : ''}. Open the link yourself, then record what you found.</p>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => void verify('ok')}>Link works</Button><Button variant="ghost" onClick={() => void verify('changed')}>Changed, needs review</Button><Button variant="ghost" onClick={() => void verify('broken')}>Broken</Button></div>
        <ul className="grid gap-1 text-sm">{(hist.data ?? []).map((h) => <li key={h.id}>{fmtDate(h.checked_on)} · {h.outcome}{h.note ? ` · ${h.note}` : ''}</li>)}</ul></section>}
    </Drawer>
  );
}

/* ---------------- program guides ---------------- */
type Fam = { id: string; slug: string; name: string; short_description: string; overview: string; discipline: string; degree_titles: string[]; typical_duration: string | null; study_structure: string | null; eligibility_guidance: string | null; relevant_subjects: string[]; admission_tests: string[]; skills: string[]; core_subjects: string[]; practical_components: string | null; career_paths: string[]; employment_sectors: string[]; further_study: string[]; certifications: string[]; career_interests: string[]; faqs: Array<{ q: string; a: string }>; sources: Array<{ title: string; url: string; type?: string }>; verification: string; last_verified_on: string | null; seo_title: string | null; seo_description: string | null; is_published: boolean };
const ARR = ['degree_titles', 'relevant_subjects', 'admission_tests', 'skills', 'core_subjects', 'career_paths', 'employment_sectors', 'further_study', 'certifications', 'career_interests'] as const;
const ARR_LABEL: Record<(typeof ARR)[number], string> = { degree_titles: 'Degree titles', relevant_subjects: 'Helpful school subjects', admission_tests: 'Admission tests commonly mentioned', skills: 'Skills', core_subjects: 'Typical subjects', career_paths: 'Career paths', employment_sectors: 'Where graduates work', further_study: 'Further study', certifications: 'Certifications', career_interests: 'Career interests (for matching)' };

function ProgramsSection() {
  const [edit, setEdit] = useState<Fam | null>(null);
  const q = useAsync(async () => unwrap(await supabase.from('program_families').select('*').order('name')) as unknown as Fam[], []);
  const cols: Col<Fam>[] = [
    { key: 'name', label: 'Program', render: (r) => <button className="text-left underline" onClick={() => setEdit(r)}>{r.name}</button> },
    { key: 'discipline', label: 'Field', value: (r) => DISCIPLINES[r.discipline] },
    { key: 'is_published', label: 'Status', value: (r) => (r.is_published ? 'published' : 'draft'), render: (r) => <StatusBadge status={r.is_published ? 'published' : 'draft'} /> },
    { key: 'verification', label: 'Verification', value: (r) => r.verification.replace('_', ' ') },
  ];
  return (
    <GlassCard className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]">Guides describe a field of study in general. They never state that a university offers it: that comes from the University listings.</p><Button onClick={() => setEdit({ id: '', slug: '', name: '', short_description: '', overview: '', discipline: 'other', degree_titles: [], typical_duration: '', study_structure: '', eligibility_guidance: '', relevant_subjects: [], admission_tests: [], skills: [], core_subjects: [], practical_components: '', career_paths: [], employment_sectors: [], further_study: [], certifications: [], career_interests: [], faqs: [], sources: [], verification: 'general_guidance', last_verified_on: null, seo_title: '', seo_description: '', is_published: false })}>New guide</Button></div>
      {q.loading && !q.data ? <Skeleton className="h-40" /> : q.error ? <Banner kind="error">Could not load program guides.</Banner> : <DataTable rows={q.data ?? []} cols={cols} rowId={(r) => r.id} label="program guides" />}
      {edit && <FamilyEditor key={edit.id || 'new'} r={edit} onClose={() => setEdit(null)} onSaved={async () => { await q.reload(); }} />}
    </GlassCard>
  );
}

function FamilyEditor({ r, onClose, onSaved }: { r: Fam; onClose: () => void; onSaved: () => Promise<void> }) {
  const isNew = !r.id; const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const [f, setF] = useState<Fam>(r);
  const [arr, setArr] = useState<Record<string, string>>(() => Object.fromEntries(ARR.map((k) => [k, (r[k] ?? []).join('\n')])));
  const [faqs, setFaqs] = useState((r.faqs ?? []).map((x) => `${x.q} || ${x.a}`).join('\n'));
  const [srcs, setSrcs] = useState((r.sources ?? []).map((x) => `${x.title} || ${x.url}${x.type ? ' || ' + x.type : ''}`).join('\n'));
  const al = useAsync(async () => (isNew ? [] : (unwrap(await supabase.from('program_family_aliases').select('alias').eq('family_id', r.id)) as unknown as Array<{ alias: string }>).map((x) => x.alias)), [r.id]);
  const [aliases, setAliases] = useState<string | null>(null);
  const set = <K extends keyof Fam>(k: K, v: Fam[K]) => setF((x) => ({ ...x, [k]: v }));
  async function save(e?: FormEvent) {
    e?.preventDefault(); setMsg(null);
    const faqRows = lines(faqs).map((l) => { const [q, ...a] = l.split('||'); return { q: q.trim(), a: a.join('||').trim() }; });
    if (faqRows.some((x) => !x.q || !x.a)) { setMsg({ kind: 'error', text: 'Each question needs an answer, written as: Question || Answer' }); return; }
    const srcRows = lines(srcs).map((l) => { const [title, url, type] = l.split('||').map((x) => x.trim()); return { title, url, ...(type ? { type } : {}) }; });
    if (srcRows.some((x) => !x.title || !isHttpUrl(x.url))) { setMsg({ kind: 'error', text: 'Each source needs a title and an https link, written as: Title || https://… (optionally || type)' }); return; }
    if (f.is_published && !r.is_published && !(await confirmDialog('Publish this guide? It becomes visible to everyone, including search engines.', { confirmLabel: 'Publish' }))) return;
    setBusy(true);
    try {
      let slug = f.slug.trim(); if (!slug) { const { data, error } = await supabase.rpc('next_free_slug', { p_kind: 'program', p_base: f.name }); if (error) throw error; slug = data as string; }
      const row = { slug, name: f.name.trim(), short_description: f.short_description, overview: f.overview, discipline: f.discipline, typical_duration: f.typical_duration || null, study_structure: f.study_structure || null, eligibility_guidance: f.eligibility_guidance || null, practical_components: f.practical_components || null,
        ...Object.fromEntries(ARR.map((k) => [k, lines(arr[k] ?? '')])), faqs: faqRows, sources: srcRows, verification: f.verification, seo_title: f.seo_title || null, seo_description: f.seo_description || null, is_published: f.is_published };
      let id = r.id;
      if (isNew) { const { data, error } = await supabase.from('program_families').insert(row).select('id').single(); if (error) throw error; id = (data as { id: string }).id; }
      else { const { error } = await supabase.from('program_families').update(row).eq('id', id); if (error) throw error; }
      if (aliases !== null) {
        const want = lines(aliases.toLowerCase()); const old = al.data ?? [];
        const del = old.filter((x) => !want.includes(x)); const add = want.filter((x) => !old.includes(x));
        if (del.length) { const { error } = await supabase.from('program_family_aliases').delete().eq('family_id', id).in('alias', del); if (error) throw error; }
        if (add.length) { const { error } = await supabase.from('program_family_aliases').insert(add.map((alias) => ({ family_id: id, alias }))); if (error) throw new Error(`${error.message} (aliases must be lower-case, with no degree prefix such as “BS”, and unique across guides)`); }
      }
      setMsg({ kind: 'success', text: 'Saved.' }); await onSaved(); if (isNew) onClose();
    } catch (x) { setMsg({ kind: 'error', text: err(x) }); } finally { setBusy(false); }
  }
  return (
    <Drawer open onClose={onClose} title={isNew ? 'New program guide' : `Edit: ${r.name}`} footer={<div className="flex gap-2"><Button onClick={() => void save()} loading={busy}>Save</Button><Button variant="ghost" onClick={onClose}>Close</Button></div>}>
      <form onSubmit={save} className="grid gap-3">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Name" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={120} />
        <TextField label="Address slug" value={f.slug} onChange={(e) => set('slug', e.target.value)} hint="Changing the slug of a published guide creates permanent redirects (also for its university pages)." />
        <SelectField label="Field" value={f.discipline} onChange={(e) => set('discipline', e.target.value)} options={opts(DISCIPLINES)} />
        <TextField label="Short description (max 300)" value={f.short_description} onChange={(e) => set('short_description', e.target.value)} maxLength={300} />
        <Area label="Overview" value={f.overview} onChange={(v) => set('overview', v)} rows={6} />
        <TextField label="Typical duration" value={f.typical_duration ?? ''} onChange={(e) => set('typical_duration', e.target.value)} />
        <Area label="How the study is structured" value={f.study_structure ?? ''} onChange={(v) => set('study_structure', v)} /><Area label="Who can usually apply (general guidance only)" value={f.eligibility_guidance ?? ''} onChange={(v) => set('eligibility_guidance', v)} /><Area label="Practical work" value={f.practical_components ?? ''} onChange={(v) => set('practical_components', v)} rows={2} />
        {ARR.map((k) => <Area key={k} label={ARR_LABEL[k]} value={arr[k] ?? ''} onChange={(v) => setArr((x) => ({ ...x, [k]: v }))} rows={3} hint="One per line." />)}
        <Area label="Common questions" value={faqs} onChange={setFaqs} rows={5} hint="One per line: Question || Answer" />
        <Area label="Where to check (sources)" value={srcs} onChange={setSrcs} rows={4} hint="One per line: Title || https://link (optionally || regulator)" />
        <Area label="Names universities use for this program (for linking listings)" value={aliases ?? (al.data ?? []).join('\n')} onChange={setAliases} rows={4} hint="One per line, lower-case, exactly as the program is named without a leading “BS” or “Bachelor of”. Matching is exact, never fuzzy." />
        <SelectField label="Verification" value={f.verification} onChange={(e) => set('verification', e.target.value)} options={opts({ general_guidance: 'General guidance (not verified)', partially_verified: 'Partly verified', verified: 'Verified' })} />
        <TextField label="Search title (optional)" value={f.seo_title ?? ''} onChange={(e) => set('seo_title', e.target.value)} maxLength={120} /><TextField label="Search description (optional)" value={f.seo_description ?? ''} onChange={(e) => set('seo_description', e.target.value)} maxLength={320} />
        <Check label="Published (visible to everyone)" checked={f.is_published} onChange={(v) => set('is_published', v)} />
      </form>
    </Drawer>
  );
}

/* ---------------- university listings ---------------- */
type Off = { id: string; name: string; campus: string | null; source_type: string | null; source_url: string | null; program_family_id: string | null; is_public: boolean; availability: string; last_verified_on: string | null; universities: { name: string } | null };
function ListingsSection() {
  const [msg, setMsg] = useState<Msg>(null); const [edit, setEdit] = useState<Off | null>(null);
  const q = useAsync(async () => unwrap(await supabase.from('university_programs').select('id,name,campus,source_type,source_url,program_family_id,is_public,availability,last_verified_on,universities(name)').order('name').limit(3000)) as unknown as Off[], []);
  const fams = useAsync(async () => unwrap(await supabase.from('program_families').select('id,name').order('name')) as unknown as Array<{ id: string; name: string }>, []);
  const fname = (id: string | null) => (fams.data ?? []).find((x) => x.id === id)?.name ?? '';
  async function run(fn: 'auto_link_offerings' | 'publish_official_offerings', ask: string) {
    if (!(await confirmDialog(ask, { confirmLabel: 'Run' }))) return;
    const { data, error } = await supabase.rpc(fn); setMsg(error ? { kind: 'error', text: err(error) } : { kind: 'success', text: `${data as number} listing(s) changed.` }); await q.reload();
  }
  const cols: Col<Off>[] = [
    { key: 'name', label: 'Program', render: (r) => <button className="text-left underline" onClick={() => setEdit(r)}>{r.name}</button> },
    { key: 'uni', label: 'University', value: (r) => r.universities?.name },
    { key: 'campus', label: 'Campus' }, { key: 'fam', label: 'Linked guide', value: (r) => fname(r.program_family_id) || 'not linked' },
    { key: 'source_type', label: 'Source' }, { key: 'is_public', label: 'Visible', value: (r) => (r.is_public ? 'yes' : 'no') },
    { key: 'verified', label: 'Verified', value: (r) => r.last_verified_on ?? 'never' },
  ];
  return (
    <GlassCard className="grid gap-3 p-4">
      <p className="text-sm text-[var(--muted)]">Listings come from the Universities data. A listing is visible to visitors only when it is linked to a published guide, its university is published, and “Visible” is on. Secondary-sourced listings stay hidden until you review them.</p>
      <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => void run('auto_link_offerings', 'Link listings whose name exactly matches a guide’s names? Nothing is guessed.')}>Link exact matches</Button><Button variant="ghost" onClick={() => void run('publish_official_offerings', 'Make official-sourced listings that have never been reviewed visible? Listings you hid yourself are not touched.')}>Show official-sourced listings</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {q.loading && !q.data ? <Skeleton className="h-40" /> : q.error ? <Banner kind="error">Could not load listings.</Banner> : <DataTable rows={q.data ?? []} cols={cols} rowId={(r) => r.id} label="university listings" pageSize={20} />}
      {edit && <ListingEditor key={edit.id} r={edit} fams={fams.data ?? []} onClose={() => setEdit(null)} onSaved={async () => { await q.reload(); setEdit(null); }} />}
    </GlassCard>
  );
}
function ListingEditor({ r, fams, onClose, onSaved }: { r: Off; fams: Array<{ id: string; name: string }>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [fam, setFam] = useState(r.program_family_id ?? ''); const [pub, setPub] = useState(r.is_public); const [av, setAv] = useState(r.availability); const [note, setNote] = useState(''); const [msg, setMsg] = useState<Msg>(null);
  async function save() {
    const { error } = await supabase.from('university_programs').update({ program_family_id: fam || null, is_public: pub, availability: av, public_reviewed: true }).eq('id', r.id);
    if (error) setMsg({ kind: 'error', text: err(error) }); else await onSaved();
  }
  async function verify(outcome: 'ok' | 'changed' | 'unverified') {
    const { error } = await supabase.rpc('record_verification', { p_entity: 'university_program', p_id: r.id, p_outcome: outcome, p_url: r.source_url, p_note: note || null });
    if (error) setMsg({ kind: 'error', text: err(error) }); else await onSaved();
  }
  return (
    <Drawer open onClose={onClose} title={r.name} footer={<div className="flex gap-2"><Button onClick={() => void save()}>Save</Button><Button variant="ghost" onClick={onClose}>Close</Button></div>}>
      <div className="grid gap-3">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <p className="text-sm">{r.universities?.name}{r.campus ? ` · ${r.campus}` : ''} · source: {r.source_type ?? 'unknown'} {isHttpUrl(r.source_url) && <a className="underline" href={r.source_url} target="_blank" rel="noopener noreferrer">open source<span className="sr-only"> (opens another site)</span></a>}</p>
        <SelectField label="Linked program guide" value={fam} onChange={(e) => setFam(e.target.value)} options={[{ value: '', label: 'Not linked' }, ...fams.map((x) => ({ value: x.id, label: x.name }))]} />
        <SelectField label="Availability (as the source states)" value={av} onChange={(e) => setAv(e.target.value)} options={opts(AVAILABILITY_LABEL)} />
        <Check label="Visible to visitors" checked={pub} onChange={setPub} />
        <section className="grid gap-2 border-t border-[var(--glass-border)] pt-3"><h3 className="text-lg">Verification</h3><p className="text-sm">Last verified: {r.last_verified_on ? fmtDate(r.last_verified_on) : 'never'}. Check the source page yourself, then record it.</p>
          <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => void verify('ok')}>Source checked, matches</Button><Button variant="ghost" onClick={() => void verify('changed')}>Source changed</Button><Button variant="ghost" onClick={() => void verify('unverified')}>Could not verify</Button></div></section>
      </div>
    </Drawer>
  );
}

/* ---------------- collections ---------------- */
type Coll = { id: string; slug: string; title: string; description: string; is_published: boolean; sort_order: number };
function CollectionsSection() {
  const [edit, setEdit] = useState<Coll | null>(null);
  const q = useAsync(async () => unwrap(await supabase.from('resource_collections').select('*').order('sort_order').order('title')) as unknown as Coll[], []);
  return (
    <GlassCard className="grid gap-3 p-4">
      <div className="flex items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]">A collection groups resources on the Resources page. Empty collections are never shown.</p><Button onClick={() => setEdit({ id: '', slug: '', title: '', description: '', is_published: false, sort_order: 100 })}>New collection</Button></div>
      {q.loading && !q.data ? <Skeleton className="h-24" /> : q.error ? <Banner kind="error">Could not load collections.</Banner> : (q.data ?? []).length === 0 ? <p className="text-sm text-[var(--muted)]">No collections yet.</p> : <ul className="grid gap-2">{q.data!.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--glass-border)] p-3"><span>{c.title} <StatusBadge status={c.is_published ? 'published' : 'draft'} /></span><Button variant="ghost" onClick={() => setEdit(c)}>Edit</Button></li>)}</ul>}
      {edit && <CollectionEditor key={edit.id || 'new'} c={edit} onClose={() => setEdit(null)} onSaved={async () => { await q.reload(); }} />}
    </GlassCard>
  );
}
function CollectionEditor({ c, onClose, onSaved }: { c: Coll; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState(c); const [msg, setMsg] = useState<Msg>(null); const isNew = !c.id;
  const all = useAsync(async () => unwrap(await supabase.from('library_resources').select('id,title,is_published').order('title')) as unknown as Array<{ id: string; title: string; is_published: boolean }>, []);
  const items = useAsync(async () => (isNew ? [] : (unwrap(await supabase.from('resource_collection_items').select('resource_id').eq('collection_id', c.id)) as unknown as Array<{ resource_id: string }>).map((x) => x.resource_id)), [c.id]);
  const [picked, setPicked] = useState<string[] | null>(null); const cur = picked ?? items.data ?? [];
  async function save(e?: FormEvent) {
    e?.preventDefault(); setMsg(null);
    try {
      let slug = f.slug.trim(); if (!slug) { const { data, error } = await supabase.rpc('next_free_slug', { p_kind: 'collection', p_base: f.title }); if (error) throw error; slug = data as string; }
      const row = { slug, title: f.title.trim(), description: f.description, is_published: f.is_published, sort_order: Number(f.sort_order) || 100 };
      let id = c.id;
      if (isNew) { const { data, error } = await supabase.from('resource_collections').insert(row).select('id').single(); if (error) throw error; id = (data as { id: string }).id; } else { const { error } = await supabase.from('resource_collections').update(row).eq('id', id); if (error) throw error; }
      if (picked) { const old = items.data ?? []; const del = old.filter((x) => !picked.includes(x)); const add = picked.filter((x) => !old.includes(x));
        if (del.length) { const { error } = await supabase.from('resource_collection_items').delete().eq('collection_id', id).in('resource_id', del); if (error) throw error; }
        if (add.length) { const { error } = await supabase.from('resource_collection_items').insert(add.map((resource_id) => ({ collection_id: id, resource_id }))); if (error) throw error; } }
      setMsg({ kind: 'success', text: 'Saved.' }); await onSaved(); if (isNew) onClose();
    } catch (x) { setMsg({ kind: 'error', text: err(x) }); }
  }
  async function remove() { if (!(await confirmDialog('Delete this collection? The resources themselves are kept.', { danger: true, confirmLabel: 'Delete' }))) return; const { error } = await supabase.from('resource_collections').delete().eq('id', c.id); if (error) setMsg({ kind: 'error', text: err(error) }); else { await onSaved(); onClose(); } }
  return (
    <Drawer open onClose={onClose} title={isNew ? 'New collection' : 'Edit collection'} footer={<div className="flex gap-2"><Button onClick={() => void save()}>Save</Button>{!isNew && <Button variant="ghost" onClick={() => void remove()}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Close</Button></div>}>
      <form onSubmit={save} className="grid gap-3">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /><TextField label="Address slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} hint="Leave blank to generate." />
        <Area label="Description" value={f.description} onChange={(v) => setF({ ...f, description: v })} rows={3} /><TextField label="Order (lower shows first)" type="number" value={String(f.sort_order)} onChange={(e) => setF({ ...f, sort_order: Number(e.target.value) })} />
        <fieldset className="rounded-lg border border-[var(--glass-border)] p-3"><legend className="px-1 text-sm font-medium">Resources in this collection</legend><div className="grid max-h-64 gap-0.5 overflow-auto">{(all.data ?? []).map((x) => <Check key={x.id} label={`${x.title}${x.is_published ? '' : ' (draft)'}`} checked={cur.includes(x.id)} onChange={(v) => setPicked(v ? [...cur, x.id] : cur.filter((i) => i !== x.id))} />)}</div></fieldset>
        <Check label="Published" checked={f.is_published} onChange={(v) => setF({ ...f, is_published: v })} />
      </form>
    </Drawer>
  );
}

/* ---------------- CSV import ---------------- */
type Prev = Array<{ row: number; status: string; slug?: string; message?: string }>;
function ImportSection() {
  const [rows, setRows] = useState<Array<Record<string, string>> | null>(null); const [prev, setPrev] = useState<Prev | null>(null); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');
  async function onFile(file: File | null) {
    setMsg(null); setPrev(null); setRows(null); if (!file) return;
    if (file.size > 1024 * 1024) { setMsg({ kind: 'error', text: 'That file is over 1 MB.' }); return; }
    const p = parseCsv(await file.text(), 500);
    if (!p.headers.includes('title') || !p.headers.includes('category') || !p.headers.includes('resource_type')) { setMsg({ kind: 'error', text: 'The file needs at least these columns: title, category, resource_type, and url (or a link to a file).' }); return; }
    setRows(p.rows); setNote(p.truncated ? 'Only the first 500 rows are used.' : '');
    setBusy(true); const { data, error } = await supabase.rpc('import_library_resources', { p_rows: p.rows, p_commit: false }); setBusy(false);
    if (error) setMsg({ kind: 'error', text: err(error) }); else setPrev(data as Prev);
  }
  async function commit() {
    if (!rows || !prev) return; const n = prev.filter((x) => x.status === 'ready').length;
    if (!(await confirmDialog(`Import ${n} resource(s) as drafts? Duplicates and rows with errors are skipped. Nothing existing is overwritten.`, { confirmLabel: 'Import' }))) return;
    setBusy(true); const { data, error } = await supabase.rpc('import_library_resources', { p_rows: rows, p_commit: true }); setBusy(false);
    if (error) { setMsg({ kind: 'error', text: err(error) }); return; }
    setMsg({ kind: 'success', text: `${(data as Prev).filter((x) => x.status === 'imported').length} imported as drafts. Review and publish them in Resources.` }); setRows(null); setPrev(null);
  }
  const count = (s: string) => (prev ?? []).filter((x) => x.status === s).length;
  return (
    <GlassCard className="grid gap-3 p-4">
      <p className="text-sm text-[var(--muted)]">Columns: <code>title, category, resource_type, url</code> and optionally <code>short_description, description, subject, admission_test, difficulty, audience, language, provider, access_type, attribution</code>. Imported rows are always drafts, marked “link not yet checked”. Categories: {Object.keys(RESOURCE_CATEGORIES).join(', ')}. Types: {Object.keys(RESOURCE_TYPES).join(', ')}.</p>
      <div><label htmlFor="csvf" className="mb-1.5 block text-sm font-medium">CSV file</label><input id="csvf" type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} /></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{note && <p className="text-sm">{note}</p>}{busy && <Skeleton className="h-10" />}
      {prev && <>
        <p aria-live="polite" className="text-sm">{count('ready')} ready · {count('duplicate')} already in the library · {count('error')} with errors. Nothing has been saved yet.</p>
        <div className="overflow-x-auto"><table className="t-table w-full text-left"><caption className="sr-only">Import preview</caption><thead><tr><th className="p-2">Row</th><th className="p-2">Title</th><th className="p-2">Result</th></tr></thead>
          <tbody>{prev.map((x) => <tr key={x.row} className="border-t border-[var(--glass-border)]"><td className="p-2">{x.row}</td><td className="p-2">{rows?.[x.row - 1]?.title}</td><td className="p-2">{x.status}{x.message ? `: ${x.message}` : ''}</td></tr>)}</tbody></table></div>
        <div><Button onClick={() => void commit()} disabled={count('ready') === 0} loading={busy}>Import {count('ready')} as drafts</Button></div></>}
    </GlassCard>
  );
}

/* ---------------- redirects ---------------- */
type Red = { from_path: string; to_path: string; status: number; is_enabled: boolean; created_at: string };
function RedirectsSection(): ReactNode {
  const [msg, setMsg] = useState<Msg>(null); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const q = useAsync(async () => unwrap(await supabase.from('seo_redirects').select('*').order('created_at', { ascending: false }).limit(1000)) as unknown as Red[], []);
  async function toggle(r: Red) { const { error } = await supabase.from('seo_redirects').update({ is_enabled: !r.is_enabled }).eq('from_path', r.from_path); setMsg(error ? { kind: 'error', text: err(error) } : null); await q.reload(); }
  async function del(r: Red) { if (!(await confirmDialog(`Delete the redirect from ${r.from_path}? Old links to it will show “not found”.`, { danger: true, confirmLabel: 'Delete' }))) return; const { error } = await supabase.from('seo_redirects').delete().eq('from_path', r.from_path); setMsg(error ? { kind: 'error', text: err(error) } : null); await q.reload(); }
  async function add(e: FormEvent) { e.preventDefault(); const { error } = await supabase.from('seo_redirects').insert({ from_path: from.trim().toLowerCase(), to_path: to.trim().toLowerCase(), status: 301 }); if (error) setMsg({ kind: 'error', text: err(error) }); else { setFrom(''); setTo(''); setMsg({ kind: 'success', text: 'Added.' }); await q.reload(); } }
  const cols: Col<Red>[] = [{ key: 'from_path', label: 'From' }, { key: 'to_path', label: 'To' }, { key: 'status', label: 'Type' },
    { key: 'is_enabled', label: 'On', value: (r) => (r.is_enabled ? 'yes' : 'no'), render: (r) => <button className="underline" onClick={() => void toggle(r)}>{r.is_enabled ? 'On — turn off' : 'Off — turn on'}</button> },
    { key: 'act', label: 'Actions', render: (r) => <button className="underline" onClick={() => void del(r)}>Delete</button> }];
  return (
    <GlassCard className="grid gap-3 p-4">
      <p className="text-sm text-[var(--muted)]">Written automatically when a published guide or resource changes its address. Chains are flattened and loops removed. Visitors are redirected in the browser; the static host file is written at build time.</p>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><TextField label="From (e.g. /programs/old-name)" value={from} onChange={(e) => setFrom(e.target.value)} required /><TextField label="To (e.g. /programs/new-name)" value={to} onChange={(e) => setTo(e.target.value)} required /><Button>Add 301</Button></form>
      {q.loading && !q.data ? <Skeleton className="h-24" /> : q.error ? <Banner kind="error">Could not load redirects.</Banner> : <DataTable rows={q.data ?? []} cols={cols} rowId={(r) => r.from_path} label="redirects" />}
    </GlassCard>
  );
}
