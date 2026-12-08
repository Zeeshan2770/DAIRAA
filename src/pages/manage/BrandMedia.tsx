import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { mediaUrl, resetBrandCache } from '@/lib/brand';
import { formatBytes } from '@/lib/imageTools';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import ImageUploader, { type UploadedAsset } from '@/ui/ImageUploader';
import DataTable from '@/ui/DataTable';

export type Asset = { id: string; path: string; name: string; kind: string; mime: string; size_bytes: number; width: number | null; height: number | null; alt_text: string; decorative: boolean; created_at: string };
type Version = { id: string; n: number; status: 'draft' | 'published' | 'archived'; slots: Record<string, string>; site_name: string | null; tagline: string | null; note: string | null; created_at: string; published_at: string | null };
type Usage = { area: string; detail: string; is_live: boolean };
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const KINDS = ['logo', 'icon', 'favicon', 'social', 'hero', 'photo', 'other'] as const;
type Msg = { kind: 'error' | 'success' | 'info'; text: string } | null;

function useAssets() { return useAsync(async () => unwrap(await supabase.from('media_assets').select('*').order('created_at', { ascending: false })) as Asset[], []); }
const Thumb = ({ a, className = 'h-16 w-16' }: { a: Pick<Asset, 'path' | 'alt_text' | 'decorative'>; className?: string }) => <img src={mediaUrl(a.path)} alt={a.decorative ? '' : a.alt_text} loading="lazy" className={`${className} rounded-lg border border-[var(--glass-border)] bg-white object-contain`} />;

