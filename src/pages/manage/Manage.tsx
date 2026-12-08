import { confirmDialog } from '@/ui/enterprise';
import { BrandStudio, MediaLibrary } from './BrandMedia';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, FileText, GraduationCap, Plus, Trash2, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';
import { EventsAdmin, LearningAdmin } from './ContentManage';
import ProgrammeApplicationsAdmin from './ProgrammeApplicationsAdmin';
import VolunteerAdmin from './VolunteerAdmin';
import MentorshipAdmin from './MentorshipAdmin';
import SubscriptionAdmin from './SubscriptionAdmin';
import ProgramsResourcesAdmin from './ProgramsResourcesAdmin';
import SeoCenter from './SeoCenter';
import UniversitiesAdmin from './UniversitiesAdmin';
import MentorsPageAdmin from './MentorsPageAdmin';
import TeamAdmin from './TeamAdmin';
import { Analytics, BlogAdmin, ContactInbox, DonationsAdmin, AssistantAdmin } from './SiteAdmin';

type Msg = { kind: 'error' | 'success'; text: string } | null;
const errText = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

const TAB_GROUPS: { title: string; icon: typeof Users; keys: string[] }[] = [
  { title: 'Programmes', icon: GraduationCap, keys: ['programmes', 'applications', 'volunteers', 'mentorship', 'mentorspage', 'team'] },
  { title: 'Content', icon: FileText, keys: ['opportunities', 'learning', 'events', 'blog', 'universities', 'catalogue', 'brand', 'media', 'seo'] },
  { title: 'Community', icon: Users, keys: ['inbox', 'donations', 'assistant', 'membership'] },
  { title: 'Insight & people', icon: BarChart3, keys: ['analytics', 'people'] },
];

