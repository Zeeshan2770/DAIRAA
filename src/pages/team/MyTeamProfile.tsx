import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { validateTeamPhotoFile, TEAM_PHOTO_MIN_SIDE } from '@/lib/teamPhoto';
import { PHOTO_BUCKET } from '@/lib/profilePhoto';
import { PhotoCropper } from '@/ui/PhotoCropper';
import { confirmDialog } from '@/ui/enterprise';
import { Banner, Button, GlassCard, Skeleton, TextField } from '@/ui/primitives';

type TLink = { label: string; url: string };
type Req = { id: string; status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; review_note: string | null; full_name: string; designation_ids: string[]; group_id: string | null; department_ids: string[]; message: string | null; responsibilities: string; bio: string; links: TLink[]; photo_path: string | null; photo_alt: string | null; created_at: string; reviewed_at: string | null };
type Opt = { id: string; name: string; description?: string };
type Options = { designations: (Opt & { category: string })[]; groups: Opt[]; departments: Opt[] };
const CATS: { key: string; label: string; note?: string }[] = [
  { key: 'executive', label: 'Executive titles', note: 'The administrator confirms these.' },
  { key: 'directorate', label: 'Director titles', note: 'The administrator confirms these.' },
  { key: 'team', label: 'Team titles' },
  { key: 'other', label: 'Other titles' },
];
type Card = { full_name: string; bio: string; responsibilities: string; links: TLink[]; photo_path: string | null; photo_alt: string | null; is_visible: boolean };
type Mine = { request: Req | null; card: Card | null; default_name: string | null; profile?: { full_name: string; headline: string; bio: string; links: TLink[] } };
type Msg = { kind: 'error' | 'success' | 'info'; text: string } | null;
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const LINK_OK = /^https:\/\/[^\s<>"']{4,255}$/;

/** A coordinator asks to be listed on the public Our team page. Nothing is shown until an administrator accepts. */
export default function MyTeamProfile() {
  const { profile } = useAuth();
  const uid = profile?.id ?? '';
  const d = useAsync(async () => {
    const [m, o] = await Promise.all([supabase.rpc('my_team_profile'), supabase.rpc('team_request_options')]);
    return { mine: unwrap(m) as Mine, options: unwrap(o) as Options };
  }, []);
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const [name, setName] = useState(''); const [desIds, setDesIds] = useState<string[]>([]); const [grp, setGrp] = useState(''); const [depIds, setDepIds] = useState<string[]>([]); const [note, setNote] = useState(''); const [resp, setResp] = useState(''); const [bio, setBio] = useState('');
  const [links, setLinks] = useState<TLink[]>([]); const [alt, setAlt] = useState(''); const [consent, setConsent] = useState(false); const [adult, setAdult] = useState(false);
  const [file, setFile] = useState<File | null>(null); const [blob, setBlob] = useState<string | null>(null); const [cropSrc, setCropSrc] = useState<File | null>(null);

  const mine = d.data?.mine; const req = mine?.request ?? null; const card = mine?.card ?? null;
  // what to pre-fill: the pending request, else the last decided one, else the current team card, else the account name
  useEffect(() => {
    if (!mine) return;
    const src = req ?? card; const pr = mine.profile;
    // first choice: what was already sent or published; otherwise start from the person's DAIRA profile
    setName(src?.full_name ?? pr?.full_name ?? mine.default_name ?? ''); setResp(src?.responsibilities ?? pr?.headline ?? ''); setBio(src?.bio ?? pr?.bio ?? ''); setLinks(src?.links ?? pr?.links ?? []); setAlt(src?.photo_alt ?? '');
    setDesIds(req?.designation_ids ?? []); setGrp(req?.group_id ?? ''); setDepIds(req?.department_ids ?? []); setNote(req?.message ?? ''); setConsent(false); setAdult(false); setFile(null); setBlob(null); setCropSrc(null);
    // no team photo yet: start from the DAIRA profile photo so there is nothing to upload by hand
    if (!src?.photo_path) void loadProfilePhoto(true, src?.full_name ?? pr?.full_name ?? mine.default_name ?? '');
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps

  const ownPhoto = (p: string | null | undefined) => (p && p.startsWith(`${uid}/`) ? p : null);
  const keepPath = ownPhoto(req?.photo_path) ?? ownPhoto(card?.photo_path) ?? null;
  const hasPhoto = !!file || !!(req?.photo_path ?? card?.photo_path);

  const toggle = (list: string[], set: (l: string[]) => void, id: string, max: number) => set(list.includes(id) ? list.filter((x) => x !== id) : list.length >= max ? list : [...list, id]);

  /** Copies the person's DAIRA profile photo into the form. `auto` stays silent if there is none or it cannot be used. */
  async function loadProfilePhoto(auto: boolean, who?: string) {
    const path = profile?.avatar_path; if (!path) return;
    const fail = (t: string) => { if (!auto) setMsg({ kind: 'error', text: t }); };
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).download(path);
    if (error || !data) return fail('Your profile photo could not be loaded. You can upload one instead.');
    const type = data.type || (path.endsWith('.webp') ? 'image/webp' : path.endsWith('.png') ? 'image/png' : 'image/jpeg');
    const f = new File([data], `photo.${type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg'}`, { type });
    const bad = await validateTeamPhotoFile(f);
    if (bad) return fail(bad);
    setMsg(null); setCropSrc(null); setFile(f); setBlob(URL.createObjectURL(f));
    const nm = (who ?? name).trim(); setAlt((a) => a || (nm ? `Photo of ${nm}` : ''));
  }

  async function pickPhoto(input: File | undefined) {
    if (!input) { setFile(null); setBlob(null); setCropSrc(null); return; }
    const bad = await validateTeamPhotoFile(input);
    if (bad) { setMsg({ kind: 'error', text: bad }); setFile(null); setBlob(null); setCropSrc(null); const el = document.getElementById('tp-photo') as HTMLInputElement | null; if (el) el.value = ''; return; }
    setMsg(null); setCropSrc(input);
  }

  async function send() {
    setMsg(null);
    if (name.trim().length < 2) return setMsg({ kind: 'error', text: 'Enter your name.' });
    const bad = links.find((l) => (l.label.trim() || l.url.trim()) && (!l.label.trim() || !LINK_OK.test(l.url.trim())));
    if (bad) return setMsg({ kind: 'error', text: 'Each link needs a label and a full https:// address.' });
    if (hasPhoto && alt.trim().length < 5) return setMsg({ kind: 'error', text: 'Describe your photo for people using screen readers (a few words).' });
    if (!consent || !adult) return setMsg({ kind: 'error', text: 'Please tick both boxes at the bottom.' });
    setBusy(true);
    let uploaded: string | null = null;
    try {
      let photo = keepPath ?? '';
      if (file) {
        const path = `${uid}/${Date.now()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
        const up = await supabase.storage.from('team-photos').upload(path, file, { contentType: file.type }); if (up.error) throw up.error;
        uploaded = path; photo = path;
      }
      unwrap(await supabase.rpc('submit_team_profile', { p: { full_name: name.trim(), designation_ids: desIds, group_id: grp || null, department_ids: depIds, message: note.trim(), responsibilities: resp.trim(), bio: bio.trim(), links: links.filter((l) => l.label.trim() && l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })), photo_path: photo, photo_alt: alt.trim(), consent, adult } }));
      // a replaced photo that was only ever part of an unreviewed request is no longer needed
      if (uploaded && req?.status === 'pending' && ownPhoto(req.photo_path) && req.photo_path !== uploaded && req.photo_path !== card?.photo_path) await supabase.storage.from('team-photos').remove([req.photo_path!]);
      setMsg({ kind: 'success', text: 'Sent. An administrator will review it. Nothing appears on the website until it is accepted.' });
      await d.reload();
    } catch (e) {
      if (uploaded) await supabase.storage.from('team-photos').remove([uploaded]);
      setMsg({ kind: 'error', text: err(e) });
    } finally { setBusy(false); }
  }

  async function withdraw() {
    if (!req || !await confirmDialog('Withdraw this request? You can send a new one at any time.', { title: 'Withdraw request', confirmLabel: 'Withdraw', cancelLabel: 'Keep it', danger: true })) return;
    setBusy(true); setMsg(null);
    try {
      const r = unwrap(await supabase.rpc('withdraw_team_profile', { p_id: req.id })) as { delete_path?: string | null };
      if (r.delete_path && ownPhoto(r.delete_path)) await supabase.storage.from('team-photos').remove([r.delete_path]);
      setMsg({ kind: 'info', text: 'Request withdrawn.' }); await d.reload();
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }

  if (d.loading && !d.data) return <div className="mx-auto max-w-3xl p-4 sm:p-6"><Skeleton className="h-64" /></div>;
  if (d.error || !mine) return <div className="mx-auto max-w-3xl p-4 sm:p-6"><Banner kind="error">{d.error || 'This page is for active members aged 18 or over. If you are one, run migration 0045 first.'}</Banner></div>;

  const status = req?.status;
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div><h1 className="t-admin-title text-[var(--heading)]">My team profile</h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Ask to be shown on the public <strong>Our team</strong> page. An administrator reviews every request, and nothing appears on the website until it is accepted. Your e-mail and account details are never shown.</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {status === 'pending' && <Banner kind="info">Your request is waiting for review. You can still change it below and send it again.</Banner>}
      {status === 'rejected' && <Banner kind="error">Your last request was not accepted{req?.review_note ? `: ${req.review_note}` : '.'} You can change it and send it again.</Banner>}
      {!req && !card && (mine.profile?.bio || mine.profile?.headline || mine.profile?.links.length) ? <Banner kind="info">We filled this in from your DAIRA profile{profile?.avatar_path ? ', including your photo' : ''}. Check it and change anything you like.{profile?.avatar_path ? '' : <> Add a photo of at least {TEAM_PHOTO_MIN_SIDE} × {TEAM_PHOTO_MIN_SIDE} pixels.</>}</Banner> : null}
      {card && <Banner kind="success">{card.is_visible ? 'You have a team card. Sending a new request asks an administrator to update your details; your titles, group and departments stay as the administrator set them.' : 'You have a team card that is not shown at the moment.'}</Banner>}
      <GlassCard className="grid gap-4 p-4 sm:p-5">
        <TextField label="Name as it should appear" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        <fieldset className="grid gap-3">
          <legend className="mb-1 text-sm font-medium">The role you are applying for <span className="font-normal text-[var(--muted)]">(choose up to 3, the first is your main title; {desIds.length}/3)</span></legend>
          {CATS.map((c) => { const list = (d.data?.options.designations ?? []).filter((x) => x.category === c.key); if (!list.length) return null; return (
            <div key={c.key}><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{c.label}{c.note ? <span className="ml-2 font-normal normal-case tracking-normal">{c.note}</span> : null}</div>
              <div className="grid gap-1 sm:grid-cols-2">{list.map((o) => { const on = desIds.includes(o.id); return (
                <label key={o.id} className="flex min-h-[44px] items-start gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm" title={o.description || undefined}>
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={on} disabled={!on && desIds.length >= 3} onChange={() => toggle(desIds, setDesIds, o.id, 3)} />
                  <span>{o.name}{on && desIds[0] === o.id ? <span className="ml-1 text-xs text-[var(--muted)]">(main)</span> : null}</span></label>); })}</div></div>); })}
        </fieldset>
        <div><label htmlFor="tp-group" className="mb-1 block text-sm font-medium">Group on the team page <span className="font-normal text-[var(--muted)]">(optional)</span></label>
          <select id="tp-group" className="field" value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">No preference</option>{(d.data?.options.groups ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">Departments <span className="font-normal text-[var(--muted)]">(optional, up to 3; {depIds.length}/3)</span></legend>
          <div className="grid gap-1 sm:grid-cols-2">{(d.data?.options.departments ?? []).map((o) => { const on = depIds.includes(o.id); return (
            <label key={o.id} className="flex min-h-[44px] items-start gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm" title={o.description || undefined}>
              <input type="checkbox" className="mt-1 h-4 w-4" checked={on} disabled={!on && depIds.length >= 3} onChange={() => toggle(depIds, setDepIds, o.id, 3)} /><span>{o.name}</span></label>); })}</div>
        </fieldset>
        <TextField label="Note for the administrator (optional)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} hint="Anything that helps with the review, for example why this role fits you." />
        <TextField label="What you do at DAIRA (one line)" value={resp} maxLength={300} onChange={(e) => setResp(e.target.value)} hint="Up to 300 characters, for example: Coordinates mentor onboarding and live classes." />
        <div><label htmlFor="tp-bio" className="mb-1 block text-sm font-medium">Short bio <span className="font-normal text-[var(--muted)]">({bio.length}/800)</span></label>
          <textarea id="tp-bio" className="field min-h-[120px]" maxLength={800} value={bio} onChange={(e) => setBio(e.target.value)} /></div>
        <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Links (up to 4, optional)</legend>
          {links.map((l, i) => <div key={i} className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_auto]">
            <TextField label="Label" value={l.label} maxLength={30} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <TextField label="Address" value={l.url} placeholder="https://" onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <button type="button" className="mt-6 grid h-11 w-11 place-items-center rounded-lg hover:bg-black/5" onClick={() => setLinks(links.filter((_, j) => j !== i))} aria-label={`Remove link ${i + 1}`}><X className="h-4 w-4" aria-hidden /></button></div>)}
          {links.length < 4 && <div><Button variant="ghost" onClick={() => setLinks([...links, { label: 'LinkedIn', url: '' }])}><Plus className="h-4 w-4" aria-hidden />Add link</Button></div>}
        </fieldset>
        <div className="grid gap-3">
          <div><label htmlFor="tp-photo" className="mb-1 block text-sm font-medium">Photo (PNG, JPEG or WebP, at least {TEAM_PHOTO_MIN_SIDE} × {TEAM_PHOTO_MIN_SIDE} px, up to 5 MB)</label>
            <input id="tp-photo" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
            {!file && (req?.photo_path ?? card?.photo_path) && <p className="mt-1 text-xs text-[var(--muted)]">Your current photo stays unless you choose a new one.</p>}
            {profile?.avatar_path && !file && <div className="mt-2"><Button variant="ghost" onClick={() => void loadProfilePhoto(false)}>Use my DAIRA profile photo</Button></div>}
            {blob && <img src={blob} alt="Your new photo, as it will be cropped" width={96} height={96} className="mt-2 h-24 w-24 rounded-full object-cover" />}</div>
          {cropSrc && <PhotoCropper file={cropSrc} minSide={TEAM_PHOTO_MIN_SIDE} onDone={(c) => { setFile(c); setBlob(URL.createObjectURL(c)); setCropSrc(null); }} onCancel={() => { setCropSrc(null); const el = document.getElementById('tp-photo') as HTMLInputElement | null; if (el) el.value = ''; }} />}
          <TextField label="Photo description (for screen readers)" value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} hint={hasPhoto ? 'Required with a photo, for example “Aisha smiling, wearing a blue shirt”.' : 'Needed once you add a photo.'} />
        </div>
        <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to my name, photo, title, bio and links being shown publicly on the DAIRA website.</label>
        <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I am 18 or older.</label>
        <div className="flex flex-wrap gap-2"><Button onClick={() => void send()} loading={busy}>{status === 'pending' ? 'Update my request' : card ? 'Ask for my card to be updated' : 'Send for review'}</Button>
          {status === 'pending' && <Button variant="ghost" onClick={() => void withdraw()} disabled={busy}>Withdraw request</Button>}</div>
      </GlassCard>
    </div>
  );
}