export function MediaLibrary() {
  const assets = useAssets(); const [msg, setMsg] = useState<Msg>(null); const [upload, setUpload] = useState(false);
  const [edit, setEdit] = useState<Asset | null>(null); const [usage, setUsage] = useState<{ a: Asset; rows: Usage[] } | null>(null); const [busy, setBusy] = useState(false);

  async function showUsage(a: Asset) { setMsg(null); const { data, error } = await supabase.rpc('media_usage', { p_id: a.id }); if (error) return setMsg({ kind: 'error', text: err(error) }); setUsage({ a, rows: (data ?? []) as Usage[] }); }
  async function saveEdit() {
    if (!edit) return; setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('media_update', { p_id: edit.id, p_name: edit.name, p_kind: edit.kind, p_alt: edit.alt_text, p_decorative: edit.decorative });
    setBusy(false); if (error) return setMsg({ kind: 'error', text: err(error) });
    setEdit(null); setMsg({ kind: 'success', text: 'Saved.' }); await assets.reload();
  }
  async function remove(a: Asset) {
    setMsg(null);
    const u = await supabase.rpc('media_usage', { p_id: a.id }); if (u.error) return setMsg({ kind: 'error', text: err(u.error) });
    const rows = (u.data ?? []) as Usage[];
    if (rows.some((r) => r.is_live && r.area !== 'Blog')) { setUsage({ a, rows }); return setMsg({ kind: 'error', text: 'This file is in use on the live site. Replace it in the Brand studio (or search settings) first, then delete it.' }); }
    const list = rows.filter((r) => r.area !== 'Brand history');
    if (!await confirmDialog(list.length ? `"${a.name}" is still referenced:\n\n${list.map((r) => `• ${r.area}: ${r.detail}`).join('\n')}\n\nDelete it anyway? This cannot be undone.` : `Delete "${a.name}"? This cannot be undone.`)) return;
    const { data, error } = await supabase.rpc('media_delete', { p_id: a.id, p_force: list.length > 0 });
    if (error) return setMsg({ kind: 'error', text: err(error) });
    const rm = await supabase.storage.from('site-media').remove([data as string]);
    setMsg(rm.error ? { kind: 'info', text: 'The record was deleted but the stored file could not be removed. It is no longer listed.' } : { kind: 'success', text: 'Deleted.' });
    setUsage(null); await assets.reload();
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-xl text-sm text-[var(--muted)]">Every image used on the site lives here. Uploads are checked by content, resized on your device and need alt text. Deleting is blocked while a file is on the live site.</p><Button onClick={() => { setUpload(!upload); setMsg(null); }}><ImagePlus className="h-4 w-4" aria-hidden /> {upload ? 'Close uploader' : 'Upload image'}</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {upload && <GlassCard className="p-4"><UploadWithKind onDone={async () => { setUpload(false); setMsg({ kind: 'success', text: 'Uploaded.' }); await assets.reload(); }} onCancel={() => setUpload(false)} /></GlassCard>}
      {edit && <GlassCard className="grid gap-3 p-4" role="form" aria-label="Edit file">
        <div className="flex items-center gap-3"><Thumb a={edit} /><p className="text-sm text-[var(--muted)]">{edit.path}</p></div>
        <TextField label="Name" value={edit.name} maxLength={120} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
        <div><label htmlFor="mk" className="mb-1 block text-sm font-medium">Used for</label><select id="mk" className="field" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
        <TextField label="Alt text" value={edit.alt_text} maxLength={200} disabled={edit.decorative} onChange={(e) => setEdit({ ...edit, alt_text: e.target.value })} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.decorative} onChange={(e) => setEdit({ ...edit, decorative: e.target.checked })} /> Decorative</label>
        <div className="flex gap-2"><Button onClick={saveEdit} loading={busy}>Save</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div>
      </GlassCard>}
      {usage && <GlassCard className="p-4"><div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Where "{usage.a.name}" is used</h2><button className="text-sm underline" onClick={() => setUsage(null)}>Close</button></div>
        {!usage.rows.length ? <p className="text-sm text-[var(--muted)]">Nowhere. It is safe to delete.</p> : <ul className="grid gap-1 text-sm">{usage.rows.map((r, i) => <li key={i}>{r.is_live ? <strong className="text-[#B3303A]">Live · </strong> : null}{r.area}: {r.detail}</li>)}</ul>}</GlassCard>}
      {assets.loading ? <Skeleton className="h-32" /> : assets.error ? <Banner kind="error">{assets.error}</Banner> : !assets.data?.length ? <EmptyState icon={<ImagePlus className="h-6 w-6" />} title="No images yet" body="Upload a logo to get started." /> :
        <DataTable label="Media library" rows={assets.data} rowId={(a) => a.id} pageSize={8} cols={[
          { key: 'preview', label: 'Preview', render: (a) => <Thumb a={a} /> },
          { key: 'name', label: 'Name' }, { key: 'kind', label: 'Used for' },
          { key: 'info', label: 'Size', value: (a) => `${a.width ?? '?'}×${a.height ?? '?'} · ${formatBytes(a.size_bytes)}` },
          { key: 'alt_text', label: 'Alt text', value: (a) => (a.decorative ? '(decorative)' : a.alt_text || '—') },
          { key: 'act', label: 'Actions', render: (a) => <span className="flex flex-wrap gap-2"><button className="text-sm underline" onClick={() => setEdit(a)}>Edit</button><button className="text-sm underline" onClick={() => void showUsage(a)}>Usage</button><button className="text-sm text-[#B3303A] underline" onClick={() => void remove(a)} aria-label={`Delete ${a.name}`}><Trash2 className="inline h-3.5 w-3.5" aria-hidden /> Delete</button></span> },
        ]} />}
    </div>
  );
}

function UploadWithKind({ onDone, onCancel, kind: fixed }: { onDone: (a: UploadedAsset) => void; onCancel: () => void; kind?: typeof KINDS[number] }) {
  const [kind, setKind] = useState<typeof KINDS[number]>(fixed ?? 'photo');
  return <div className="grid gap-3">
    {!fixed && <div><label htmlFor="uk" className="mb-1 block text-sm font-medium">What is this image for?</label><select id="uk" className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof KINDS[number])}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>}
    <ImageUploader key={kind} area={kind === 'photo' || kind === 'other' ? 'media' : 'brand'} kind={kind} defaultAspect={kind === 'hero' ? 4 / 5 : kind === 'social' ? 1200 / 630 : kind === 'icon' ? 1 : null} onDone={onDone} onCancel={onCancel} />
  </div>;
}