export default function Manage() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [tab, setTab] = useState<'programmes' | 'applications' | 'volunteers' | 'opportunities' | 'learning' | 'events' | 'mentorship' | 'membership' | 'seo' | 'inbox' | 'assistant' | 'donations' | 'blog' | 'universities' | 'catalogue' | 'mentorspage' | 'team' | 'brand' | 'media' | 'analytics' | 'people'>('programmes');
  const tabs = [['programmes', 'Programmes'], ['applications', 'Applications'], ['volunteers', 'Volunteers'], ['opportunities', 'Opportunities'], ['learning', 'Learning'], ['events', 'Events'], ['blog', 'Blog'], ['universities', 'Universities'], ...(admin ? [['catalogue', 'Programs & resources']] as const : []), ...(admin ? [['mentorspage', 'Mentors page'], ['team', 'Team & leadership'], ['brand', 'Brand studio'], ['media', 'Media library']] as const : []), ...(admin ? [['inbox', 'Inbox'], ['donations', 'Donations'], ['assistant', 'Assistant'], ['analytics', 'Analytics'], ['mentorship', 'Mentorship'], ['membership', 'Membership'], ['seo', 'SEO'], ['people', 'People']] : [])] as [typeof tab, string][];
  const [params, setParams] = useSearchParams();
  useEffect(() => { const raw = params.get('tab'); const t = raw && (tabs.find(([k, l]) => k === raw || k === raw.toLowerCase() || l.toLowerCase() === raw.toLowerCase())?.[0]); if (t) setTab(t as typeof tab); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = TAB_GROUPS.map((g) => ({ ...g, items: tabs.filter(([k]) => g.keys.includes(k)) })).filter((g) => g.items.length);
  const active = groups.find((g) => g.keys.includes(tab)) ?? groups[0];
  const activeTab = useRef<HTMLButtonElement>(null);
  const pick = (k: string) => { setTab(k as typeof tab); setParams((p) => { const n = new URLSearchParams(p); n.set('tab', k); return n; }, { replace: true }); };
  useEffect(() => { activeTab.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [tab]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <header>
        <h1 className="t-admin-title text-[var(--heading)]">Manage</h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Programmes, members, opportunities, learning resources, events{admin ? ' and people' : ''}.</p>
      </header>
      <nav aria-label="Management sections" className="grid gap-3">
        <div className="glass-solid flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1 sm:w-fit">
          {groups.map((g) => { const Icon = g.icon; const on = active.title === g.title; return (
            <button key={g.title} type="button" aria-pressed={on} onClick={() => { if (!on) pick(g.items[0][0]); }} className={cx('manage-group flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold', on ? 'bg-forest text-ivory shadow-glass' : 'text-[var(--muted)] hover:bg-black/5 hover:text-[var(--heading)]')}>
              <Icon className="h-4 w-4" aria-hidden />{g.title}<span className={cx('rounded-full px-1.5 text-[11px] font-bold', on ? 'bg-white/20' : 'bg-[var(--bg-2)]')} aria-label={`${g.items.length} sections`}>{g.items.length}</span>
            </button>); })}
        </div>
        <div key={active.title} role="tablist" aria-label={`${active.title} sections`} className="hit-in manage-tabs flex gap-1 overflow-x-auto border-b border-[var(--border)]">
          {active.items.map(([k, l]) => <button key={k} ref={tab === k ? activeTab : undefined} role="tab" type="button" aria-selected={tab === k} onClick={() => pick(k)} className={cx('manage-tab -mb-px min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-4 text-sm font-medium', tab === k ? 'border-azure text-[var(--heading)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--heading)]')}>{l}</button>)}
        </div>
      </nav>
      {tab === 'programmes' && <Programmes admin={admin} />}
      {tab === 'applications' && <ProgrammeApplicationsAdmin />}
      {tab === 'volunteers' && <VolunteerAdmin />}
      {tab === 'mentorship' && admin && <MentorshipAdmin />}
      {tab === 'membership' && admin && <SubscriptionAdmin />}
      {tab === 'seo' && admin && <SeoCenter />}
      {tab === 'inbox' && admin && <ContactInbox />}
      {tab === 'donations' && admin && <DonationsAdmin />}
      {tab === 'assistant' && admin && <AssistantAdmin />}
      {tab === 'blog' && <BlogAdmin />}
      {tab === 'catalogue' && admin && <ProgramsResourcesAdmin />}
      {tab === 'universities' && <UniversitiesAdmin admin={admin} />}
      {tab === 'mentorspage' && admin && <MentorsPageAdmin />}
      {tab === 'team' && admin && <TeamAdmin />}
      {tab === 'brand' && admin && <BrandStudio />}
      {tab === 'media' && admin && <MediaLibrary />}
      {tab === 'analytics' && admin && <Analytics />}
      {tab === 'opportunities' && <Opportunities />}
      {tab === 'learning' && <LearningAdmin />}
      {tab === 'events' && <EventsAdmin />}
      {tab === 'people' && admin && <People />}
    </div>
  );
}

type Prog = { id: string; name: string; description: string | null };
type Member = { user_id: string; member_role: string; profiles: { full_name: string } | null };

function Programmes({ admin }: { admin: boolean }) {
  const { profile } = useAuth();
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('participant');
  const [msg, setMsg] = useState<Msg>(null);
  const progs = useAsync(async () => unwrap(await supabase.from('programmes').select('id,name,description').eq('is_active', true).order('name')) as Prog[], []);
  const members = useAsync(async () => sel ? (unwrap(await supabase.from('programme_members').select('user_id,member_role,profiles(full_name)').eq('programme_id', sel).order('joined_at')) as unknown as Member[]) : [], [sel]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 3) return setMsg({ kind: 'error', text: 'Give the programme a name.' });
    const { error } = await supabase.from('programmes').insert({ name: name.trim(), description: desc.trim() || null, created_by: profile!.id });
    if (error) return setMsg({ kind: 'error', text: error.message });
    setName(''); setDesc(''); setMsg({ kind: 'success', text: 'Programme created.' }); await progs.reload();
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const found = unwrap(await supabase.rpc('find_user_by_email', { e: email })) as { id: string; full_name: string }[];
      if (!found.length) return setMsg({ kind: 'error', text: 'No account with that exact email address.' });
      const { error } = await supabase.from('programme_members').insert({ programme_id: sel!, user_id: found[0].id, member_role: role });
      if (error) throw error;
      setEmail(''); setMsg({ kind: 'success', text: `${found[0].full_name || 'Member'} added.` }); await members.reload();
    } catch (ex) { setMsg({ kind: 'error', text: /duplicate/i.test(errText(ex)) ? 'Already a member.' : errText(ex) }); }
  }
  async function remove(uid: string) {
    if (!await confirmDialog('Remove this member? They will also leave the programme chats.')) return;
    const { error } = await supabase.from('programme_members').delete().eq('programme_id', sel!).eq('user_id', uid);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Removed.' }); await members.reload();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <div className="grid content-start gap-4">
        {admin && <GlassCard className="p-4"><form onSubmit={create} className="grid gap-3"><h2 className="t-label text-[var(--muted)] ">New programme</h2>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} /><TextField label="Description" value={desc} onChange={(e) => setDesc(e.target.value)} /><Button type="submit"><Plus className="h-4 w-4" />Create</Button></form></GlassCard>}
        <GlassCard className="p-2">
          {progs.loading && !progs.data ? <Skeleton className="m-2 h-12" /> : progs.data?.length ? progs.data.map((p) => <button key={p.id} onClick={() => { setSel(p.id); setMsg(null); }} className={cx('block min-h-[44px] w-full rounded-xl px-3 py-2 text-left text-sm', sel === p.id ? 'bg-forest text-ivory' : 'hover:bg-black/5')}>{p.name}</button>)
            : <p className="p-4 text-sm text-[var(--muted)]">{admin ? 'No programmes yet. Create the first one.' : 'You are not assigned to a programme yet. Ask an administrator.'}</p>}
        </GlassCard>
      </div>
      <GlassCard strong className="grid content-start gap-4 p-5">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {!sel ? <EmptyState icon={<Plus className="h-5 w-5" />} title="Select a programme" body="Choose a programme to manage its members." /> : (<>
          <form onSubmit={add} className="grid items-end gap-3 sm:grid-cols-[1fr_170px_auto]">
            <TextField label="Add member by exact email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value)} options={[{ value: 'participant', label: 'Participant' }, { value: 'moderator', label: 'Moderator' }, { value: 'instructor', label: 'Instructor' }, { value: 'coordinator', label: 'Coordinator' }]} />
            <Button type="submit" disabled={!email.trim()}>Add</Button>
          </form>
          <p className="text-xs text-[var(--muted)]">Members are added to the programme chats automatically, and removed from them when removed here. Coordinators need the account role “coordinator” to manage a programme.</p>
          {members.loading && !members.data ? <Skeleton className="h-20" /> : members.data?.length === 0 ? <p className="text-sm text-[var(--muted)]">No members yet.</p> : (
            <ul className="divide-y divide-[var(--glass-border)]">{members.data?.map((m) => <li key={m.user_id} className="flex min-h-[48px] items-center justify-between gap-3"><span className="text-sm font-medium">{m.profiles?.full_name || 'Member'} <span className="ml-1 rounded-full bg-sage px-2 py-0.5 text-xs font-normal capitalize text-forest">{m.member_role}</span></span>
              <button onClick={() => remove(m.user_id)} className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label="Remove member"><Trash2 className="h-4 w-4" /></button></li>)}</ul>)}
        </>)}
      </GlassCard>
    </div>
  );
}

