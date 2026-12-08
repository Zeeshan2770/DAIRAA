import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { confirmDialog } from '@/ui/enterprise';
import { validateTeamPhotoFile, TEAM_PHOTO_MIN_SIDE } from '@/lib/teamPhoto';
import { PhotoCropper } from '@/ui/PhotoCropper';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField, cx } from '@/ui/primitives';
import TeamRequests from './TeamRequests';
import { LeaderCard, MemberCard, TeamPageView, type TeamPerson, type TeamSnapshot } from '@/pages/public/OurTeam';

type Member = { id: string; full_name: string; bio: string; responsibilities: string; photo_path: string | null; photo_alt: string | null; links: { label: string; url: string }[]; group_id: string | null; leadership_rank: number | null; sort_order: number; is_featured: boolean; is_visible: boolean; consent_confirmed: boolean; adult_confirmed: boolean };
type Lookup = { id: string; name: string; category?: string; description?: string; sort_order: number; is_active: boolean; head_member_id?: string | null };
type MD = { member_id: string; designation_id: string; position: number; is_primary: boolean };
type MP = { member_id: string; department_id: string };
type Settings = { headline: string; subtitle: string; intro: string; mission: string; approach: string; seo_title: string | null; seo_description: string | null; published_at: string | null; draft_updated_at: string };
type Data = { members: Member[]; designations: Lookup[]; departments: Lookup[]; groups: Lookup[]; md: MD[]; mp: MP[]; settings: Settings };
type Msg = { kind: 'error' | 'success' | 'info'; text: string } | null;
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; };

async function load(): Promise<Data> {
  const [members, designations, departments, groups, md, mp, settings] = await Promise.all([
    supabase.from('team_members').select('id,full_name,bio,responsibilities,photo_path,photo_alt,links,group_id,leadership_rank,sort_order,is_featured,is_visible,consent_confirmed,adult_confirmed').order('sort_order').order('full_name'),
    supabase.from('team_designations').select('id,name,category,description,sort_order,is_active').order('sort_order').order('name'),
    supabase.from('team_departments').select('id,name,description,head_member_id,sort_order,is_active').order('sort_order').order('name'),
    supabase.from('team_groups').select('id,name,description,sort_order,is_active').order('sort_order').order('name'),
    supabase.from('team_member_designations').select('member_id,designation_id,position,is_primary'),
    supabase.from('team_member_departments').select('member_id,department_id'),
    supabase.from('team_page_settings').select('headline,subtitle,intro,mission,approach,seo_title,seo_description,published_at,draft_updated_at').single(),
  ]);
  return { members: unwrap(members) as Member[], designations: unwrap(designations) as Lookup[], departments: unwrap(departments) as Lookup[], groups: unwrap(groups) as Lookup[], md: unwrap(md) as MD[], mp: unwrap(mp) as MP[], settings: unwrap(settings) as Settings };
}

