import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { AREAS, COUNTRIES, INTERESTS, LANGS, LEVELS, OPPS } from '@/lib/options';
import { saveTheme, type Theme } from '@/lib/theme';
import { useMotion } from '@/ui/motion';
import { LINK_PLATFORMS, MAX_LINKS, checkLink, platformLabel, profileCompleteness, type LinkPlatform } from '@/lib/profileLinks';
import { removeProfilePhoto, uploadProfilePhoto, useProfilePhoto } from '@/lib/profilePhoto';
import { Avatar } from '@/dashboards/ui';
import { MemberCardView } from '@/pages/members/MemberCard';
import { PhotoCropper } from '@/ui/PhotoCropper';
import { Banner, Button, Chips, GlassCard, SelectField, TextField, cx } from '@/ui/primitives';

export default function Profile() {
  const { profile, refreshProfile } = useAuth();
  const { prefs, setPrefs, systemReduced } = useMotion();
  const [f, setF] = useState(() => ({ headline: '', bio: '', city: '', skills: [] as string[], profile_visibility: 'private' as 'private' | 'members', full_name: '', country: '', education_level: '', institution: '', academic_interests: [] as string[], areas_of_interest: [] as string[], opportunity_preferences: [] as string[], preferred_language: 'en', show_online_status: true }));
  const [theme, setTheme] = useState<Theme>(() => { try { return (localStorage.getItem('daira.theme') as Theme) || 'light'; } catch { return 'light'; } });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!profile) return;
    setF({ headline: profile.headline ?? '', bio: profile.bio ?? '', city: profile.city ?? '', skills: profile.skills ?? [], profile_visibility: profile.profile_visibility ?? 'private', full_name: profile.full_name, country: profile.country ?? '', education_level: profile.education_level ?? '', institution: profile.institution ?? '', academic_interests: profile.academic_interests, areas_of_interest: profile.areas_of_interest,
      opportunity_preferences: profile.opportunity_preferences, preferred_language: profile.preferred_language, show_online_status: profile.show_online_status });
  }, [profile]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const [links, setLinks] = useState<{ id: string; platform: LinkPlatform; url: string }[]>([]);
  const [newLink, setNewLink] = useState<{ platform: LinkPlatform; url: string }>({ platform: 'linkedin', url: '' });
  const [linkErr, setLinkErr] = useState('');
  const [photoMsg, setPhotoMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [skillText, setSkillText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const photoUrl = useProfilePhoto(profile?.avatar_path);
  const minor = !!profile?.is_minor;
  useEffect(() => {
    if (!profile || minor) return;
    void supabase.from('profile_links').select('id,platform,url').eq('user_id', profile.id).order('display_order').order('created_at').then(({ data }) => setLinks((data ?? []) as typeof links));
  }, [profile?.id, minor]); // eslint-disable-line react-hooks/exhaustive-deps

  const [cropFile, setCropFile] = useState<File | null>(null);
  function pickPhoto(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setPhotoMsg({ kind: 'error', text: 'Choose a PNG, JPG or WebP picture.' });
    if (file.size > 12 * 1024 * 1024) return setPhotoMsg({ kind: 'error', text: 'That picture is too large. Choose one under 12 MB.' });
    setPhotoMsg(null); setCropFile(file);
  }
  async function onPhoto(file: File | undefined) {
    if (!file || !profile) return;
    setCropFile(null); setPhotoBusy(true); setPhotoMsg(null);
    try { await uploadProfilePhoto(profile.id, file, profile.avatar_path); await refreshProfile(); setPhotoMsg({ kind: 'success', text: 'Photo updated.' }); }
    catch (e) { setPhotoMsg({ kind: 'error', text: e instanceof Error ? e.message : 'The photo could not be updated.' }); }
    setPhotoBusy(false); if (fileRef.current) fileRef.current.value = '';
  }
  async function onRemovePhoto() {
    if (!profile?.avatar_path) return;
    setPhotoBusy(true); setPhotoMsg(null);
    try { await removeProfilePhoto(profile.id, profile.avatar_path); await refreshProfile(); setPhotoMsg({ kind: 'success', text: 'Photo removed.' }); }
    catch (e) { setPhotoMsg({ kind: 'error', text: e instanceof Error ? e.message : 'The photo could not be removed.' }); }
    setPhotoBusy(false);
  }
  async function addLink() {
    setLinkErr('');
    if (links.length >= MAX_LINKS) return setLinkErr(`You can add up to ${MAX_LINKS} links.`);
    const r = checkLink(newLink.platform, newLink.url);
    if (!r.ok) return setLinkErr(r.error);
    if (links.some((l) => l.url.toLowerCase() === r.url.toLowerCase())) return setLinkErr('You already added that link.');
    const { data, error } = await supabase.from('profile_links').insert({ user_id: profile!.id, platform: newLink.platform, url: r.url, display_order: links.length + 1 }).select('id,platform,url').single();
    if (error || !data) return setLinkErr('That link could not be saved. Check the address and try again.');
    setLinks((l) => [...l, data as (typeof links)[number]]); setNewLink({ ...newLink, url: '' });
  }
  async function removeLink(id: string) {
    const { error } = await supabase.from('profile_links').delete().eq('id', id);
    if (error) return setLinkErr('That link could not be removed. Please try again.');
    setLinks((l) => l.filter((x) => x.id !== id));
  }
  function addSkills() {
    const parts = skillText.split(',').map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...f.skills]; for (const x of parts) if (x.length <= 30 && next.length < 10 && !next.some((y) => y.toLowerCase() === x.toLowerCase())) next.push(x);
    set('skills', next); setSkillText('');
  }
  const done = profileCompleteness({ full_name: f.full_name, photo: !!profile?.avatar_path, headline: f.headline, bio: f.bio, city: f.city, country: f.country, institution: f.institution, skills: f.skills.length, links: links.length, isMinor: minor });

  async function save(e: FormEvent) {
    e.preventDefault();
    if (f.full_name.trim().length < 2) return setMsg({ kind: 'error', text: 'Enter your name.' });
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ ...f, profile_visibility: minor ? 'private' : f.profile_visibility, full_name: f.full_name.trim(), country: f.country || null, headline: f.headline.trim() || null, bio: f.bio.trim() || null, city: f.city.trim() || null, education_level: f.education_level || null, institution: f.institution.trim() || null }).eq('id', profile!.id);
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: 'Could not save your changes. Please try again.' });
    await refreshProfile(); setMsg({ kind: 'success', text: 'Profile saved.' });
  }

  return (
    <form onSubmit={save} className="mx-auto grid max-w-3xl gap-5">
      <div><h1 className="text-3xl">Your profile</h1><p className="text-sm capitalize text-[var(--muted)]">{profile?.role} account · changing your role or status is only possible for administrators</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard strong className="grid gap-3 p-5 sm:p-6" aria-label="Profile completeness">
        <div className="flex items-center justify-between gap-3"><h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Profile strength</h2><span className="text-sm font-semibold">{done.percent}%</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-2)]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={done.percent} aria-label="Profile strength"><div className="h-full rounded-full bg-forest transition-all" style={{ width: `${done.percent}%` }} /></div>
        {done.done < done.total && <p className="text-xs text-[var(--muted)]">Next: {done.items.filter((i) => !i.done).slice(0, 3).map((i) => i.label.toLowerCase()).join(' · ')}</p>}
      </GlassCard>
      <GlassCard strong className="grid gap-4 p-5 sm:p-6">
        <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Photo</h2>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={f.full_name || profile?.full_name || '?'} src={photoUrl ?? profile?.avatar_url} size={96} />
          <div className="grid gap-2">
            <input ref={fileRef} id="photo-file" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
            <div className="flex flex-wrap gap-2">
              <label htmlFor="photo-file" className={cx('inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[var(--line)] px-4 text-sm font-medium hover:bg-black/5 focus-within:ring-2', photoBusy && 'pointer-events-none opacity-60')}>{profile?.avatar_path ? 'Change photo' : 'Upload photo'}</label>
              {profile?.avatar_path && <Button type="button" variant="ghost" onClick={() => void onRemovePhoto()} disabled={photoBusy}>Remove</Button>}
            </div>
            <p className="text-xs text-[var(--muted)]">PNG, JPG or WebP. You choose the square crop, and it is resized here before upload. Camera details such as location are not kept.</p>
          </div>
        </div>
        {cropFile && <PhotoCropper file={cropFile} onDone={(f) => void onPhoto(f)} onCancel={() => setCropFile(null)} />}
        {photoMsg && <Banner kind={photoMsg.kind}>{photoMsg.text}</Banner>}
      </GlassCard>
      <GlassCard strong className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <TextField className="sm:col-span-2" label="Full name" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} />
        <TextField className="sm:col-span-2" label="Headline" maxLength={120} placeholder="For example: Grade 12 student interested in medicine" value={f.headline} onChange={(e) => set('headline', e.target.value)} hint={`${f.headline.length}/120`} />
        <div className="sm:col-span-2">
          <label htmlFor="pf-bio" className="mb-1.5 block text-sm font-medium">Bio</label>
          <textarea id="pf-bio" className="field min-h-[120px]" maxLength={600} value={f.bio} onChange={(e) => set('bio', e.target.value)} aria-describedby="pf-bio-n" placeholder="A few sentences about you, what you study or do, and what you want to achieve." />
          <p id="pf-bio-n" className="mt-1 text-xs text-[var(--muted)]">{f.bio.length}/600</p>
        </div>
        <TextField label="City" maxLength={80} value={f.city} onChange={(e) => set('city', e.target.value)} />
        <div className="sm:col-span-2">
          <label htmlFor="pf-skill" className="mb-1.5 block text-sm font-medium">Skills <span className="font-normal text-[var(--muted)]">(up to 10)</span></label>
          <div className="flex gap-2"><input id="pf-skill" className="field" maxLength={60} value={skillText} onChange={(e) => setSkillText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkills(); } }} placeholder="Type a skill, then press Add (commas work too)" /><Button type="button" variant="ghost" onClick={addSkills}>Add</Button></div>
          {f.skills.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{f.skills.map((k) => <li key={k} className="flex items-center gap-1 rounded-full bg-[var(--bg-2)] py-1 pl-3 pr-1 text-xs font-medium">{k}<button type="button" aria-label={`Remove skill ${k}`} onClick={() => set('skills', f.skills.filter((x) => x !== k))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10">×</button></li>)}</ul>}
        </div>
        <SelectField label="Country" value={f.country} onChange={(e) => set('country', e.target.value)} placeholder="Select country" options={COUNTRIES.map((c) => ({ value: c, label: c }))} />
        <SelectField label="Education level" value={f.education_level} onChange={(e) => set('education_level', e.target.value)} placeholder="Select level" options={LEVELS.map((c) => ({ value: c, label: c }))} />
        <TextField className="sm:col-span-2" label="Institution" value={f.institution} onChange={(e) => set('institution', e.target.value)} />
        <div className="sm:col-span-2"><Chips label="Academic interests" options={INTERESTS} value={f.academic_interests} onChange={(v) => set('academic_interests', v)} /></div>
        <div className="sm:col-span-2"><Chips label="What you are looking for" options={AREAS} value={f.areas_of_interest} onChange={(v) => set('areas_of_interest', v)} /></div>
        <div className="sm:col-span-2"><Chips label="Opportunity preferences" options={OPPS} value={f.opportunity_preferences} onChange={(v) => set('opportunity_preferences', v)} /></div>
        <SelectField label="Preferred language" value={f.preferred_language} onChange={(e) => set('preferred_language', e.target.value)} options={LANGS} />
        <label className="flex min-h-[44px] items-center gap-2 self-end text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={f.show_online_status} onChange={(e) => set('show_online_status', e.target.checked)} />Show when I am online in chats</label>
      </GlassCard>
      <GlassCard className="grid gap-3 p-5 sm:p-6">
        <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Social links</h2>
        {minor ? <p className="text-sm text-[var(--muted)]">To keep younger members safe, social links are not available on accounts for people under 18.</p> : (<>
          {links.length > 0 && <ul className="grid gap-2">{links.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2 text-sm"><span className="min-w-0"><span className="font-medium">{platformLabel(l.platform)}</span><span className="block truncate text-xs text-[var(--muted)]">{l.url}</span></span><Button type="button" variant="ghost" onClick={() => void removeLink(l.id)} aria-label={`Remove ${platformLabel(l.platform)} link`}>Remove</Button></li>)}</ul>}
          {links.length < MAX_LINKS && (
            <div className="grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-end">
              <SelectField label="Network" value={newLink.platform} onChange={(e) => setNewLink({ ...newLink, platform: e.target.value as LinkPlatform })} options={LINK_PLATFORMS.map((p) => ({ value: p.value, label: p.label }))} />
              <TextField label="Address" inputMode="url" placeholder={LINK_PLATFORMS.find((p) => p.value === newLink.platform)!.example} value={newLink.url} onChange={(e) => setNewLink({ ...newLink, url: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addLink(); } }} />
              <Button type="button" variant="ghost" onClick={() => void addLink()}>Add link</Button>
            </div>
          )}
          {linkErr && <p role="alert" className="text-sm text-[#8A1F2B]">{linkErr}</p>}
          <p className="text-xs text-[var(--muted)]">Up to {MAX_LINKS} links. Only the real address of each network is accepted.</p>
        </>)}
      </GlassCard>
      <GlassCard className="grid gap-3 p-5 sm:p-6">
        <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Who can see your profile</h2>
        {minor ? <p className="text-sm text-[var(--muted)]">Your profile is private. Because your account is for someone under 18, it is never shown to other members.</p> : (
          <div role="radiogroup" aria-label="Profile visibility" className="grid gap-2">
            {([['private', 'Private', 'Only you and DAIRA staff can see it.'], ['members', 'Signed-in members', 'Other signed-in DAIRA members can see your photo, name, headline, bio, city, school, skills and links. Never your email or phone.']] as const).map(([v, t, d]) => (
              <label key={v} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] p-3 text-sm has-[:checked]:border-forest"><input type="radio" name="vis" className="mt-1 h-4 w-4 accent-[#2058A5]" checked={f.profile_visibility === v} onChange={() => set('profile_visibility', v)} /><span><span className="font-medium">{t}</span><span className="block text-xs text-[var(--muted)]">{d}</span></span></label>
            ))}
          </div>
        )}
        {profile && <Link to={`/app/members/${profile.id}`} className="w-fit text-sm font-medium text-forest hover:underline">See how others see your profile →</Link>}
      </GlassCard>
      {profile && <section aria-label="Preview" className="grid gap-2"><h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Preview</h2>
        <MemberCardView photoUrl={photoUrl ?? profile.avatar_url} card={{ id: profile.id, full_name: f.full_name, role: profile.role, headline: f.headline.trim() || null, bio: f.bio.trim() || null, city: f.city.trim() || null, country: f.country || null, institution: f.institution.trim() || null, skills: f.skills, photo_path: profile.avatar_path, visibility: f.profile_visibility, links: minor ? [] : links }} /></section>}
      <GlassCard className="grid gap-3 p-5">
        <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Appearance</h2>
        <div className="glass-solid flex w-fit rounded-xl p-1" role="radiogroup" aria-label="Theme">
          {(['light', 'dark', 'system'] as Theme[]).map((t) => <button type="button" key={t} role="radio" aria-checked={theme === t} onClick={() => { setTheme(t); void saveTheme(profile!.id, t); }} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium capitalize', theme === t && 'bg-forest text-ivory')}>{t}</button>)}
        </div>
        <h3 className="mt-2 text-sm font-semibold">Motion</h3>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={prefs.animations && !systemReduced} disabled={systemReduced} onChange={(e) => setPrefs({ animations: e.target.checked })} />Use animations</label>
        {systemReduced && <p className="text-xs text-[var(--muted)]">Your device is set to reduce motion, so animations stay off.</p>}
        <div className="flex flex-wrap items-center gap-3"><span id="mo-intensity" className="w-24 text-sm">Intensity</span><div className="glass-solid flex w-fit rounded-xl p-1" role="radiogroup" aria-labelledby="mo-intensity">{(['subtle', 'normal', 'lively'] as const).map((o) => <button type="button" key={o} role="radio" aria-checked={prefs.intensity === o} disabled={!prefs.animations || systemReduced} onClick={() => setPrefs({ intensity: o as never })} className={cx('min-h-[40px] rounded-lg px-3 text-sm font-medium capitalize disabled:opacity-50', prefs.intensity === o && 'bg-forest text-ivory')}>{o}</button>)}</div></div>
        <div className="flex flex-wrap items-center gap-3"><span id="mo-speed" className="w-24 text-sm">Speed</span><div className="glass-solid flex w-fit rounded-xl p-1" role="radiogroup" aria-labelledby="mo-speed">{(['fast', 'normal', 'slow'] as const).map((o) => <button type="button" key={o} role="radio" aria-checked={prefs.speed === o} disabled={!prefs.animations || systemReduced} onClick={() => setPrefs({ speed: o as never })} className={cx('min-h-[40px] rounded-lg px-3 text-sm font-medium capitalize disabled:opacity-50', prefs.speed === o && 'bg-forest text-ivory')}>{o}</button>)}</div></div>
        <Link to="/app/notifications" className="w-fit text-sm font-medium text-forest hover:underline">Manage notification preferences →</Link>
      </GlassCard>
      <Button type="submit" loading={busy} className="w-fit">Save profile</Button>
    </form>
  );
}
