import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { resetSeoCache, type SeoPage, type SeoSettings } from '@/lib/seo';
import { Banner, Button, GlassCard, SelectField, TextField, cx } from '@/ui/primitives';
import pages from '@/content/publicPages.json';
import { AlertCircle, Check, ExternalLink, Link2 } from 'lucide-react';
import { SocialRow } from '@/ui/SocialLinks';
import { SOCIALS, parseSocial, socialLinks, socialValue, type SocialKey } from '@/lib/social';
import SeoImageField from './SeoImageField';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Settings = SeoSettings & { google_verification: string | null; bing_verification: string | null };
type Redirect = { from_path: string; to_path: string; status: number; is_enabled: boolean };
const DEFAULTS = pages as Record<string, { title: string; description: string }>;
const PATHS = Object.keys(DEFAULTS);

export default function SeoCenter() {
  const [sub, setSub] = useState('health'); const [msg, setMsg] = useState<Msg>(null);
  const s = useAsync(async () => unwrap(await supabase.from('seo_settings').select('*').single()) as unknown as Settings, []);
  const p = useAsync(async () => unwrap(await supabase.from('seo_pages').select('*')) as unknown as SeoPage[], []);
  const r = useAsync(async () => unwrap(await supabase.from('seo_redirects').select('*').order('from_path')) as unknown as Redirect[], []);
  const reload = async () => { resetSeoCache(); await Promise.all([s.reload(), p.reload(), r.reload()]); };
  const eff = PATHS.map((path) => { const o = (p.data ?? []).find((x) => x.path === path); return { path, title: o?.title || DEFAULTS[path].title, description: o?.description || DEFAULTS[path].description || s.data?.default_description || '', noindex: !!o?.noindex, og: o?.og_image || s.data?.default_og_image || null, o }; });
  const dupTitles = new Set(eff.map((e) => e.title).filter((t, i, a) => a.indexOf(t) !== i));
  const checks: { ok: boolean; text: string }[] = [
    { ok: !!s.data?.site_url, text: 'Site address is set (needed for canonical links, the sitemap and robots.txt).' },
    { ok: !!(s.data?.google_verification || s.data?.bing_verification), text: 'A search engine verification code is saved (Google Search Console or Bing).' },
    { ok: !!s.data?.default_og_image || eff.every((e) => e.og), text: 'Pages have a social preview image.' },
    { ok: !!s.data?.logo_url, text: 'A logo is uploaded (used as the organisation logo in search results).' },
    { ok: socialLinks(s.data).length > 0, text: 'At least one social profile is linked (footer buttons and organisation profiles).' },
    ...eff.flatMap((e) => [
      { ok: e.title.length >= 20 && e.title.length <= 60, text: `${e.path}: title is ${e.title.length} characters (aim for 20–60).` },
      { ok: e.description.length >= 70 && e.description.length <= 160, text: `${e.path}: description is ${e.description.length} characters (aim for 70–160).` },
      { ok: !dupTitles.has(e.title), text: `${e.path}: title is unique.` },
      { ok: !e.noindex, text: `${e.path}: is visible to search engines.` }]),
  ];
  const failing = checks.filter((c) => !c.ok);
  const site = s.data?.site_url ?? '';
  const sitemap = eff.filter((e) => !e.noindex).map((e) => `${site || '(set the site address)'}${e.path === '/' ? '/' : e.path}`).join('\n');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="t-card">Search visibility</h2>
        <div className="glass-solid flex max-w-full min-w-0 overflow-x-auto rounded-xl p-1" role="tablist" aria-label="Search visibility sections">{[['health', 'Health'], ['pages', 'Pages'], ['settings', 'Site settings'], ['files', 'Sitemap & robots'], ['redirects', 'Redirects']].map(([k, l]) => <button key={k} role="tab" aria-selected={sub === k} onClick={() => { setSub(k); setMsg(null); }} className={cx('shrink-0 rounded-lg px-3 py-1.5 text-sm', sub === k ? 'bg-[var(--card)] font-semibold' : 'text-[var(--muted)]')}>{l}</button>)}</div>
      </div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <Banner kind="info">Changes here are saved immediately and shown while people browse. Search engines read the static HTML, sitemap and robots.txt written when the site is <b>built</b>, so redeploy after changing anything. Rankings, clicks and indexing reports come from Google Search Console, which is not connected: it needs your Google account.</Banner>

      {sub === 'health' && (
        <GlassCard className="grid gap-2 p-5">
          <p className="text-sm font-medium">{failing.length === 0 ? 'All checks pass.' : `${failing.length} of ${checks.length} checks need attention.`}</p>
          <ul className="grid gap-1 text-sm">{checks.map((c) => <li key={c.text} className={c.ok ? 'text-[var(--muted)]' : 'font-medium'}><span aria-hidden>{c.ok ? '✓' : '•'}</span> <span className="sr-only">{c.ok ? 'Passed: ' : 'Needs attention: '}</span>{c.text}</li>)}</ul>
        </GlassCard>)}

      {sub === 'pages' && eff.map((e) => <PageEditor key={e.path + (e.o?.updated_at ?? '')} e={e} onSaved={async (m) => { setMsg(m); await reload(); }} />)}

      {sub === 'settings' && s.data && <SettingsForm key={s.data.site_name + String(s.data.site_url)} s={s.data} onSaved={async (m) => { setMsg(m); await reload(); }} />}

      {sub === 'files' && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <GlassCard className="p-5"><h3 className="mb-2 text-lg">sitemap.xml will list</h3><pre className="overflow-x-auto whitespace-pre-wrap break-all text-sm">{sitemap || 'No indexable pages.'}</pre></GlassCard>
          <GlassCard className="p-5"><h3 className="mb-2 text-lg">robots.txt blocks</h3><p className="text-sm text-[var(--muted)]">Everything behind sign-in (/app), plus login, register, password and verification pages. These also send a noindex header.</p></GlassCard>
        </div>)}

      {sub === 'redirects' && <Redirects rows={r.data ?? []} onChanged={async (m) => { setMsg(m); await reload(); }} />}
    </div>
  );
}

