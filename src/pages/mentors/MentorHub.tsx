import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GraduationCap, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, Chips, EmptyState, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';
import { FORMATS, MENTOR_CATEGORIES, money } from './common';

type Msg = { kind: 'error' | 'success'; text: string } | null;
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const tzs = (): string[] => { try { return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC']; } };
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

type App = { id: string; status: string; info_request: string | null; submitted_at: string };

function Apply() {
  const { profile } = useAuth();
  const [f, setF] = useState({ headline: '', bio: '', expertise: '', languages: 'English', experience: '', credentials_text: '', audience: '', timezone: myTz() });
  const [cats, setCats] = useState<string[]>([]);
  const [fmts, setFmts] = useState<string[]>(['video']);
  const [ok, setOk] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const app = useAsync(async () => unwrap(await supabase.from('mentor_applications').select('id,status,info_request,submitted_at').order('submitted_at', { ascending: false }).limit(1)) as unknown as App[], [profile?.id]);
  const cur = app.data?.[0];
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('submit_mentor_application', { p_headline: f.headline.trim(), p_bio: f.bio.trim(), p_expertise: csv(f.expertise), p_categories: cats, p_languages: csv(f.languages), p_experience: f.experience.trim() || null, p_credentials: f.credentials_text.trim() || null, p_audience: f.audience.trim() || null, p_formats: fmts, p_timezone: f.timezone, p_accepted: ok });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: error.message });
    setMsg({ kind: 'success', text: 'Application sent. DAIRA will review it and may ask for more information.' }); await app.reload();
  }
  if (profile?.is_minor) return <Banner kind="info">Mentor applications are open to adults only.</Banner>;
  const waiting = cur && (cur.status === 'submitted' || cur.status === 'under_review');
  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Become a mentor</h1><p className="max-w-xl text-sm text-[var(--muted)]">Share your experience with students. DAIRA reviews every application and verifies credentials before anything appears on your public profile.</p></div>
      {cur && <Banner kind={cur.status === 'rejected' ? 'error' : cur.status === 'info_required' ? 'info' : 'success'}>Your application ({fmtDate(cur.submitted_at)}) is <strong>{cur.status.replace('_', ' ')}</strong>.{cur.info_request && <> DAIRA asks: “{cur.info_request}”. Update the form below and send it again.</>}</Banner>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {waiting ? <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Application under review" body="We will notify you as soon as there is a decision." /> : cur?.status === 'suspended' || cur?.status === 'archived' ? null :
        <GlassCard strong className="p-6"><form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <TextField label="Headline" className="md:col-span-2" required minLength={5} maxLength={140} placeholder="e.g. Mathematics graduate helping with university admissions" value={f.headline} onChange={(e) => set('headline', e.target.value)} />
          <div className="md:col-span-2"><label htmlFor="bio" className="mb-1.5 block text-sm font-medium">About you (at least 50 characters)</label><textarea id="bio" required minLength={50} maxLength={3000} className="field min-h-[120px]" value={f.bio} onChange={(e) => set('bio', e.target.value)} /></div>
          <div className="md:col-span-2"><Chips label="What will you mentor?" options={MENTOR_CATEGORIES} value={cats} onChange={setCats} /></div>
          <TextField label="Topics of expertise (comma separated)" value={f.expertise} onChange={(e) => set('expertise', e.target.value)} />
          <TextField label="Languages (comma separated)" value={f.languages} onChange={(e) => set('languages', e.target.value)} />
          <div className="md:col-span-2"><Chips label="Session formats" options={Object.values(FORMATS)} value={fmts.map((x) => FORMATS[x])} onChange={(v) => setFmts(Object.entries(FORMATS).filter(([, l]) => v.includes(l)).map(([k]) => k))} /></div>
          <div className="md:col-span-2"><label htmlFor="exp" className="mb-1.5 block text-sm font-medium">Relevant experience</label><textarea id="exp" maxLength={3000} className="field min-h-[80px]" value={f.experience} onChange={(e) => set('experience', e.target.value)} /></div>
          <div className="md:col-span-2"><label htmlFor="cred" className="mb-1.5 block text-sm font-medium">Qualifications we can verify (degrees, institutions, certifications)</label><textarea id="cred" maxLength={2000} className="field min-h-[70px]" value={f.credentials_text} onChange={(e) => set('credentials_text', e.target.value)} />
            <p className="mt-1 text-xs text-[var(--muted)]">Only credentials DAIRA has verified are shown publicly. After approval you can add each one to your profile.</p></div>
          <TextField label="Who do you most like to help?" value={f.audience} maxLength={500} onChange={(e) => set('audience', e.target.value)} />
          <div><label htmlFor="tz" className="mb-1.5 block text-sm font-medium">Your time zone</label><input id="tz" list="tzs" className="field" value={f.timezone} onChange={(e) => set('timezone', e.target.value)} /><datalist id="tzs">{tzs().map((t) => <option key={t} value={t} />)}</datalist></div>
          <fieldset className="md:col-span-2 rounded-xl bg-black/[.03] p-4 text-sm"><legend className="sr-only">Agreement</legend>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>I accept the mentor code of conduct and safeguarding rules: I will keep sessions professional, communicate only through DAIRA, never ask for or offer private contact with under-18s, and I will not offer counselling, therapy or any clinical service.</span></label></fieldset>
          <div className="md:col-span-2"><Button variant="gold" loading={busy} disabled={!ok || cats.length === 0}>{cur?.status === 'info_required' ? 'Send updated application' : 'Submit application'}</Button></div>
        </form></GlassCard>}
    </div>);
}