const SLOTS: { key: string; label: string; kind: typeof KINDS[number]; help: string; accept: (m: string) => boolean }[] = [
  { key: 'logo_light', label: 'Logo (for light backgrounds)', kind: 'logo', help: 'Shown in the header and on sign-in.', accept: (m) => !m.includes('icon') },
  { key: 'logo_dark', label: 'Logo (for dark backgrounds)', kind: 'logo', help: 'Shown on dark panels. Falls back to the light logo.', accept: (m) => !m.includes('icon') },
  { key: 'icon', label: 'Square icon', kind: 'icon', help: 'Used where a small square mark is needed.', accept: (m) => !m.includes('icon') },
  { key: 'favicon', label: 'Favicon', kind: 'favicon', help: 'The browser-tab icon. PNG, SVG or ICO.', accept: () => true },
  { key: 'social', label: 'Social preview image', kind: 'social', help: 'Shown when links are shared. PNG, JPG or WebP, ideally 1200×630.', accept: (m) => ['image/png', 'image/jpeg', 'image/webp'].includes(m) },
  { key: 'hero', label: 'Homepage portrait', kind: 'hero', help: 'Your portrait, shown in its own section just below the hero. Portrait orientation (4:5) works best; until set, a placeholder shows.', accept: (m) => !m.includes('icon') },
];