type Opp = { id: string; title: string; kind: string; deadline: string | null; is_published: boolean };
function Opportunities() {
  const { profile } = useAuth();
  const [f, setF] = useState({ title: '', kind: 'scholarship', summary: '', url: '', deadline: '' });
  const [msg, setMsg] = useState<Msg>(null);
  const list = useAsync(async () => unwrap(await supabase.from('opportunities').select('id,title,kind,deadline,is_published').order('created_at', { ascending: false }).limit(100)) as Opp[], []);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  async function create(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 3) return setMsg({ kind: 'error', text: 'Give the opportunity a title.' });
    let url: string | null = null;
    if (f.url.trim()) { const v = validateExternalLink(f.url); if (!v.ok) return setMsg({ kind: 'error', text: v.reason }); url = v.url; }
    const { error } = await supabase.from('opportunities').insert({ title: f.title.trim(), kind: f.kind, summary: f.summary.trim() || null, url, deadline: f.deadline || null, created_by: profile!.id });
    if (error) return setMsg({ kind: 'error', text: error.message });
    setF({ title: '', kind: 'scholarship', summary: '', url: '', deadline: '' }); setMsg({ kind: 'success', text: 'Published.' }); await list.reload();
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <GlassCard strong className="p-5"><form onSubmit={create} className="grid gap-3"><h2 className="t-label text-[var(--muted)] ">New opportunity</h2>
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => set('title', e.target.value)} />
        <SelectField label="Type" value={f.kind} onChange={(e) => set('kind', e.target.value)} options={['scholarship', 'fellowship', 'internship', 'competition', 'programme', 'other'].map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="osum">Summary</label><textarea id="osum" rows={3} className="field" value={f.summary} onChange={(e) => set('summary', e.target.value)} /></div>
        <TextField label="Official link" type="url" value={f.url} onChange={(e) => set('url', e.target.value)} />
        <TextField label="Deadline" type="date" value={f.deadline} onChange={(e) => set('deadline', e.target.value)} />
        <Button type="submit">Publish</Button></form></GlassCard>
      <GlassCard className="p-2">
        {list.loading && !list.data ? <Skeleton className="m-2 h-16" /> : list.data?.length === 0 ? <p className="p-6 text-sm text-[var(--muted)]">Nothing published yet.</p> : list.data?.map((o) => (
          <div key={o.id} className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-black/5">
            <div className="min-w-0"><p className="truncate text-sm font-medium">{o.title}</p><p className="text-xs capitalize text-[var(--muted)]">{o.kind}{o.deadline ? ` · ${fmtDate(o.deadline)}` : ''}{!o.is_published && ' · hidden'}</p></div>
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" className="!min-h-[36px] !px-3" onClick={async () => { await supabase.from('opportunities').update({ is_published: !o.is_published }).eq('id', o.id); await list.reload(); }}>{o.is_published ? 'Hide' : 'Show'}</Button>
              <button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label={`Delete ${o.title}`} onClick={async () => { if (await confirmDialog('Delete this opportunity? Saved items and applications for it are removed too.')) { await supabase.from('opportunities').delete().eq('id', o.id); await list.reload(); } }}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>))}
      </GlassCard>
    </div>
  );
}