function PageEditor({ e, onSaved }: { e: { path: string; title: string; description: string; noindex: boolean; o?: SeoPage }; onSaved: (m: Msg) => Promise<void> }) {
  const [f, setF] = useState({ title: e.o?.title ?? '', description: e.o?.description ?? '', og: e.o?.og_image ?? '', canon: e.o?.canonical_path ?? '', noindex: e.o?.noindex ?? false, ld: e.o?.json_ld ? JSON.stringify(e.o.json_ld, null, 2) : '' });
  async function save(ev: FormEvent) {
    ev.preventDefault(); let ld: unknown = null;
    if (f.ld.trim()) { try { ld = JSON.parse(f.ld); } catch { return void onSaved({ kind: 'error', text: 'The structured data is not valid JSON.' }); } }
    const { error } = await supabase.from('seo_pages').upsert({ path: e.path, title: f.title || null, description: f.description || null, og_image: f.og || null, canonical_path: f.canon || null, noindex: f.noindex, json_ld: ld });
    await onSaved(error ? { kind: 'error', text: error.message } : { kind: 'success', text: `${e.path} saved. Redeploy to update the static HTML.` });
  }
  async function reset() { const { error } = await supabase.from('seo_pages').delete().eq('path', e.path); await onSaved(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Back to the default text.' }); }
  const t = (f.title || DEFAULTS[e.path].title).length, d = (f.description || DEFAULTS[e.path].description).length;
  return (
    <GlassCard className="p-5"><form onSubmit={save} className="grid gap-3">
      <h3 className="text-lg">{e.path}</h3>
      <TextField label={`Title (${t} characters)`} value={f.title} placeholder={DEFAULTS[e.path].title} onChange={(x) => setF({ ...f, title: x.target.value })} />
      <div><label htmlFor={`d${e.path}`} className="mb-1.5 block text-sm font-medium">Description ({d} characters)</label><textarea id={`d${e.path}`} className="field min-h-16" maxLength={320} value={f.description} placeholder={DEFAULTS[e.path].description} onChange={(x) => setF({ ...f, description: x.target.value })} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Social preview image (https link)" value={f.og} onChange={(x) => setF({ ...f, og: x.target.value })} /><TextField label="Canonical path (optional)" value={f.canon} placeholder={e.path} onChange={(x) => setF({ ...f, canon: x.target.value })} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.noindex} onChange={(x) => setF({ ...f, noindex: x.target.checked })} />Hide this page from search engines</label>
      <div><label htmlFor={`l${e.path}`} className="mb-1.5 block text-sm font-medium">Structured data (JSON-LD, optional)</label><textarea id={`l${e.path}`} className="field min-h-20 font-mono text-xs" value={f.ld} onChange={(x) => setF({ ...f, ld: x.target.value })} /></div>
      <div className="flex gap-2"><Button type="submit">Save</Button>{e.o && <Button type="button" variant="ghost" onClick={reset}>Use default text</Button>}</div>
    </form></GlassCard>
  );
}

function SocialField({ k, label, hint, placeholder, value, onChange }: { k: SocialKey; label: string; hint: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  const r = parseSocial(k, value); const state = !value.trim() ? 'empty' : r.url ? 'ok' : 'bad'; const id = `soc-${k}`;
  return (
    <div className={'social-field grid gap-1 ' + (state === 'ok' ? 'is-ok' : state === 'bad' ? 'is-bad' : '')}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-2">
        <span className="social-field-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl" aria-hidden>{state === 'ok' ? <Check className="h-4 w-4" /> : state === 'bad' ? <AlertCircle className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}</span>
        <input id={id} className="field" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-invalid={state === 'bad'} aria-describedby={`${id}-h`} autoComplete="off" spellCheck={false} />
        {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="btn-ghost shrink-0 !px-3" aria-label={`Open ${label} link in a new tab`}><ExternalLink className="h-4 w-4" aria-hidden /></a>}
      </div>
      <p id={`${id}-h`} className={'text-xs ' + (state === 'bad' ? 'font-medium text-[#B3303A]' : 'text-[var(--muted)]')}>{state === 'bad' ? r.error : state === 'ok' ? `Will link to ${r.url}` : hint}</p>
    </div>
  );
}

function SettingsForm({ s, onSaved }: { s: Settings; onSaved: (m: Msg) => Promise<void> }) {
  const [f, setF] = useState({ ...s });
  const [soc, setSoc] = useState<Record<SocialKey, string>>(() => Object.fromEntries(SOCIALS.map((o) => [o.key, socialValue(o.key, s)])) as Record<SocialKey, string>);
  const set = (k: keyof Settings) => (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value });
  const parsed = Object.fromEntries(SOCIALS.map((o) => [o.key, parseSocial(o.key, soc[o.key])])) as Record<SocialKey, ReturnType<typeof parseSocial>>;
  const bad = SOCIALS.filter((o) => soc[o.key].trim() && !parsed[o.key].url);
  const preview = socialLinks({ twitter_handle: parsed.x.handle, facebook_url: parsed.facebook.url, instagram_url: parsed.instagram.url, github_url: parsed.github.url, whatsapp_url: parsed.whatsapp.url });
  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (bad.length) return void onSaved({ kind: 'error', text: `Fix these links first: ${bad.map((o) => o.label).join(', ')}.` });
    const n = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
    const { error } = await supabase.from('seo_settings').update({ site_name: f.site_name, site_url: n(f.site_url)?.replace(/\/$/, '') ?? null, default_description: n(f.default_description), default_og_image: n(f.default_og_image), logo_url: n(f.logo_url), organization_name: n(f.organization_name), twitter_handle: parsed.x.handle ?? null, facebook_url: parsed.facebook.url, instagram_url: parsed.instagram.url, github_url: parsed.github.url, whatsapp_url: parsed.whatsapp.url, google_verification: n(f.google_verification), bing_verification: n(f.bing_verification) }).eq('id', true);
    await onSaved(error ? { kind: 'error', text: /facebook_url|instagram_url|github_url|whatsapp_url/.test(error.message) && /column/.test(error.message) ? 'The social link columns are missing: run migration 0030_seo_social_profiles.sql first.' : error.message.includes('check') ? 'One of the values has the wrong shape (the site address must be like https://daira.example.org, with no path; images must be https links).' : error.message } : { kind: 'success', text: 'Saved. Redeploy to update the static HTML.' });
  }
  return (
    <GlassCard className="p-5"><form onSubmit={save} className="grid gap-6">
      <section className="grid gap-3 sm:grid-cols-2" aria-labelledby="seo-id">
        <h3 id="seo-id" className="text-lg sm:col-span-2">Site identity</h3>
        <TextField label="Site name" value={f.site_name} onChange={set('site_name')} /><TextField label="Site address (e.g. https://daira.example.org)" value={f.site_url ?? ''} onChange={set('site_url')} />
        <TextField label="Organisation name (structured data)" value={f.organization_name ?? ''} onChange={set('organization_name')} />
        <div className="sm:col-span-2"><label htmlFor="dd" className="mb-1.5 block text-sm font-medium">Default description</label><textarea id="dd" className="field min-h-16" maxLength={320} value={f.default_description ?? ''} onChange={set('default_description')} /></div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2" aria-labelledby="seo-img">
        <h3 id="seo-img" className="text-lg sm:col-span-2">Logo and social preview</h3>
        <SeoImageField label="Logo" kind="logo" value={f.logo_url ?? ''} onChange={(u) => setF({ ...f, logo_url: u })} hint="Shown to search engines as the organisation logo. A square PNG of at least 112 × 112 px works best." />
        <SeoImageField label="Social preview image" kind="social" aspect={1200 / 630} value={f.default_og_image ?? ''} onChange={(u) => setF({ ...f, default_og_image: u })} hint="Shown when a page is shared on WhatsApp, Facebook, X and others. 1200 × 630 px (the uploader crops to this shape)." />
      </section>
      <section className="grid gap-4" aria-labelledby="seo-soc">
        <div><h3 id="seo-soc" className="text-lg">Social profiles</h3><p className="text-sm text-[var(--muted)]">Shown as buttons in the site footer and listed in the search-engine data as the organisation’s official profiles. Leave a field empty to hide that button.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">{SOCIALS.map((o) => <SocialField key={o.key} k={o.key} label={o.label} hint={o.hint} placeholder={o.placeholder} value={soc[o.key]} onChange={(v) => setSoc({ ...soc, [o.key]: v })} />)}</div>
        <div className="rounded-2xl bg-[#0F2744] p-5" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Footer preview (hover and press the buttons)</p>
          <div className="mt-3 min-h-[44px]">{preview.length ? <SocialRow links={preview} /> : <p className="text-sm text-white/70">Add a profile above and its button appears here.</p>}</div>
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2" aria-labelledby="seo-ver">
        <h3 id="seo-ver" className="text-lg sm:col-span-2">Search engine verification</h3>
        <TextField label="Google Search Console verification code" hint="Only the content value, not the whole tag." value={f.google_verification ?? ''} onChange={set('google_verification')} /><TextField label="Bing verification code" value={f.bing_verification ?? ''} onChange={set('bing_verification')} />
      </section>
      <div><Button type="submit">Save settings</Button></div>
    </form></GlassCard>
  );
}

function Redirects({ rows, onChanged }: { rows: Redirect[]; onChanged: (m: Msg) => Promise<void> }) {
  const [n, setN] = useState({ from: '', to: '', status: '301' });
  async function add(ev: FormEvent) {
    ev.preventDefault();
    const { error } = await supabase.from('seo_redirects').insert({ from_path: n.from.trim().toLowerCase(), to_path: n.to.trim().toLowerCase(), status: Number(n.status) });
    if (!error) setN({ from: '', to: '', status: '301' });
    await onChanged(error ? { kind: 'error', text: error.code === '23505' ? 'That address already has a redirect.' : 'Use paths like /old-page and /new-page (lowercase, starting with a slash).' } : { kind: 'success', text: 'Redirect added.' });
  }
  async function act(p: PromiseLike<{ error: { message: string } | null }>) { const { error } = await p; await onChanged(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="text-sm text-[var(--muted)]">Redirects apply when someone opens an address that does not exist on DAIRA. They are followed by the browser after the page loads, so for permanent moves of important pages also add a redirect in your hosting settings.</p>
      <GlassCard className="grid gap-2 p-4">{rows.length === 0 && <p className="text-sm text-[var(--muted)]">No redirects.</p>}
        {rows.map((x) => <div key={x.from_path} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="break-all">{x.from_path} → {x.to_path} ({x.status}){x.is_enabled ? '' : ' · off'}</span><span className="flex gap-2"><Button variant="ghost" onClick={() => act(supabase.from('seo_redirects').update({ is_enabled: !x.is_enabled }).eq('from_path', x.from_path))}>{x.is_enabled ? 'Turn off' : 'Turn on'}</Button><Button variant="ghost" onClick={() => act(supabase.from('seo_redirects').delete().eq('from_path', x.from_path))}>Delete</Button></span></div>)}</GlassCard>
      <GlassCard className="p-4"><form onSubmit={add} className="grid gap-3 sm:grid-cols-[1fr_1fr_110px_auto] sm:items-end"><TextField label="From" value={n.from} onChange={(e) => setN({ ...n, from: e.target.value })} /><TextField label="To" value={n.to} onChange={(e) => setN({ ...n, to: e.target.value })} /><SelectField label="Type" value={n.status} onChange={(e) => setN({ ...n, status: e.target.value })} options={[{ value: '301', label: '301' }, { value: '302', label: '302' }]} /><Button type="submit">Add</Button></form></GlassCard>
    </div>
  );
}
