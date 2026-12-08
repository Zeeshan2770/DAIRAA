import { confirmDialog, promptDialog } from '@/ui/enterprise';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAsync, unwrap, fmtDateTime } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';
import CreditCard from '@/credits/CreditCard';
import { CATEGORY_LABEL, fetchCredits, type Contributor, type CreditConfig } from '@/credits/useCredits';

type Audit = { id: number; table_name: string; action: string; changed_at: string };
const PREFIXES = ['Developed by', 'Powered by', 'Designed by', 'Built by'];

export default function CreditManager() {
  const cfg = useAsync(fetchCredits, []);
  const audit = useAsync(async () => unwrap(await supabase.from('credit_audit_logs').select('id,table_name,action,changed_at').order('changed_at', { ascending: false }).limit(15)) as Audit[], []);
  const [msg, setMsg] = useState<{ k: 'error' | 'success'; t: string } | null>(null);
  const [draft, setDraft] = useState<CreditConfig | null>(null);
  useEffect(() => { if (cfg.data) setDraft(cfg.data); }, [cfg.data]);

  const ok = async (p: PromiseLike<{ error: { message: string } | null }>, text = 'Saved.') => {
    const { error } = await p;
    setMsg(error ? { k: 'error', t: error.message } : { k: 'success', t: text });
    await Promise.all([cfg.reload(), audit.reload()]);
    return !error;
  };

  if (!draft) return <div className="grid gap-4"><h1 className="t-admin-title text-[var(--heading)]">Credit manager</h1><Skeleton className="h-64" /></div>;
  const upd = (patch: Partial<CreditConfig['profile']>) => setDraft({ ...draft, profile: { ...draft.profile, ...patch } });
  const updD = (patch: Partial<CreditConfig['display']>) => setDraft({ ...draft, display: { ...draft.display, ...patch } });

  async function saveSettings() {
    for (const [label, url] of [['Website', draft!.profile.website_url]] as const) if (url && !validateExternalLink(url).ok) return setMsg({ k: 'error', t: `${label} link is not valid.` });
    await ok(supabase.from('credit_profiles').update(draft!.profile).eq('id', 1));
    await ok(supabase.from('credit_display_settings').update(draft!.display).eq('id', 1), 'Display settings saved.');
  }
  async function addContributor() {
    const name = await promptDialog('Use their real name.', { title: 'Contributor name', required: true, minLength: 2, maxLength: 80, confirmLabel: 'Add' });
    if (!name) return;
    await ok(supabase.from('credit_contributors').insert({ display_name: name.trim(), display_order: draft!.contributors.length, enabled: false }), 'Contributor added (hidden until you enable them).');
  }
  async function move(c: Contributor, d: -1 | 1) {
    const list = [...draft!.contributors]; const i = list.findIndex((x) => x.id === c.id); const j = i + d; if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await Promise.all(list.map((x, n) => supabase.from('credit_contributors').update({ display_order: n }).eq('id', x.id)));
    await Promise.all([cfg.reload(), audit.reload()]);
  }

  const previewCfg: CreditConfig = { ...draft, contributors: draft.contributors.filter((c) => c.enabled) };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div><h1 className="t-admin-title text-[var(--heading)]">Credit manager</h1><p className="text-sm text-[var(--muted)]">Attribution shown across DAIRA. Only list people and roles that are accurate and authorised. Every change is recorded in the audit history.</p></div>
      {msg && <Banner kind={msg.k}>{msg.t}</Banner>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <GlassCard strong className="grid gap-4 p-5">
            <h2 className="t-card">Display</h2>
            <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={draft.display.enabled} onChange={(e) => updD({ enabled: e.target.checked })} />Show the credit box to visitors</label>
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField label="Attribution" value={draft.profile.attribution_prefix} onChange={(e) => upd({ attribution_prefix: e.target.value })} options={PREFIXES.map((p) => ({ value: p, label: p }))} />
              <SelectField label="Default mode" value={draft.display.default_mode} onChange={(e) => updD({ default_mode: e.target.value as 'compact' })} options={[{ value: 'compact', label: 'Compact' }, { value: 'expanded', label: 'Expanded' }]} />
              <SelectField label="Placement" value={draft.display.placement} onChange={(e) => updD({ placement: e.target.value as 'footer' })} options={[{ value: 'bottom_right', label: 'Bottom right' }, { value: 'bottom_left', label: 'Bottom left' }, { value: 'footer', label: 'Page footer' }]} />
            </div>
            <TextField label="Visible on pages" value={draft.display.visible_pages.join(', ')} onChange={(e) => updD({ visible_pages: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} hint="Use * for every page, or route prefixes such as /app/student, /app/live." />
            <div><label className="mb-1.5 block text-sm font-medium" htmlFor="pd">Project description</label><textarea id="pd" rows={2} className="field" value={draft.profile.project_description ?? ''} onChange={(e) => upd({ project_description: e.target.value })} /></div>
            <div className="grid gap-4 sm:grid-cols-2"><TextField label="Copyright text" value={draft.profile.copyright_text ?? ''} onChange={(e) => upd({ copyright_text: e.target.value })} /><TextField label="Website" type="url" value={draft.profile.website_url ?? ''} onChange={(e) => upd({ website_url: e.target.value })} /></div>
            <Button onClick={saveSettings} className="w-fit">Save display settings</Button>
          </GlassCard>

          <div className="flex items-center justify-between"><h2 className="t-card">Contributors</h2><Button variant="ghost" onClick={addContributor}><Plus className="h-4 w-4" />Add contributor</Button></div>
          {draft.contributors.length === 0 && <GlassCard className="p-6 text-sm text-[var(--muted)]">No contributors yet. The credit box stays hidden until you add and enable at least one.</GlassCard>}
          {draft.contributors.map((c, i) => <ContributorEditor key={c.id} c={c} first={i === 0} last={i === draft.contributors.length - 1} onMove={(d) => move(c, d)} ok={ok} setMsg={setMsg} />)}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5 lg:sticky lg:top-24">
          <GlassCard strong className="p-4"><h2 className="t-label text-[var(--muted)] mb-3 ">Live preview</h2>
            {previewCfg.contributors.length ? <div><p className="mb-3 text-xs"><span className="text-[var(--muted)]">{draft.profile.attribution_prefix}</span> <b>{previewCfg.contributors.map((c) => c.display_name).join(', ')}</b></p><CreditCard cfg={previewCfg} expanded /></div> : <p className="text-sm text-[var(--muted)]">Enable a contributor to preview.</p>}</GlassCard>
          <GlassCard className="p-4"><h2 className="t-label text-[var(--muted)] mb-2 ">Audit history</h2>
            {audit.data?.length ? <ul className="grid gap-1.5 text-xs">{audit.data.map((a) => <li key={a.id} className="flex justify-between gap-2"><span>{a.action.toLowerCase()} · {a.table_name.replace('credit_', '')}</span><span className="text-[var(--muted)]">{fmtDateTime(a.changed_at)}</span></li>)}</ul> : <p className="text-xs text-[var(--muted)]">No changes recorded.</p>}</GlassCard>
        </div>
      </div>
    </div>
  );
}

function ContributorEditor({ c, first, last, onMove, ok, setMsg }: { c: Contributor; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; ok: (p: PromiseLike<{ error: { message: string } | null }>, t?: string) => Promise<boolean>; setMsg: (m: { k: 'error'; t: string }) => void }) {
  const [f, setF] = useState({ display_name: c.display_name, headline: c.headline ?? '', profile_url: c.profile_url ?? '', portfolio_url: c.portfolio_url ?? '', website_url: c.website_url ?? '', socials: c.social_links.map((s) => `${s.label}|${s.url}`).join('\n'), category: '', description: '' });
  const [uploading, setUploading] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function save() {
    const links: { label: string; url: string }[] = [];
    for (const line of f.socials.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const [label, ...rest] = line.split('|'); const v = validateExternalLink(rest.join('|'));
      if (!label || !v.ok) return setMsg({ k: 'error', t: `Social link “${line}” must look like Label|https://…` });
      links.push({ label: label.trim().slice(0, 30), url: v.url });
    }
    for (const [n, u] of [['Profile', f.profile_url], ['Portfolio', f.portfolio_url], ['Website', f.website_url]] as const) if (u && !validateExternalLink(u).ok) return setMsg({ k: 'error', t: `${n} link is not valid.` });
    await ok(supabase.from('credit_contributors').update({ display_name: f.display_name.trim(), headline: f.headline || null, profile_url: f.profile_url || null, portfolio_url: f.portfolio_url || null, website_url: f.website_url || null, social_links: links }).eq('id', c.id));
  }
  async function avatar(file: File | undefined) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) return setMsg({ k: 'error', t: 'Use a PNG, JPEG or WebP image under 2 MB.' });
    setUploading(true);
    const path = `${c.id}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
    const up = await supabase.storage.from('credit-avatars').upload(path, file, { contentType: file.type });
    if (up.error) setMsg({ k: 'error', t: up.error.message });
    else await ok(supabase.from('credit_contributors').update({ avatar_url: supabase.storage.from('credit-avatars').getPublicUrl(path).data.publicUrl }).eq('id', c.id), 'Avatar updated.');
    setUploading(false);
  }

  return (
    <GlassCard className="grid gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={c.enabled} onChange={(e) => void ok(supabase.from('credit_contributors').update({ enabled: e.target.checked }).eq('id', c.id), e.target.checked ? 'Contributor is now visible.' : 'Contributor hidden.')} />Visible</label>
        <div className="flex"><button className="rounded-lg p-2 hover:bg-black/5 disabled:opacity-30" disabled={first} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button><button className="rounded-lg p-2 hover:bg-black/5 disabled:opacity-30" disabled={last} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
          <button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label="Delete contributor" onClick={async () => { if (await confirmDialog(`Remove ${c.display_name} from the credits?`)) void ok(supabase.from('credit_contributors').delete().eq('id', c.id), 'Removed.'); }}><Trash2 className="h-4 w-4" /></button></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Name" value={f.display_name} onChange={(e) => set('display_name', e.target.value)} /><TextField label="Headline" value={f.headline} onChange={(e) => set('headline', e.target.value)} />
        <TextField label="Profile link" type="url" value={f.profile_url} onChange={(e) => set('profile_url', e.target.value)} /><TextField label="Portfolio link" type="url" value={f.portfolio_url} onChange={(e) => set('portfolio_url', e.target.value)} />
        <TextField label="Website" type="url" value={f.website_url} onChange={(e) => set('website_url', e.target.value)} />
        <div><label className="mb-1.5 block text-sm font-medium" htmlFor={`av-${c.id}`}>Avatar</label><input id={`av-${c.id}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(e) => void avatar(e.target.files?.[0])} className="text-sm" /></div></div>
      <div><label className="mb-1.5 block text-sm font-medium" htmlFor={`so-${c.id}`}>Social links (one per line: Label|https://…)</label><textarea id={`so-${c.id}`} rows={2} className="field" value={f.socials} onChange={(e) => set('socials', e.target.value)} /></div>
      <div><p className="mb-1.5 text-sm font-medium">Contribution roles</p>
        <ul className="mb-2 flex flex-wrap gap-2">{c.credit_contributions.map((k) => <li key={k.id} className="flex items-center gap-1 rounded-full bg-sage px-3 py-1 text-xs font-medium text-forest">{CATEGORY_LABEL[k.category]}<button aria-label={`Remove ${CATEGORY_LABEL[k.category]}`} onClick={() => void ok(supabase.from('credit_contributions').delete().eq('id', k.id), 'Role removed.')}>×</button></li>)}</ul>
        <div className="flex gap-2"><select className="field" value={f.category} onChange={(e) => set('category', e.target.value)} aria-label="Add role"><option value="">Add a role…</option>{Object.entries(CATEGORY_LABEL).filter(([k]) => !c.credit_contributions.some((x) => x.category === k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <Button variant="ghost" disabled={!f.category} onClick={async () => { if (await ok(supabase.from('credit_contributions').insert({ contributor_id: c.id, category: f.category }), 'Role added.')) set('category', ''); }}>Add</Button></div></div>
      <Button onClick={save} className="w-fit">Save contributor</Button>
    </GlassCard>
  );
}