export default function TeamAdmin() {
  const d = useAsync(load, []);
  const [tab, setTab] = useState<'people' | 'designations' | 'departments' | 'groups' | 'page'>('people');
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false); const [preview, setPreview] = useState<TeamSnapshot | null>(null);
  const s = d.data?.settings;
  const dirty = !!s && (!s.published_at || new Date(s.draft_updated_at) > new Date(s.published_at));

  async function openPreview() { setMsg(null); const { data, error } = await supabase.rpc('team_preview'); if (error) return setMsg({ kind: 'error', text: err(error) }); setPreview(data as TeamSnapshot); }
  async function publish() {
    if (!await confirmDialog('Publish the team page now? Visitors will see exactly what the preview shows.', { title: 'Publish team page', confirmLabel: 'Publish', cancelLabel: 'Not yet' })) return;
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc('publish_team_page'); setBusy(false);
    if (error) return setMsg({ kind: 'error', text: err(error) });
    const del = ((data as { delete_paths?: string[] })?.delete_paths ?? []); if (del.length) await supabase.storage.from('team-photos').remove(del);
    setMsg({ kind: 'success', text: 'Published. The public Our team page is up to date.' }); await d.reload();
  }
  async function unpublish() {
    if (!await confirmDialog('Take the team page off the website? Your drafts stay saved.', { title: 'Unpublish', confirmLabel: 'Unpublish', cancelLabel: 'Keep it live', danger: true })) return;
    const { error } = await supabase.rpc('unpublish_team_page'); if (error) return setMsg({ kind: 'error', text: err(error) });
    setMsg({ kind: 'success', text: 'The team page is no longer public.' }); await d.reload();
  }
  const tabs: [typeof tab, string][] = [['people', 'People'], ['designations', 'Designations'], ['departments', 'Departments'], ['groups', 'Groups'], ['page', 'Page text']];
  if (d.loading && !d.data) return <Skeleton className="h-56" />;
  if (d.error || !d.data) return <Banner kind="error">{d.error || 'Could not load the team. Make sure migration 0029 has been run.'}</Banner>;
  const data = d.data;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <GlassCard className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h2 className="t-card text-[var(--heading)]">Team &amp; leadership</h2>
          <p role="status" className="text-sm text-[var(--muted)]">{!s?.published_at ? 'Not published. Visitors see a “coming soon” message.' : dirty ? 'Published, with changes that are not live yet.' : `Published ${new Date(s.published_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Everything is live.`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => void openPreview()}><Eye className="h-4 w-4" aria-hidden />Preview page</Button>
          {s?.published_at && <Button variant="ghost" onClick={() => void unpublish()}><EyeOff className="h-4 w-4" aria-hidden />Unpublish</Button>}
          <Button onClick={() => void publish()} loading={busy} disabled={!dirty}>Publish</Button>
        </div>
      </GlassCard>
      <p className="text-sm text-[var(--muted)]">Saving a profile only saves a draft. Nothing reaches the website until you press Publish. A person appears on the website only when they are set to visible and you have confirmed they agreed to be listed.</p>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <TeamRequests designations={data.designations} groups={data.groups} departments={data.departments} reload={d.reload} setMsg={setMsg} />
      <div role="tablist" aria-label="Team sections" className="flex flex-wrap gap-2">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setMsg(null); }} className={cx('min-h-[40px] rounded-lg border px-4 text-sm font-medium', tab === k ? 'border-transparent bg-forest text-ivory' : 'border-[var(--border)] bg-[var(--card)] hover:bg-black/5')}>{l}</button>)}</div>
      {tab === 'people' && <People data={data} reload={d.reload} setMsg={setMsg} />}
      {tab === 'designations' && <LookupManager kind="designations" table="team_designations" noun="designation" rows={data.designations} counts={(id) => data.md.filter((x) => x.designation_id === id).length} reload={d.reload} setMsg={setMsg} hint="Titles such as Founder, CEO, Director or Mentor. Rename or add any you need. Turning one off hides it on the website but keeps who held it." />}
      {tab === 'departments' && <LookupManager kind="departments" table="team_departments" noun="department" rows={data.departments} counts={(id) => data.mp.filter((x) => x.department_id === id).length} members={data.members} reload={d.reload} setMsg={setMsg} hint="Teams people belong to. Visitors can filter the page by department. Choose a head and they are added to the department automatically." />}
      {tab === 'groups' && <LookupManager kind="groups" table="team_groups" noun="group" rows={data.groups} counts={(id) => data.members.filter((x) => x.group_id === id).length} reload={d.reload} setMsg={setMsg} hint="Sections of the Our team page, such as Directors or Volunteers. A section with nobody visible is hidden automatically." />}
      {tab === 'page' && <PageText s={data.settings} reload={d.reload} setMsg={setMsg} />}
      {preview && (
        <div role="dialog" aria-modal="true" aria-label="Preview of the team page" className="fixed inset-0 z-50 overflow-y-auto bg-[rgba(15,39,68,.55)] p-3 sm:p-8">
          <div className="mx-auto max-w-6xl rounded-3xl bg-[var(--bg)] p-4 sm:p-8">
            <div className="mb-4 flex items-center justify-between gap-3"><p className="text-sm font-medium text-[var(--heading)]">Preview: this is what Publish will put live.</p><Button variant="ghost" onClick={() => setPreview(null)}><X className="h-4 w-4" aria-hidden />Close</Button></div>
            <TeamPageView snap={preview} preview />
          </div>
        </div>)}
    </div>
  );
}