type Person = { id: string; full_name: string; role: string; status: string; is_minor: boolean; messaging_restricted: boolean; mentor_approved: boolean };
function People() {
  const [email, setEmail] = useState('');
  const [p, setP] = useState<Person | null>(null);
  const [orig, setOrig] = useState<Person | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  async function find(e: FormEvent) {
    e.preventDefault(); setMsg(null); setP(null); setOrig(null); setReason('');
    try {
      const f = unwrap(await supabase.rpc('find_user_by_email', { e: email })) as { id: string }[];
      if (!f.length) return setMsg({ kind: 'error', text: 'No account with that exact email address.' });
      const row = unwrap(await supabase.from('profiles').select('id,full_name,role,status,is_minor,messaging_restricted,mentor_approved').eq('id', f[0].id).single()) as Person;
      setP(row); setOrig(row);
    } catch (ex) { setMsg({ kind: 'error', text: errText(ex) }); }
  }
  async function save() {
    if (!p || !orig) return;
    const accessChanged = p.role !== orig.role || p.status !== orig.status;
    const anyChanged = accessChanged || p.is_minor !== orig.is_minor || p.mentor_approved !== orig.mentor_approved || p.messaging_restricted !== orig.messaging_restricted;
    if (!anyChanged) return setMsg({ kind: 'error', text: 'Nothing has changed.' });
    if (reason.trim().length < 5) return setMsg({ kind: 'error', text: 'Write a reason of at least 5 characters. It is saved in the audit log.' });
    if (p.role === 'admin' && orig.role !== 'admin' && !(await confirmDialog('Give this person full administrator access?', { danger: true }))) return;
    setBusy(true); setMsg(null);
    try {
      if (accessChanged) unwrap(await supabase.rpc('admin_set_user_access', { p_user: p.id, p_role: p.role, p_status: p.status, p_reason: reason.trim() }));
      if (p.is_minor !== orig.is_minor || p.mentor_approved !== orig.mentor_approved) unwrap(await supabase.from('profiles').update({ is_minor: p.is_minor, mentor_approved: p.mentor_approved }).eq('id', p.id));
      if (p.messaging_restricted !== orig.messaging_restricted) unwrap(await supabase.rpc('restrict_user_messaging', { u: p.id, restrict: p.messaging_restricted, why: reason.trim() }));
      setOrig(p); setReason(''); setMsg({ kind: 'success', text: 'Saved and recorded in the audit log. Role changes take effect immediately.' });
    } catch (ex) { setMsg({ kind: 'error', text: errText(ex) }); } finally { setBusy(false); }
  }
  return (
    <GlassCard strong className="grid max-w-2xl gap-4 p-5">
      <form onSubmit={find} className="flex items-end gap-3"><TextField className="flex-1" label="Find a person by exact email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit" disabled={!email.trim()}>Find</Button></form>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {p && (<div className="grid gap-4"><h2 className="t-card">{p.full_name || 'Unnamed member'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Role" value={p.role} onChange={(e) => setP({ ...p, role: e.target.value })} options={['student', 'mentor', 'volunteer', 'coordinator', 'admin'].map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) }))} />
          <SelectField label="Account status" value={p.status} onChange={(e) => setP({ ...p, status: e.target.value })} options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'pending', label: 'Pending' }]} />
        </div>
        {[['is_minor', 'Under 18 (stricter safeguarding)'], ['messaging_restricted', 'Messaging restricted'], ['mentor_approved', 'Approved mentor']].map(([k, l]) => (
          <label key={k} className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={p[k as 'is_minor']} onChange={(e) => setP({ ...p, [k]: e.target.checked })} />{l}</label>))}
        <TextField label="Reason for the change (required, saved in the audit log)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        <Button onClick={save} disabled={busy} className="w-fit">{busy ? 'Saving…' : 'Save changes'}</Button></div>)}
    </GlassCard>
  );
}