/* ---------------- Workspace for approved mentors ---------------- */
type MP = { user_id: string; headline: string; bio: string; expertise: string[]; categories: string[]; languages: string[]; formats: string[]; approach: string | null; timezone: string; min_notice_hours: number; max_days_ahead: number; buffer_minutes: number; cancel_hours: number; max_per_day: number; is_visible: boolean; featured: boolean };
type Svc = { id: string; title: string; category: string; description: string | null; limitations: string; duration_min: number; format: string; price_cents: number; currency: string; is_active: boolean };
type Av = { id: string; weekday: number; start_time: string; end_time: string };
type Un = { id: string; on_date: string; reason: string | null };
type Cr = { id: string; title: string; issuer: string | null; verified: boolean };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Workspace() {
  const { profile } = useAuth();
  const [sp, setSp] = useSearchParams();
  type HubTab = 'profile' | 'services' | 'availability' | 'credentials';
  const tab: HubTab = (['profile', 'services', 'availability', 'credentials'] as const).find((k) => k === sp.get('tab')) ?? 'profile';
  const setTab = (k: HubTab) => setSp({ tab: k });
  const [msg, setMsg] = useState<Msg>(null);
  const d = useAsync(async () => {
    const id = profile!.id;
    const [mp, sv, av, un, cr] = await Promise.all([
      supabase.from('mentor_profiles').select('*').eq('user_id', id).maybeSingle(), supabase.from('mentor_services').select('*').eq('mentor_id', id).order('created_at'),
      supabase.from('mentor_availability').select('id,weekday,start_time,end_time').eq('mentor_id', id).order('weekday').order('start_time'),
      supabase.from('mentor_unavailable').select('id,on_date,reason').eq('mentor_id', id).order('on_date'), supabase.from('mentor_credentials').select('id,title,issuer,verified').eq('mentor_id', id).order('created_at')]);
    return { mp: unwrap(mp) as unknown as MP | null, sv: unwrap(sv) as unknown as Svc[], av: unwrap(av) as unknown as Av[], un: unwrap(un) as unknown as Un[], cr: unwrap(cr) as unknown as Cr[] };
  }, [profile?.id]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : ok ? { kind: 'success', text: ok } : null); await d.reload(); return !error; };

  const [pf, setPf] = useState<Partial<MP> & { exp?: string; lang?: string } | null>(null);
  const [sf, setSf] = useState({ title: '', category: 'Academic', description: '', limitations: '', duration_min: 60, format: 'video', price: '0' });
  const [af, setAf] = useState({ weekday: 1, start_time: '09:00', end_time: '17:00' });
  const [uf, setUf] = useState({ on_date: '', reason: '' });
  const [cf, setCf] = useState({ title: '', issuer: '' });
  if (d.loading && !d.data) return <Skeleton className="h-64" />;
  if (!d.data?.mp) return <Banner kind="error">{d.error || 'Your mentor profile is not set up yet. Ask an administrator.'}</Banner>;
  const mp = d.data.mp; const cur = { ...mp, ...(pf ?? {}) } as MP & { exp?: string; lang?: string };
  const setP = (k: string, v: unknown) => setPf((p) => ({ ...(p ?? {}), [k]: v }));
  const tabs: [typeof tab, string][] = [['profile', 'Profile & rules'], ['services', 'Services'], ['availability', 'Availability'], ['credentials', 'Credentials']];

  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Mentor workspace</h1><p className="text-sm text-[var(--muted)]">Bookings and requests are in <a className="font-medium text-forest underline" href="/app/bookings">Mentoring sessions</a>.</p></div>
      {!mp.is_visible && <Banner kind="info">Your profile is hidden from the mentor list. Turn on “Show my profile” to accept bookings.</Banner>}
      <div className="glass-solid flex w-fit max-w-full overflow-x-auto rounded-xl p-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{l}</button>)}</div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.error && <Banner kind="error">{d.error}</Banner>}

      {tab === 'profile' && <GlassCard strong className="p-6"><form className="grid gap-4 md:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); const ok = await run(supabase.from('mentor_profiles').update({ headline: cur.headline, bio: cur.bio, expertise: cur.exp != null ? csv(cur.exp) : mp.expertise, languages: cur.lang != null ? csv(cur.lang) : mp.languages, categories: cur.categories, formats: cur.formats, approach: cur.approach, timezone: cur.timezone, min_notice_hours: cur.min_notice_hours, max_days_ahead: cur.max_days_ahead, buffer_minutes: cur.buffer_minutes, cancel_hours: cur.cancel_hours, max_per_day: cur.max_per_day, is_visible: cur.is_visible }).eq('user_id', mp.user_id), 'Profile saved.'); if (ok) setPf(null); }}>
        <TextField label="Headline" className="md:col-span-2" value={cur.headline} onChange={(e) => setP('headline', e.target.value)} />
        <div className="md:col-span-2"><label htmlFor="mbio" className="mb-1.5 block text-sm font-medium">Biography</label><textarea id="mbio" className="field min-h-[110px]" value={cur.bio} onChange={(e) => setP('bio', e.target.value)} /></div>
        <div className="md:col-span-2"><Chips label="Categories" options={MENTOR_CATEGORIES} value={cur.categories} onChange={(v) => setP('categories', v)} /></div>
        <TextField label="Expertise (comma separated)" value={cur.exp ?? mp.expertise.join(', ')} onChange={(e) => setP('exp', e.target.value)} />
        <TextField label="Languages (comma separated)" value={cur.lang ?? mp.languages.join(', ')} onChange={(e) => setP('lang', e.target.value)} />
        <div className="md:col-span-2"><label htmlFor="mapp" className="mb-1.5 block text-sm font-medium">Your approach</label><textarea id="mapp" className="field min-h-[70px]" value={cur.approach ?? ''} onChange={(e) => setP('approach', e.target.value)} /></div>
        <div><label htmlFor="mtz" className="mb-1.5 block text-sm font-medium">Time zone (your availability is in this zone)</label><input id="mtz" list="tzs2" className="field" value={cur.timezone} onChange={(e) => setP('timezone', e.target.value)} /><datalist id="tzs2">{tzs().map((t) => <option key={t} value={t} />)}</datalist></div>
        <div className="grid grid-cols-2 gap-3 md:col-span-2 md:grid-cols-5">
          {([['min_notice_hours', 'Min notice (hours)'], ['max_days_ahead', 'Booking window (days)'], ['buffer_minutes', 'Buffer (minutes)'], ['cancel_hours', 'Free cancel (hours)'], ['max_per_day', 'Max per day']] as const).map(([k, l]) => <TextField key={k} label={l} type="number" min={0} value={cur[k]} onChange={(e) => setP(k, Number(e.target.value))} />)}</div>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={cur.is_visible} onChange={(e) => setP('is_visible', e.target.checked)} />Show my profile and accept bookings</label>
        <div className="md:col-span-2"><Button>Save</Button></div></form></GlassCard>}

      {tab === 'services' && <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <GlassCard strong className="h-fit p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const ok = await run(supabase.from('mentor_services').insert({ mentor_id: mp.user_id, title: sf.title.trim(), category: sf.category.trim(), description: sf.description.trim() || null, limitations: sf.limitations.trim(), duration_min: Number(sf.duration_min), format: sf.format, price_cents: Math.round(Number(sf.price) * 100) }), 'Service added.'); if (ok) setSf({ ...sf, title: '', description: '', limitations: '' }); }}>
          <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">New service</h2>
          <TextField label="Title" required value={sf.title} onChange={(e) => setSf({ ...sf, title: e.target.value })} />
          <TextField label="Category" required value={sf.category} onChange={(e) => setSf({ ...sf, category: e.target.value })} hint="e.g. Academic, Admissions, Career" />
          <div><label htmlFor="sd" className="mb-1.5 block text-sm font-medium">What you will do</label><textarea id="sd" className="field min-h-[60px]" value={sf.description} onChange={(e) => setSf({ ...sf, description: e.target.value })} /></div>
          <div><label htmlFor="sl" className="mb-1.5 block text-sm font-medium">What is NOT included (shown to participants)</label><textarea id="sl" required minLength={10} className="field min-h-[60px]" value={sf.limitations} onChange={(e) => setSf({ ...sf, limitations: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3"><TextField label="Minutes" type="number" min={15} max={240} step={15} value={sf.duration_min} onChange={(e) => setSf({ ...sf, duration_min: Number(e.target.value) })} /><TextField label="Price (PKR, 0 = free)" type="number" min={0} value={sf.price} onChange={(e) => setSf({ ...sf, price: e.target.value })} /></div>
          <SelectField label="Format" value={sf.format} onChange={(e) => setSf({ ...sf, format: e.target.value })} options={Object.entries(FORMATS).map(([v, l]) => ({ value: v, label: l }))} />
          <p className="text-xs text-[var(--muted)]">Counselling, therapy and clinical services cannot be offered here.</p>
          <Button>Add service</Button></form></GlassCard>
        <div className="grid content-start gap-3">{d.data.sv.length === 0 ? <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="No services yet" body="Add a service so people can book you." /> : d.data.sv.map((s) => (
          <GlassCard key={s.id} className="flex items-start justify-between gap-3 p-4"><div><h2 className="font-sans text-base font-semibold">{s.title} {!s.is_active && <span className="text-xs font-normal text-[var(--muted)]">(hidden)</span>}</h2><p className="text-xs text-[var(--muted)]">{s.duration_min} min · {FORMATS[s.format]} · {s.category} · {money(s.price_cents, s.currency)}</p></div>
            <div className="flex gap-1"><Button variant="ghost" onClick={() => run(supabase.from('mentor_services').update({ is_active: !s.is_active }).eq('id', s.id))}>{s.is_active ? 'Hide' : 'Show'}</Button>
              <button aria-label={`Delete ${s.title}`} className="rounded-lg p-2 hover:bg-black/5" onClick={async () => { if (await confirmDialog('Delete this service? Past bookings keep their record.')) void run(supabase.from('mentor_services').delete().eq('id', s.id), 'Service deleted.'); }}><Trash2 className="h-4 w-4" /></button></div></GlassCard>))}</div></div>}

      {tab === 'availability' && <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard className="grid content-start gap-3 p-5"><h2 className="font-sans text-lg font-semibold">Weekly hours <span className="text-sm font-normal text-[var(--muted)]">({mp.timezone})</span></h2>
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await run(supabase.from('mentor_availability').insert({ mentor_id: mp.user_id, ...af }), 'Hours added.'); }}>
            <SelectField label="Day" value={String(af.weekday)} onChange={(e) => setAf({ ...af, weekday: Number(e.target.value) })} options={DAYS.map((x, i) => ({ value: String(i), label: x }))} /><TextField label="From" type="time" value={af.start_time} onChange={(e) => setAf({ ...af, start_time: e.target.value })} /><TextField label="To" type="time" value={af.end_time} onChange={(e) => setAf({ ...af, end_time: e.target.value })} /><Button>Add</Button></form>
          {d.data.av.length === 0 ? <p className="text-sm text-[var(--muted)]">No hours yet. Nobody can book you until you add some.</p> : <ul className="grid gap-1">{d.data.av.map((a) => <li key={a.id} className="flex items-center justify-between rounded-lg bg-black/[.03] px-3 py-2 text-sm"><span>{DAYS[a.weekday]} {a.start_time.slice(0, 5)}–{a.end_time.slice(0, 5)}</span><button aria-label="Remove hours" className="rounded p-1.5 hover:bg-black/5" onClick={() => run(supabase.from('mentor_availability').delete().eq('id', a.id))}><Trash2 className="h-4 w-4" /></button></li>)}</ul>}</GlassCard>
        <GlassCard className="grid content-start gap-3 p-5"><h2 className="font-sans text-lg font-semibold">Days off</h2>
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from('mentor_unavailable').insert({ mentor_id: mp.user_id, on_date: uf.on_date, reason: uf.reason || null }), 'Day off added.')) setUf({ on_date: '', reason: '' }); }}>
            <TextField label="Date" type="date" required value={uf.on_date} onChange={(e) => setUf({ ...uf, on_date: e.target.value })} /><TextField label="Reason (optional)" value={uf.reason} onChange={(e) => setUf({ ...uf, reason: e.target.value })} /><Button>Add</Button></form>
          <ul className="grid gap-1">{d.data.un.map((u) => <li key={u.id} className="flex items-center justify-between rounded-lg bg-black/[.03] px-3 py-2 text-sm"><span>{fmtDate(u.on_date)}{u.reason ? ` · ${u.reason}` : ''}</span><button aria-label="Remove day off" className="rounded p-1.5 hover:bg-black/5" onClick={() => run(supabase.from('mentor_unavailable').delete().eq('id', u.id))}><Trash2 className="h-4 w-4" /></button></li>)}</ul></GlassCard></div>}

      {tab === 'credentials' && <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <GlassCard strong className="h-fit p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from('mentor_credentials').insert({ mentor_id: mp.user_id, title: cf.title.trim(), issuer: cf.issuer.trim() || null }), 'Credential added. It appears publicly once DAIRA verifies it.')) setCf({ title: '', issuer: '' }); }}>
          <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Add a credential</h2><TextField label="Qualification" required value={cf.title} onChange={(e) => setCf({ ...cf, title: e.target.value })} /><TextField label="Institution / issuer" value={cf.issuer} onChange={(e) => setCf({ ...cf, issuer: e.target.value })} /><Button>Add</Button>
          <p className="text-xs text-[var(--muted)]">Only verified credentials are shown. DAIRA staff will contact you to confirm each one. Editing a credential withdraws its verification.</p></form></GlassCard>
        <div className="grid content-start gap-2">{d.data.cr.map((c) => <GlassCard key={c.id} className="flex items-center justify-between gap-3 p-4"><div><p className="font-medium">{c.title}{c.issuer ? `, ${c.issuer}` : ''}</p><p className="text-xs text-[var(--muted)]">{c.verified ? 'Verified by DAIRA' : 'Waiting for verification (not public)'}</p></div>
          <button aria-label={`Delete ${c.title}`} className="rounded-lg p-2 hover:bg-black/5" onClick={() => run(supabase.from('mentor_credentials').delete().eq('id', c.id))}><Trash2 className="h-4 w-4" /></button></GlassCard>)}</div></div>}
    </div>);
}

export default function MentorHub() {
  const { profile } = useAuth();
  return profile?.mentor_approved ? <Workspace /> : <Apply />;
}