export function BrandStudio() {
  const assets = useAssets();
  const versions = useAsync(async () => unwrap(await supabase.from('brand_versions').select('*').order('n', { ascending: false })) as Version[], []);
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false); const [up, setUp] = useState<string | null>(null);
  const [f, setF] = useState<{ slots: Record<string, string>; site_name: string; tagline: string; note: string } | null>(null);
  const draft = versions.data?.find((v) => v.status === 'draft'); const live = versions.data?.find((v) => v.status === 'published');
  const cur = f ?? (versions.data ? { slots: { ...(draft ?? live)?.slots }, site_name: (draft ?? live)?.site_name ?? 'DAIRA', tagline: (draft ?? live)?.tagline ?? '', note: draft?.note ?? '' } : null);
  const byId = new Map((assets.data ?? []).map((a) => [a.id, a]));

  async function run(fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setBusy(true); setMsg(null); const { error } = await fn(); setBusy(false);
    if (error) return setMsg({ kind: 'error', text: err(error) });
    resetBrandCache(); setMsg({ kind: 'success', text: ok }); setF(null); await Promise.all([versions.reload(), assets.reload()]);
  }
  const save = () => supabase.rpc('brand_save_draft', { p_slots: cur!.slots, p_site_name: cur!.site_name, p_tagline: cur!.tagline, p_note: cur!.note });
  if (!cur) return versions.error ? <Banner kind="error">{versions.error}</Banner> : <Skeleton className="h-40" />;
  const set = (k: string, id: string) => { const s = { ...cur.slots }; if (id) s[k] = id; else delete s[k]; setF({ ...cur, slots: s }); };
  const dirty = !!f;

  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-[var(--muted)]">Choose your logos and icons, save them as a draft, check the preview, then publish. Visitors only ever see the published version, and you can restore an earlier one at any time.</p>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <Banner kind="info">{live ? `Live: version ${live.n}, published ${new Date(live.published_at!).toLocaleDateString()}.` : 'Nothing is published yet, so the built-in DAIRA mark is shown.'} {draft ? `A draft (version ${draft.n}) is waiting.` : ''}{dirty ? ' You have unsaved changes.' : ''}</Banner>
      <GlassCard className="grid gap-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2"><TextField label="Site name" value={cur.site_name} maxLength={80} onChange={(e) => setF({ ...cur, site_name: e.target.value })} /><TextField label="Tagline" value={cur.tagline} maxLength={160} onChange={(e) => setF({ ...cur, tagline: e.target.value })} /></div>
        {SLOTS.map((s) => { const a = byId.get(cur.slots[s.key]); const opts = (assets.data ?? []).filter((x) => s.accept(x.mime)); return (
          <div key={s.key} className="grid gap-2 rounded-xl border border-[var(--glass-border)] p-3 sm:grid-cols-[auto_1fr] sm:items-start">
            <div className="grid h-20 w-28 place-items-center rounded-lg bg-[var(--bg-2)]">{a ? <Thumb a={a} className="max-h-16 max-w-24" /> : <span className="text-xs text-[var(--fg)]">Not set</span>}</div>
            <div className="grid gap-2"><label htmlFor={`s-${s.key}`} className="text-sm font-medium">{s.label}</label><p className="text-xs text-[var(--muted)]">{s.help}</p>
              <div className="flex flex-wrap gap-2"><select id={`s-${s.key}`} className="field max-w-xs" value={cur.slots[s.key] ?? ''} onChange={(e) => set(s.key, e.target.value)}><option value="">Not set (built-in)</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select><Button variant="ghost" onClick={() => setUp(up === s.key ? null : s.key)}>{up === s.key ? 'Close' : 'Upload new'}</Button></div>
              {up === s.key && <div className="rounded-lg border border-[var(--glass-border)] p-3"><UploadWithKind kind={s.kind} onCancel={() => setUp(null)} onDone={async (u) => { setUp(null); await assets.reload(); set(s.key, u.id); }} /></div>}
            </div>
          </div>); })}
        <TextField label="Note for the history (optional)" value={cur.note} maxLength={300} onChange={(e) => setF({ ...cur, note: e.target.value })} />
        <div className="grid gap-2 sm:grid-cols-2" aria-label="Preview"><div className="rounded-xl bg-white p-4"><p className="mb-2 text-xs text-slate-500">On light</p>{byId.get(cur.slots.logo_light) ? <Thumb a={byId.get(cur.slots.logo_light)!} className="h-10 w-auto max-w-full border-0" /> : <span className="text-sm text-slate-500">Built-in mark</span>}</div><div className="rounded-xl bg-[#183B63] p-4"><p className="mb-2 text-xs text-[#D8E8FF]">On dark</p>{byId.get(cur.slots.logo_dark ?? cur.slots.logo_light) ? <Thumb a={byId.get(cur.slots.logo_dark ?? cur.slots.logo_light)!} className="h-10 w-auto max-w-full border-0" /> : <span className="text-sm text-[#D8E8FF]">Built-in mark</span>}</div></div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => run(save, 'Draft saved.')} loading={busy} variant="ghost">Save draft</Button>
          <Button disabled={busy || (!draft && !dirty)} onClick={async () => { if (!await confirmDialog('Publish this version to the live site? Visitors will see the new logos straight away. You can restore the previous version afterwards.')) return; if (dirty) { const s = await save(); if (s.error) return setMsg({ kind: 'error', text: err(s.error) }); } await run(() => supabase.rpc('brand_publish'), 'Published.'); }}>Publish</Button>
          {draft && <Button variant="ghost" disabled={busy} onClick={async () => { if (await confirmDialog('Discard the draft?')) void run(() => supabase.rpc('brand_discard_draft'), 'Draft discarded.'); }}>Discard draft</Button>}
        </div>
      </GlassCard>
      <section aria-labelledby="bh"><h2 id="bh" className="mb-2 font-display text-lg font-semibold">History</h2>
        <DataTable label="Brand history" rows={versions.data ?? []} rowId={(v) => v.id} pageSize={6} searchable={false} cols={[
          { key: 'n', label: 'Version', value: (v) => String(v.n) }, { key: 'status', label: 'Status' },
          { key: 'when', label: 'When', value: (v) => v.published_at ?? v.created_at, render: (v) => new Date(v.published_at ?? v.created_at).toLocaleString() },
          { key: 'note', label: 'Note', value: (v) => v.note ?? '' }, { key: 'n_slots', label: 'Images', value: (v) => String(Object.keys(v.slots).length) },
          { key: 'act', label: 'Actions', render: (v) => v.status === 'archived' ? <button className="text-sm underline" onClick={async () => { if (await confirmDialog(`Restore version ${v.n} and make it live now?`)) void run(() => supabase.rpc('brand_rollback', { p_version: v.id }), `Version ${v.n} restored.`); }}>Restore</button> : <span className="text-sm text-[var(--muted)]">{v.status === 'published' ? 'Live' : 'Draft'}</span> },
        ]} />
      </section>
    </div>
  );
}