function PageText({ s, reload, setMsg }: { s: Settings; reload: () => Promise<void>; setMsg: (m: Msg) => void }) {
  const [v, setV] = useState({ headline: s.headline, subtitle: s.subtitle, intro: s.intro, mission: s.mission, approach: s.approach, seo_title: s.seo_title ?? '', seo_description: s.seo_description ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, x: string) => setV((p) => ({ ...p, [k]: x }));
  async function save() { setBusy(true); const { error } = await supabase.rpc('team_save_page', { p: v }); setBusy(false); if (error) return setMsg({ kind: 'error', text: err(error) }); setMsg({ kind: 'success', text: 'Saved as a draft. Publish to make it live.' }); await reload(); }
  const area = (id: string, label: string, k: keyof typeof v, max: number, rows = 3) => (
    <div><label htmlFor={id} className="mb-1 block text-sm font-medium">{label} <span className="font-normal text-[var(--muted)]">({v[k].length}/{max})</span></label><textarea id={id} className="field" style={{ minHeight: rows * 28 }} maxLength={max} value={v[k]} onChange={(e) => set(k, e.target.value)} /></div>);
  return (
    <GlassCard className="grid gap-3 p-4">
      <TextField label="Page title (heading)" value={v.headline} maxLength={120} onChange={(e) => set('headline', e.target.value)} />
      <TextField label="Subtitle" value={v.subtitle} maxLength={200} onChange={(e) => set('subtitle', e.target.value)} />
      {area('t-intro', 'Introduction', 'intro', 1200, 5)}
      {area('t-mission', 'Mission', 'mission', 300, 2)}
      {area('t-approach', 'Approach', 'approach', 400, 3)}
      <fieldset className="grid gap-3 rounded-xl border border-[var(--line)] p-3"><legend className="px-1 text-sm font-medium">Search engines</legend>
        <TextField label="SEO title" value={v.seo_title} maxLength={70} onChange={(e) => set('seo_title', e.target.value)} hint={`${v.seo_title.length}/70`} />
        {area('t-seo-d', 'SEO description', 'seo_description', 170, 2)}
      </fieldset>
      <p className="text-xs text-[var(--muted)]">Everything here is a draft until you press Publish.</p>
      <div><Button onClick={() => void save()} loading={busy} disabled={v.headline.trim().length < 2}>Save draft</Button></div>
    </GlassCard>
  );
}

function LookupManager({ kind, table, noun, rows, counts, members, reload, setMsg, hint }: { kind: 'designations' | 'departments' | 'groups'; table: string; noun: string; rows: Lookup[]; counts: (id: string) => number; members?: Member[]; reload: () => Promise<void>; setMsg: (m: Msg) => void; hint: string }) {
  const [name, setName] = useState(''); const [cat, setCat] = useState('team'); const [edit, setEdit] = useState<{ id: string; name: string; description: string; category: string } | null>(null);
  const hasDesc = true;
  async function add() { const { error } = await supabase.from(table).insert({ name: name.trim(), sort_order: (rows.length + 1) * 10, ...(kind === 'designations' ? { category: cat } : {}) }); if (error) return setMsg({ kind: 'error', text: /unique|duplicate/i.test(err(error)) ? `There is already a ${noun} with that name.` : err(error) }); setName(''); setMsg({ kind: 'success', text: `Added. It is a draft until you publish.` }); await reload(); }
  async function patch(id: string, p: Record<string, unknown>) { const { error } = await supabase.from(table).update(p).eq('id', id); if (error) return setMsg({ kind: 'error', text: /unique|duplicate/i.test(err(error)) ? `There is already a ${noun} with that name.` : err(error) }); setEdit(null); await reload(); }
  async function order(i: number, dir: number) { const ids = move(rows, i, dir).map((r) => r.id); const { error } = await supabase.rpc('team_reorder', { p_kind: kind, p_ids: ids }); if (error) setMsg({ kind: 'error', text: err(error) }); else await reload(); }
  async function del(r: Lookup) {
    if (!await confirmDialog(`Delete “${r.name}”? ${counts(r.id)} ${counts(r.id) === 1 ? 'person is' : 'people are'} using it and will lose it. Turning it off instead keeps the history.`, { title: `Delete ${noun}`, confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true })) return;
    const { error } = await supabase.from(table).delete().eq('id', r.id); if (error) return setMsg({ kind: 'error', text: err(error) }); await reload();
  }
  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-[var(--muted)]">{hint}</p>
      <GlassCard className="flex flex-wrap items-end gap-3 p-4"><div className="min-w-[220px] flex-1"><TextField label={`New ${noun}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></div>{kind === 'designations' && <CategoryPick value={cat} onChange={setCat} />}<Button onClick={() => void add()} disabled={name.trim().length < 2}><Plus className="h-4 w-4" aria-hidden />Add {noun}</Button></GlassCard>
      {rows.length === 0 ? <EmptyState icon={<Users className="h-6 w-6" />} title={`No ${kind} yet`} body={`Add the first ${noun} above.`} /> : (
        <ul className="grid gap-2">{rows.map((r, i) => (
          <li key={r.id} className={cx('grid gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--card)] p-3', !r.is_active && 'opacity-70')}>
            {edit?.id === r.id ? (
              <div className="grid gap-2">
                <TextField label="Name" value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                {hasDesc && <TextField label="Description (optional)" value={edit.description} maxLength={300} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />}
                {kind === 'designations' && <CategoryPick value={edit.category} onChange={(v) => setEdit({ ...edit, category: v })} />}
                <div className="flex gap-2"><Button onClick={() => void patch(r.id, kind === 'designations' ? { name: edit.name.trim(), description: edit.description.trim(), category: edit.category } : { name: edit.name.trim(), description: edit.description.trim() })} disabled={edit.name.trim().length < 2}>Save</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1"><p className="font-medium text-[var(--heading)]">{r.name}{r.category && <span className="ml-2 rounded-full bg-[var(--bg-2)] px-2 py-0.5 text-xs capitalize">{r.category}</span>}{!r.is_active && <span className="ml-2 rounded-full bg-black/10 px-2 py-0.5 text-xs">Off</span>}</p><p className="text-xs text-[var(--muted)]">{counts(r.id)} {counts(r.id) === 1 ? 'person' : 'people'}{r.description ? ` · ${r.description}` : ''}</p></div>
                {kind === 'departments' && members && (
                  <label className="flex items-center gap-2 text-sm"><span className="text-[var(--muted)]">Head</span><select className="field min-h-[40px] py-1" value={r.head_member_id ?? ''} onChange={(e) => void patch(r.id, { head_member_id: e.target.value || null })} aria-label={`Head of ${r.name}`}><option value="">None</option>{members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select></label>)}
                <div className="flex flex-wrap items-center gap-1">
                  <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === 0} onClick={() => void order(i, -1)} aria-label={`Move ${r.name} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>
                  <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === rows.length - 1} onClick={() => void order(i, 1)} aria-label={`Move ${r.name} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button>
                  <Button variant="ghost" onClick={() => setEdit({ id: r.id, name: r.name, description: r.description ?? '', category: r.category ?? 'team' })}>Edit</Button>
                  <Button variant="ghost" onClick={() => void patch(r.id, { is_active: !r.is_active })}>{r.is_active ? 'Turn off' : 'Turn on'}</Button>
                  <button type="button" className="grid h-10 w-10 place-items-center rounded-lg text-[#8A2530] hover:bg-[#B3303A]/10" onClick={() => void del(r)} aria-label={`Delete ${r.name}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
                </div>
              </div>)}
          </li>))}</ul>)}
    </div>
  );
}

