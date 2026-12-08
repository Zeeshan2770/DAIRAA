import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { PLATFORM_DEFAULT_NAME, PLATFORM_KINDS, PLATFORM_LABEL, detectPlatform, validatePlatformUrl, type PlatformKind } from '@/lib/meetingUrl';
import { Button, TextField, cx } from '@/ui/primitives';

export type LinkDraft = { key: string; id?: string; platform_kind: PlatformKind; platform_name: string; meeting_url: string; display_label: string; access_instructions: string; is_primary: boolean };
let n = 0;
export const newDraft = (over: Partial<LinkDraft> = {}): LinkDraft => ({ key: `k${Date.now()}-${n++}`, platform_kind: 'zoom', platform_name: PLATFORM_DEFAULT_NAME.zoom, meeting_url: '', display_label: '', access_instructions: '', is_primary: false, ...over });

/** Returns an error message per link key. An empty object means every link is fine. */
export function validateDrafts(rows: LinkDraft[]): Record<string, string> {
  const e: Record<string, string> = {};
  for (const r of rows) {
    if (r.platform_name.trim().length < 2) { e[r.key] = 'Give the platform a name.'; continue; }
    const c = validatePlatformUrl(r.platform_kind, r.meeting_url);
    if (!c.ok) e[r.key] = c.reason;
  }
  return e;
}

export function draftsToPayload(rows: LinkDraft[]) {
  return rows.map((r) => ({ id: r.id ?? null, platform_kind: r.platform_kind, platform_name: r.platform_name.trim(), meeting_url: r.meeting_url.trim(), display_label: r.display_label.trim(), access_instructions: r.access_instructions.trim(), is_primary: r.is_primary }));
}

/** Add, edit, remove, reorder and choose the primary of any number of meeting links. */
export default function MeetingLinksEditor({ rows, onChange, errors }: { rows: LinkDraft[]; onChange: (r: LinkDraft[]) => void; errors: Record<string, string> }) {
  const upd = (key: string, p: Partial<LinkDraft>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const setKind = (r: LinkDraft, kind: PlatformKind) => upd(r.key, { platform_kind: kind, platform_name: !r.platform_name.trim() || r.platform_name === PLATFORM_DEFAULT_NAME[r.platform_kind] ? PLATFORM_DEFAULT_NAME[kind] : r.platform_name });
  const onUrl = (r: LinkDraft, v: string) => { const k = detectPlatform(v); upd(r.key, k && k !== r.platform_kind && r.platform_kind !== 'other' ? { meeting_url: v, platform_kind: k, platform_name: r.platform_name === PLATFORM_DEFAULT_NAME[r.platform_kind] ? PLATFORM_DEFAULT_NAME[k] : r.platform_name } : { meeting_url: v }); };
  const move = (i: number, d: number) => { const b = [...rows]; const j = i + d; if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]]; onChange(b); };
  const remove = (key: string) => { const next = rows.filter((r) => r.key !== key); if (next.length && !next.some((r) => r.is_primary)) next[0] = { ...next[0], is_primary: true }; onChange(next); };
  const add = () => onChange([...rows, newDraft({ is_primary: rows.length === 0 })]);
  return (
    <fieldset className="grid gap-3">
      <legend className="text-xl">Meeting Platforms &amp; Access Links</legend>
      <p className="text-sm text-[var(--muted)]">Add every way students can join: Zoom, Google Meet, Microsoft Teams, YouTube Live or any other platform. Choose one as the primary option. Links stay hidden from students until the class opens.</p>
      {rows.length === 0 && <p className="rounded-xl border border-dashed border-[var(--glass-border)] p-4 text-sm text-[var(--muted)]">No meeting links yet. Add the first one below.</p>}
      <ol className="grid gap-3">
        {rows.map((r, i) => (
          <li key={r.key} className={cx('grid gap-3 rounded-2xl border p-4', r.is_primary ? 'border-forest/50 bg-forest/5' : 'border-[var(--glass-border)] bg-[var(--card)]')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[var(--heading)]">Link {i + 1}{r.is_primary && <span className="ml-2 rounded-full bg-forest px-2 py-0.5 text-xs text-ivory">Primary</span>}</p>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move link ${i + 1} up`} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30"><ArrowUp className="h-4 w-4" aria-hidden /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move link ${i + 1} down`} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-black/5 disabled:opacity-30"><ArrowDown className="h-4 w-4" aria-hidden /></button>
                <button type="button" onClick={() => remove(r.key)} aria-label={`Remove link ${i + 1}`} className="grid h-10 w-10 place-items-center rounded-lg text-[#8A2530] hover:bg-[#B3303A]/10"><Trash2 className="h-4 w-4" aria-hidden /></button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
              <div><label htmlFor={`k-${r.key}`} className="mb-1.5 block text-sm font-medium">Platform</label><select id={`k-${r.key}`} className="field" value={r.platform_kind} onChange={(e) => setKind(r, e.target.value as PlatformKind)}>{PLATFORM_KINDS.map((k) => <option key={k} value={k}>{PLATFORM_LABEL[k]}</option>)}</select></div>
              <TextField label="Platform name" value={r.platform_name} maxLength={60} onChange={(e) => upd(r.key, { platform_name: e.target.value })} hint={r.platform_kind === 'other' ? 'Shown to students, for example "Jitsi".' : 'Shown on the join button.'} />
            </div>
            <TextField label={r.platform_kind === 'youtube' ? 'Stream URL' : 'Meeting URL'} type="url" inputMode="url" value={r.meeting_url} onChange={(e) => onUrl(r, e.target.value)} error={errors[r.key]} placeholder="https://" />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Display label (optional)" value={r.display_label} maxLength={80} onChange={(e) => upd(r.key, { display_label: e.target.value })} hint='For example "Backup link" or "Watch only".' />
              <div><label htmlFor={`i-${r.key}`} className="mb-1.5 block text-sm font-medium">Access instructions (optional)</label><textarea id={`i-${r.key}`} rows={2} maxLength={600} className="field" value={r.access_instructions} onChange={(e) => upd(r.key, { access_instructions: e.target.value })} /><p className="mt-1 text-xs text-[var(--muted)]">Passcodes go here. Shown only after a student presses the join button.</p></div>
            </div>
            <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="radio" name="primary-link" className="h-4 w-4 accent-[#2058A5]" checked={r.is_primary} onChange={() => onChange(rows.map((x) => ({ ...x, is_primary: x.key === r.key })))} />Primary meeting option</label>
          </li>))}
      </ol>
      <div><Button type="button" variant="ghost" onClick={add}><Plus className="h-4 w-4" aria-hidden />{rows.length ? 'Add another platform' : 'Add meeting link'}</Button></div>
    </fieldset>
  );
}
