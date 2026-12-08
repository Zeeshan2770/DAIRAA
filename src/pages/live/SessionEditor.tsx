import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { classProvider, validateExternalLink, type MeetingProvider, type PlatformKind } from '@/lib/meetingUrl';
import MeetingLinksEditor, { draftsToPayload, newDraft, validateDrafts, type LinkDraft } from './MeetingLinksEditor';
import { Banner, Button, GlassCard, SelectField, TextField } from '@/ui/primitives';

type Prog = { id: string; name: string };
const PROVIDER_NAME: Record<MeetingProvider, string> = { zoom: 'Zoom', google_meet: 'Google Meet', teams: 'Microsoft Teams' };
const toLocalInput = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export default function SessionEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { profile } = useAuth();
  const editing = Boolean(id);
  const [f, setF] = useState({ title: '', description: '', instructor_name: '', programme_id: '', cohort: '', provider: 'zoom' as MeetingProvider, when: '', duration: 60, capacity: '', requires_registration: true, visibility: 'programme', instructions: '', materialTitle: '', materialUrl: '' });
  const [err, setErr] = useState('');
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<LinkDraft[]>(() => [newDraft({ is_primary: true })]);
  const [linkErr, setLinkErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const progs = useAsync(async () => unwrap(await supabase.from('programmes').select('id,name').eq('is_active', true).order('name')) as Prog[], []);
  const existing = useAsync(async () => {
    if (!id) return null;
    const s = unwrap(await supabase.from('live_sessions').select('*').eq('id', id).maybeSingle());
    const ml = unwrap(await supabase.from('live_session_meeting_links').select('id,platform_kind,platform_name,meeting_url,display_label,access_instructions,is_primary,display_order').eq('session_id', id).order('display_order')) as { id: string; platform_kind: PlatformKind; platform_name: string; meeting_url: string; display_label: string | null; access_instructions: string | null; is_primary: boolean }[];
    // A class saved before multiple links existed has only the old single link.
    let drafts: LinkDraft[] = ml.map((l) => newDraft({ id: l.id, platform_kind: l.platform_kind, platform_name: l.platform_name, meeting_url: l.meeting_url, display_label: l.display_label ?? '', access_instructions: l.access_instructions ?? '', is_primary: l.is_primary }));
    if (!drafts.length) { const l = await supabase.from('live_session_links').select('meeting_url').eq('session_id', id).maybeSingle(); if (l.data?.meeting_url) drafts = [newDraft({ platform_kind: (s as unknown as { provider: MeetingProvider }).provider, platform_name: PROVIDER_NAME[(s as unknown as { provider: MeetingProvider }).provider], meeting_url: l.data.meeting_url as string, is_primary: true })]; }
    return { s, drafts };
  }, [id]);
  useEffect(() => {
    const e = existing.data; if (!e?.s) return; const s = e.s as Record<string, any>;
    setF((p) => ({ ...p, title: s.title, description: s.description ?? '', instructor_name: s.instructor_name ?? '', programme_id: s.programme_id ?? '', cohort: s.cohort ?? '', provider: s.provider,
      when: toLocalInput(s.scheduled_at), duration: s.duration_minutes, capacity: s.capacity ? String(s.capacity) : '', requires_registration: s.requires_registration, visibility: s.visibility, instructions: s.instructions ?? '' }));
    if (e.drafts.length) setLinks(e.drafts);
  }, [existing.data]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (f.title.trim().length < 3) fe.title = 'Give the session a title.';
    if (!f.when) fe.when = 'Choose a date and start time.';
    if (!f.programme_id && profile?.role !== 'admin') fe.programme_id = 'Select a programme.';
    const le2 = validateDrafts(links);
    setLinkErr(le2);
    if (links.length === 0) fe.links = 'Add at least one meeting link.';
    if (Object.keys(le2).length) fe.links = 'Fix the highlighted meeting links.';
    if (f.materialUrl && !validateExternalLink(f.materialUrl).ok) fe.materialUrl = 'Enter a valid link.';
    setFieldErr(fe);
    if (Object.keys(fe).length) return;
    setSaving(true); setErr('');
    try {
      const row = {
        title: f.title.trim(), description: f.description.trim() || null, instructor_name: f.instructor_name.trim() || null, programme_id: f.programme_id || null, cohort: f.cohort.trim() || null,
        provider: classProvider(draftsToPayload(links).map((l, i) => ({ platform_kind: l.platform_kind as PlatformKind, is_primary: links[i].is_primary })), f.provider), scheduled_at: new Date(f.when).toISOString(), duration_minutes: Number(f.duration), capacity: f.capacity ? Number(f.capacity) : null,
        requires_registration: f.requires_registration, visibility: f.visibility, instructions: f.instructions.trim() || null,
      };
      let sid = id;
      if (editing) { const { error } = await supabase.from('live_sessions').update(row).eq('id', id!); if (error) throw error; }
      else { const { data, error } = await supabase.from('live_sessions').insert({ ...row, created_by: profile!.id, status: 'draft' }).select('id').single(); if (error) throw error; sid = data.id; }
      // Links live in their own staff-only table and are released one at a time, only to people allowed to join.
      const { error: le } = await supabase.rpc('set_session_meeting_links', { s: sid!, links: draftsToPayload(links) });
      if (le) throw le;
      if (f.materialTitle.trim() && f.materialUrl) {
        const m = validateExternalLink(f.materialUrl);
        if (m.ok) await supabase.from('live_session_materials').insert({ session_id: sid!, title: f.materialTitle.trim(), url: m.url });
      }
      nav(`/app/live/${sid}`, { replace: true });
    } catch (ex) { setErr(ex instanceof Error ? ex.message : (ex as { message?: string }).message ?? 'Could not save the session.'); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-3xl gap-5" noValidate>
      <div><h1 className="text-3xl">{editing ? 'Edit session' : 'New live session'}</h1><p className="text-sm text-[var(--muted)]">Sessions are saved as drafts. Publish from the session page when ready.</p></div>
      {err && <Banner kind="error">{err}</Banner>}
      <GlassCard strong className="grid gap-4 p-5 sm:p-6">
        <TextField label="Session title" value={f.title} onChange={(e) => set('title', e.target.value)} error={fieldErr.title} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="desc">Description</label><textarea id="desc" rows={3} className="field" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Instructor / host name" value={f.instructor_name} onChange={(e) => set('instructor_name', e.target.value)} />
          <SelectField label="Programme" value={f.programme_id} onChange={(e) => set('programme_id', e.target.value)} placeholder={profile?.role === 'admin' ? 'No programme' : 'Select programme'} options={(progs.data ?? []).map((p) => ({ value: p.id, label: p.name }))} error={fieldErr.programme_id} />
          <TextField label="Cohort (optional)" value={f.cohort} onChange={(e) => set('cohort', e.target.value)} />
          <SelectField label="Visibility" value={f.visibility} onChange={(e) => set('visibility', e.target.value)} options={[{ value: 'programme', label: 'Programme members' }, { value: 'invited', label: 'Registered participants only' }, { value: 'public_members', label: 'All signed-in members' }]} />
        </div>
      </GlassCard>
      <GlassCard strong className="grid gap-4 p-5 sm:p-6">
        <MeetingLinksEditor rows={links} onChange={setLinks} errors={linkErr} />
        {fieldErr.links && <p role="alert" className="text-sm font-medium text-[#8A2530]">{fieldErr.links}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Date and start time" type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} error={fieldErr.when} />
          <TextField label="Duration (minutes)" type="number" min={5} max={600} value={f.duration} onChange={(e) => set('duration', Number(e.target.value))} />
          <TextField label="Capacity (optional)" type="number" min={1} value={f.capacity} onChange={(e) => set('capacity', e.target.value)} />
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={f.requires_registration} onChange={(e) => set('requires_registration', e.target.checked)} />Participants must register before joining</label>
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor="ins">Instructions for participants</label><textarea id="ins" rows={3} className="field" value={f.instructions} onChange={(e) => set('instructions', e.target.value)} /></div>
      </GlassCard>
      {!editing && <GlassCard strong className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <TextField label="Supporting material title (optional)" value={f.materialTitle} onChange={(e) => set('materialTitle', e.target.value)} />
        <TextField label="Material link" type="url" value={f.materialUrl} onChange={(e) => set('materialUrl', e.target.value)} error={fieldErr.materialUrl} />
      </GlassCard>}
      <div className="flex gap-3"><Button variant="ghost" type="button" onClick={() => nav(-1)}>Cancel</Button><Button type="submit" loading={saving} className="flex-1">{editing ? 'Save changes' : 'Save draft'}</Button></div>
    </form>
  );
}