type Form = { id: string | null; full_name: string; bio: string; responsibilities: string; photo_path: string | null; photo_alt: string; links: { label: string; url: string }[]; group_id: string; leader: boolean; featured: boolean; visible: boolean; consent: boolean; adult: boolean; designations: string[]; primary: string; departments: string[] };
const blank: Form = { id: null, full_name: '', bio: '', responsibilities: '', photo_path: null, photo_alt: '', links: [], group_id: '', leader: false, featured: false, visible: false, consent: false, adult: false, designations: [], primary: '', departments: [] };

function People({ data, reload, setMsg }: { data: Data; reload: () => Promise<void>; setMsg: (m: Msg) => void }) {
  const [f, setF] = useState<Form | null>(null); const [file, setFile] = useState<File | null>(null); const [blob, setBlob] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const leaders = data.members.filter((m) => m.leadership_rank !== null).sort((a, b) => (a.leadership_rank ?? 0) - (b.leadership_rank ?? 0));
  const others = data.members.filter((m) => m.leadership_rank === null);
  const desName = (id: string) => data.designations.find((x) => x.id === id)?.name ?? '';
  const open = (m: Member) => {
    setMsg(null); setFile(null); setBlob(null);
    const ds = data.md.filter((x) => x.member_id === m.id).sort((a, b) => a.position - b.position);
    setF({ id: m.id, full_name: m.full_name, bio: m.bio, responsibilities: m.responsibilities, photo_path: m.photo_path, photo_alt: m.photo_alt ?? '', links: m.links ?? [], group_id: m.group_id ?? '', leader: m.leadership_rank !== null, featured: m.is_featured, visible: m.is_visible, consent: m.consent_confirmed, adult: m.adult_confirmed, designations: ds.map((x) => x.designation_id), primary: ds.find((x) => x.is_primary)?.designation_id ?? '', departments: data.mp.filter((x) => x.member_id === m.id).map((x) => x.department_id) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [cropSrc, setCropSrc] = useState<File | null>(null);
  async function pickPhoto(input: File | undefined) {
    if (!input) { setFile(null); setBlob(null); setCropSrc(null); return; }
    const bad = await validateTeamPhotoFile(input);
    if (bad) { setMsg({ kind: 'error', text: bad }); setFile(null); setBlob(null); setCropSrc(null); const el = document.getElementById('t-photo') as HTMLInputElement | null; if (el) el.value = ''; return; }
    setMsg(null); setCropSrc(input);
  }
  const person = useMemo<TeamPerson | null>(() => {
    if (!f) return null;
    const order = f.primary ? [f.primary, ...f.designations.filter((x) => x !== f.primary)] : f.designations;
    const dep = data.departments.filter((x) => f.departments.includes(x.id)).map((x) => ({ id: x.id, name: x.name, head: !!f.id && x.head_member_id === f.id }));
    return { id: f.id ?? 'new', slug: 'preview', name: f.full_name || 'Full name', bio: f.bio, responsibilities: f.responsibilities, photo_path: f.photo_path, photo_alt: f.photo_alt || null, links: f.links.filter((l) => l.label && l.url), featured: f.featured, designations: order.map(desName).filter(Boolean), departments: dep };
  }, [f, data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!f) return; setMsg(null);
    if ((file || f.photo_path) && f.photo_alt.trim().length < 5) { setMsg({ kind: 'error', text: 'Describe the photo for people using screen readers (a few words).' }); return; }
    const badLink = f.links.find((l) => (l.label.trim() || l.url.trim()) && !/^https:\/\/[^\s<>"']{4,255}$/.test(l.url.trim()));
    if (badLink) { setMsg({ kind: 'error', text: 'Each link needs a label and a full address starting with https://.' }); return; }
    setBusy(true);
    try {
      const rec = { full_name: f.full_name.trim(), bio: f.bio.trim(), responsibilities: f.responsibilities.trim(), photo_alt: f.photo_alt.trim() || null, links: f.links.filter((l) => l.label.trim() && l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })), group_id: f.group_id || null, is_featured: f.featured, adult_confirmed: f.adult, consent_confirmed: f.consent, is_visible: f.visible && f.consent,
        leadership_rank: f.leader ? (data.members.find((m) => m.id === f.id)?.leadership_rank ?? (leaders.length + 1)) : null };
      let id = f.id;
      if (id) { const { error } = await supabase.from('team_members').update(rec).eq('id', id); if (error) throw error; }
      else { const { data: row, error } = await supabase.from('team_members').insert({ ...rec, sort_order: (data.members.length + 1) * 10 }).select('id').single(); if (error) throw error; id = (row as { id: string }).id; }
      if (file) {
        const path = `${id}/${Date.now()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
        const up = await supabase.storage.from('team-photos').upload(path, file, { contentType: file.type }); if (up.error) throw up.error;
        const { error } = await supabase.from('team_members').update({ photo_path: path }).eq('id', id); if (error) throw error;
        if (f.photo_path) await supabase.rpc('team_queue_photo_delete', { p_path: f.photo_path });
      }
      const a = await supabase.rpc('team_set_designations', { p_member: id, p_ids: f.designations, p_primary: f.primary || null }); if (a.error) throw a.error;
      const b = await supabase.rpc('team_set_departments', { p_member: id, p_ids: f.departments }); if (b.error) throw b.error;
      setF(null); setFile(null); setBlob(null); setMsg({ kind: 'success', text: 'Saved as a draft. Press Publish when you are ready for visitors to see it.' }); await reload();
    } catch (e) { setMsg({ kind: 'error', text: /unique|duplicate/i.test(err(e)) ? 'Someone with that name already exists. Open their profile instead, or add a middle name to tell them apart.' : err(e) }); } finally { setBusy(false); }
  }
  async function del(m: Member) {
    if (!await confirmDialog(`Delete ${m.full_name}? Their profile and assignments are removed. To keep the record, hide them instead.`, { title: 'Delete profile', confirmLabel: 'Delete', cancelLabel: 'Keep', danger: true })) return;
    const { error } = await supabase.from('team_members').delete().eq('id', m.id); if (error) return setMsg({ kind: 'error', text: err(error) }); setMsg({ kind: 'success', text: 'Deleted.' }); await reload();
  }
  async function quick(m: Member, p: Partial<Member>) { const { error } = await supabase.from('team_members').update(p).eq('id', m.id); if (error) setMsg({ kind: 'error', text: err(error) }); else await reload(); }
  async function order(kind: 'leaders' | 'members', list: Member[], i: number, dir: number) { const { error } = await supabase.rpc('team_reorder', { p_kind: kind, p_ids: move(list, i, dir).map((m) => m.id) }); if (error) setMsg({ kind: 'error', text: err(error) }); else await reload(); }
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const row = (m: Member, list: Member[], i: number, kind: 'leaders' | 'members') => (
    <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--card)] p-3">
      <div className="min-w-0 flex-1"><p className="font-medium text-[var(--heading)]">{m.full_name}</p><p className="text-xs text-[var(--muted)]">{data.md.filter((x) => x.member_id === m.id).sort((a, b) => a.position - b.position).map((x) => desName(x.designation_id)).join(', ') || 'No designation yet'}</p></div>
      <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', m.is_visible ? 'bg-forest/10 text-forest' : 'bg-black/10')}>{m.is_visible ? 'Visible' : 'Hidden'}</span>
      <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === 0} onClick={() => void order(kind, list, i, -1)} aria-label={`Move ${m.full_name} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>
      <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === list.length - 1} onClick={() => void order(kind, list, i, 1)} aria-label={`Move ${m.full_name} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button>
      <Button variant="ghost" onClick={() => open(m)}>Edit</Button>
      <Button variant="ghost" onClick={() => void quick(m, m.is_visible ? { is_visible: false } : { is_visible: true })} disabled={!m.is_visible && !(m.consent_confirmed && m.adult_confirmed)} title={!m.is_visible && !(m.consent_confirmed && m.adult_confirmed) ? 'Open the profile and confirm consent and that the person is 18 or older first' : undefined}>{m.is_visible ? 'Hide' : 'Show'}</Button>
      <button type="button" className="grid h-10 w-10 place-items-center rounded-lg text-[#8A2530] hover:bg-[#B3303A]/10" onClick={() => void del(m)} aria-label={`Delete ${m.full_name}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
    </li>);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-2xl text-sm text-[var(--muted)]">Add each person once and give them every designation they hold. Never list anyone under 18 or without their agreement.</p><Button onClick={() => { setMsg(null); setFile(null); setBlob(null); setF({ ...blank }); }}><Plus className="h-4 w-4" aria-hidden />Add person</Button></div>
      {f && person && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <GlassCard className="grid gap-4 p-4" role="form" aria-label="Team profile">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Full name" value={f.full_name} maxLength={120} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
              <div><label htmlFor="t-group" className="mb-1 block text-sm font-medium">Group on the page</label><select id="t-group" className="field" value={f.group_id} onChange={(e) => setF({ ...f, group_id: e.target.value })}><option value="">None (listed under “Team members”)</option>{data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.is_active ? '' : ' (off)'}</option>)}</select></div>
            </div>
            <TextField label="Responsibilities (one short line)" value={f.responsibilities} maxLength={300} onChange={(e) => setF({ ...f, responsibilities: e.target.value })} hint="Shown on leadership cards." />
            <div><label htmlFor="t-bio" className="mb-1 block text-sm font-medium">Short biography <span className="font-normal text-[var(--muted)]">({f.bio.length}/800)</span></label><textarea id="t-bio" className="field min-h-[100px]" maxLength={800} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
            <fieldset className="grid gap-2"><legend className="text-sm font-medium">Designations</legend>
              <p className="text-xs text-[var(--muted)]">Tick every title this person holds. Choose one as the main title, and arrange the rest in the order they should appear.</p>
              <ul className="flex flex-wrap gap-2">{data.designations.map((x) => <li key={x.id}><label className={cx('flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3 text-sm', f.designations.includes(x.id) ? 'border-forest bg-forest/10' : 'border-[var(--border)]')}><input type="checkbox" className="h-4 w-4" checked={f.designations.includes(x.id)} onChange={() => { const next = toggle(f.designations, x.id); setF({ ...f, designations: next, primary: next.includes(f.primary) ? f.primary : (next[0] ?? '') }); }} />{x.name}{!x.is_active && ' (off)'}</label></li>)}</ul>
              {data.designations.length === 0 && <p className="text-sm text-[var(--muted)]">Create designations first in the Designations tab.</p>}
              {f.designations.length > 0 && <ol className="grid gap-1" aria-label="Order of designations">{f.designations.map((id, i) => (
                <li key={id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-2)] px-3 py-1.5 text-sm"><label className="flex min-h-[36px] flex-1 items-center gap-2"><input type="radio" name="primary" className="h-4 w-4" checked={f.primary === id} onChange={() => setF({ ...f, primary: id })} /><span>{desName(id)}</span>{f.primary === id && <span className="rounded-full bg-forest px-2 py-0.5 text-xs font-semibold text-ivory">Main title</span>}</label>
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === 0} onClick={() => setF({ ...f, designations: move(f.designations, i, -1) })} aria-label={`Move ${desName(id)} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === f.designations.length - 1} onClick={() => setF({ ...f, designations: move(f.designations, i, 1) })} aria-label={`Move ${desName(id)} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button></li>))}</ol>}
            </fieldset>
            <fieldset className="grid gap-2"><legend className="text-sm font-medium">Departments</legend>
              <ul className="flex flex-wrap gap-2">{data.departments.map((x) => <li key={x.id}><label className={cx('flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3 text-sm', f.departments.includes(x.id) ? 'border-forest bg-forest/10' : 'border-[var(--border)]')}><input type="checkbox" className="h-4 w-4" checked={f.departments.includes(x.id)} onChange={() => setF({ ...f, departments: toggle(f.departments, x.id) })} />{x.name}</label></li>)}</ul>
              {data.departments.length === 0 && <p className="text-sm text-[var(--muted)]">No departments yet. Add some in the Departments tab.</p>}
            </fieldset>
            <LinkedAccount memberId={f.id} setMsg={setMsg} />
            <fieldset className="grid gap-2"><legend className="text-sm font-medium">Links (optional, up to 4)</legend>
              {f.links.map((l, i) => <div key={i} className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_auto]"><TextField label="Label" value={l.label} maxLength={30} onChange={(e) => setF({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} /><TextField label="Address" value={l.url} placeholder="https://" onChange={(e) => setF({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} /><div className="mt-6 flex items-center gap-1">
                <button type="button" className="grid h-11 w-9 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === 0} onClick={() => setF({ ...f, links: move(f.links, i, -1) })} aria-label={`Move link ${i + 1} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>
                <button type="button" className="grid h-11 w-9 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30" disabled={i === f.links.length - 1} onClick={() => setF({ ...f, links: move(f.links, i, 1) })} aria-label={`Move link ${i + 1} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button>
                <button type="button" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-black/5" onClick={() => setF({ ...f, links: f.links.filter((_, j) => j !== i) })} aria-label={`Remove link ${i + 1}`}><X className="h-4 w-4" aria-hidden /></button></div></div>)}
              {f.links.length < 4 && <div><Button variant="ghost" onClick={() => setF({ ...f, links: [...f.links, { label: 'LinkedIn', url: '' }] })}><Plus className="h-4 w-4" aria-hidden />Add link</Button></div>}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="t-photo" className="mb-1 block text-sm font-medium">Photo (PNG, JPEG or WebP, at least {TEAM_PHOTO_MIN_SIDE} × {TEAM_PHOTO_MIN_SIDE} px, up to 5 MB)</label><input id="t-photo" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={(e) => void pickPhoto(e.target.files?.[0])} />{f.photo_path && !file && <p className="mt-1 text-xs text-[var(--muted)]">A photo is saved. Choose a file to replace it.</p>}</div>
              {cropSrc && <div className="sm:col-span-2"><PhotoCropper file={cropSrc} minSide={TEAM_PHOTO_MIN_SIDE} onDone={(c) => { setFile(c); setBlob(URL.createObjectURL(c)); setCropSrc(null); }} onCancel={() => { setCropSrc(null); const el = document.getElementById('t-photo') as HTMLInputElement | null; if (el) el.value = ''; }} /></div>}
              <TextField label="Photo description (for screen readers)" value={f.photo_alt} maxLength={200} onChange={(e) => setF({ ...f, photo_alt: e.target.value })} hint={(file || f.photo_path) ? `Required with a photo, for example “${f.full_name.trim() || 'Name'} smiling, wearing a blue shirt”.` : 'Needed once you add a photo.'} />
            </div>
            <div className="grid gap-1 rounded-xl bg-[var(--bg-2)] p-3">
              <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.leader} onChange={(e) => setF({ ...f, leader: e.target.checked })} /> Show in the top leadership section. <span className="text-[var(--muted)]">Only you decide who appears there; a title alone never does. Arrange the order in the list below.</span></label>
              <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> Feature (listed first in their group)</label>
              <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked, visible: e.target.checked ? f.visible : false })} /> I confirm this person agreed to a public listing of their name, photo and the text above.</label>
              <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.adult} onChange={(e) => setF({ ...f, adult: e.target.checked, visible: e.target.checked ? f.visible : false })} /> I confirm this person is 18 or older. <span className="text-[var(--muted)]">DAIRA never lists anyone under 18. This is your confirmation; nothing is guessed from a name or date.</span></label>
              <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={f.visible} disabled={!f.consent || !f.adult} onChange={(e) => setF({ ...f, visible: e.target.checked })} /> Visible on the website (after you publish)</label>
            </div>
            <div className="flex flex-wrap gap-2"><Button loading={busy} onClick={() => void save()} disabled={f.full_name.trim().length < 2}>Save draft</Button><Button variant="ghost" onClick={() => { setF(null); setFile(null); setBlob(null); }}>Cancel</Button></div>
          </GlassCard>
          <aside aria-label="Live preview" className="lg:sticky lg:top-4 lg:self-start">
            <p className="mb-2 text-sm font-medium text-[var(--heading)]">Live preview</p>
            <p className="mb-3 text-xs text-[var(--muted)]">{f.leader ? 'Shown as a leadership card.' : 'Shown as a team card.'} Updates as you type. Not public until you publish.</p>
            <PreviewCard p={person} blob={blob} leader={f.leader} />
          </aside>
        </div>)}
      <section aria-labelledby="ld-h" className="grid gap-2"><h3 id="ld-h" className="t-card text-[var(--heading)]">Top leadership section ({leaders.length})</h3>
        {leaders.length === 0 ? <p className="text-sm text-[var(--muted)]">Nobody is set to appear here. Open a profile and tick “Show in the top leadership section”.</p> : <ul className="grid gap-2">{leaders.map((m, i) => row(m, leaders, i, 'leaders'))}</ul>}</section>
      <section aria-labelledby="tm-h" className="grid gap-2"><h3 id="tm-h" className="t-card text-[var(--heading)]">Everyone else ({others.length})</h3>
        {data.members.length === 0 ? <EmptyState icon={<Users className="h-6 w-6" />} title="No one added yet" body="Add the people behind DAIRA. The public page stays empty until you add and publish them." />
          : others.length === 0 ? <p className="text-sm text-[var(--muted)]">Everyone is in the leadership section.</p> : <ul className="grid gap-2">{others.map((m, i) => row(m, others, i, 'members'))}</ul>}</section>
    </div>
  );
}

function PreviewCard({ p, blob, leader }: { p: TeamPerson; blob: string | null; leader: boolean }) {
  // A just-picked photo has no public address yet, so it is shown straight from the browser.
  const shown = blob ? { ...p, photo_src: blob } : p;
  return leader ? <LeaderCard p={shown} first={false} /> : <div className="max-w-sm"><MemberCard p={shown} /></div>;
}

/** Optional: attach this card to the person's DAIRA sign-in (admins with the "link accounts" permission). Never shown publicly. */
function LinkedAccount({ memberId, setMsg }: { memberId: string | null | undefined; setMsg: (m: Msg) => void }) {
  const [acct, setAcct] = useState<{ full_name: string; email: string | null; role: string } | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  useEffect(() => {
    setAcct(undefined); if (!memberId) return;
    void supabase.rpc('team_member_account', { p_member: memberId }).then(({ data, error }) => setAcct(error ? null : (data as typeof acct) ?? null));
  }, [memberId]);
  if (!memberId) return <p className="text-xs text-[var(--muted)]">Save this person first to link them to a DAIRA sign-in.</p>;
  async function link(value: string) {
    const { data, error } = await supabase.rpc('link_team_member_account', { p_member: memberId, p_email: value });
    if (error) return setMsg({ kind: 'error', text: err(error) });
    setAcct((data as typeof acct) ?? null); setEmail(''); setMsg({ kind: 'success', text: value ? 'Linked.' : 'Link removed.' });
  }
  return (
    <fieldset className="grid gap-2"><legend className="text-sm font-medium">Linked DAIRA sign-in (optional, private)</legend>
      {acct ? <p className="text-sm">Linked to <strong>{acct.full_name}</strong> ({acct.email}, {acct.role}). <button type="button" className="text-forest underline" onClick={() => void link('')}>Remove link</button></p>
        : <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><TextField label="Account e-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} hint="The person must already have an account. Never shown on the public page." /><Button variant="ghost" disabled={!email.includes('@')} onClick={() => void link(email)}>Link</Button></div>}
    </fieldset>
  );
}

function CategoryPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div><label className="mb-1.5 block text-sm font-medium" htmlFor="t-cat">Category</label>
      <select id="t-cat" className="field" value={value} onChange={(e) => onChange(e.target.value)}><option value="executive">Executive leadership</option><option value="directorate">Directorate</option><option value="team">Team management</option><option value="other">Other</option></select></div>
  );
}
