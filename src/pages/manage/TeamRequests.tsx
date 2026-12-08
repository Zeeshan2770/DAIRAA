import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Button, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import { teamPhotoUrl } from '@/pages/public/OurTeam';

type Look = { id: string; name: string; category?: string };
type Req = { id: string; user_id: string; full_name: string; designation_ids: string[]; group_id: string | null; department_ids: string[]; message: string | null; profiles: { role: string } | { role: string }[] | null; responsibilities: string; bio: string; links: { label: string; url: string }[]; photo_path: string | null; photo_alt: string | null; created_at: string; team_member_id: string | null };
const roleOf = (r: { profiles: { role: string } | { role: string }[] | null }) => (Array.isArray(r.profiles) ? r.profiles[0]?.role : r.profiles?.role);
type Msg = { kind: 'error' | 'success' | 'info'; text: string } | null;
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

/** Members' requests to be listed on the team page. Accepting creates (or updates) their team card; publishing is one tick away. */
export default function TeamRequests({ designations, groups, departments, reload, setMsg }: { designations: Look[]; groups: Look[]; departments: Look[]; reload: () => Promise<void>; setMsg: (m: Msg) => void }) {
  const q = useAsync(async () => unwrap(await supabase.from('team_profile_requests').select('id,user_id,full_name,designation_ids,group_id,department_ids,message,responsibilities,bio,links,photo_path,photo_alt,created_at,team_member_id,profiles!team_profile_requests_user_id_fkey(role)').eq('status', 'pending').order('created_at')) as unknown as Req[], []);
  const [note, setNote] = useState<Record<string, string>>({}); const [pub, setPub] = useState(true); const [lead, setLead] = useState<Record<string, boolean>>({}); const [busy, setBusy] = useState<string | null>(null);
  if (q.loading && !q.data) return <Skeleton className="h-20" />;
  if (!q.data?.length) return null;

  const reqTitles = (r: Req) => r.designation_ids.map((id) => designations.find((d) => d.id === id)).filter((d): d is Look => !!d);
  const isLead = (d: Look) => d.category === 'executive' || d.category === 'directorate';

  async function decide(r: Req, decision: 'approve' | 'reject') {
    setBusy(r.id); setMsg(null);
    try {
      const out = unwrap(await supabase.rpc('review_team_profile', { p_id: r.id, p_decision: decision, p_note: note[r.id] ?? '', p_leadership: !!lead[r.id] })) as { delete_path?: string | null; skipped_leadership?: string[] };
      if (out.delete_path) await supabase.storage.from('team-photos').remove([out.delete_path]);
      let text = decision === 'approve' ? `${r.full_name} was accepted and now has a team card.` : `The request from ${r.full_name} was declined.`;
      if (out.skipped_leadership?.length) text += ` Not given: ${out.skipped_leadership.join(', ')}. Add it in the editor if you want it.`;
      if (decision === 'approve') {
        if (pub) {
          const { data, error } = await supabase.rpc('publish_team_page');
          if (error) text += ` It could not be published yet (${err(error)}). Press Publish when ready.`;
          else { const del = ((data as { delete_paths?: string[] })?.delete_paths ?? []); if (del.length) await supabase.storage.from('team-photos').remove(del); text += ' The team page was published.'; }
        } else text += ' Press Publish when you want it live.';
      }
      setMsg({ kind: 'success', text }); await q.reload(); await reload();
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(null); }
  }

  return (
    <section aria-labelledby="tpr-h" className="grid gap-3">
      <h3 id="tpr-h" className="t-card text-[var(--heading)]">Team page requests <span className="text-sm font-normal text-[var(--muted)]">({q.data.length} waiting)</span></h3>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Publish the team page straight after accepting</label>
      {q.data.map((r) => {
        const src = teamPhotoUrl(r.photo_path);
        return (
          <GlassCard key={r.id} className="grid gap-3 p-4">
            <div className="flex items-start gap-3">
              {src ? <img src={src} alt={r.photo_alt ?? `Photo of ${r.full_name}`} width={72} height={72} className="h-[72px] w-[72px] rounded-full object-cover" /> : <span aria-hidden className="grid h-[72px] w-[72px] place-items-center rounded-full bg-black/5 text-sm text-[var(--muted)]">No photo</span>}
              <div className="min-w-0"><div className="font-semibold">{r.full_name}</div>
                <div className="text-sm text-[var(--muted)]">{roleOf(r) ? <span className="capitalize">{roleOf(r)}</span> : null}{r.team_member_id ? ' · update to an existing card (titles, group and departments stay as you set them)' : ''}</div>
                <dl className="mt-1 grid gap-0.5 text-sm">
                  <div><dt className="inline font-medium">Applying as: </dt><dd className="inline">{reqTitles(r).length ? reqTitles(r).map((d, i) => <span key={d.id}>{i ? ', ' : ''}{d.name}{isLead(d) ? ' (leadership)' : ''}</span>) : 'no title chosen (will be “Team Member”)'}</dd></div>
                  {r.group_id && <div><dt className="inline font-medium">Group: </dt><dd className="inline">{groups.find((g) => g.id === r.group_id)?.name ?? '—'}</dd></div>}
                  {r.department_ids.length > 0 && <div><dt className="inline font-medium">Departments: </dt><dd className="inline">{r.department_ids.map((id) => departments.find((x) => x.id === id)?.name).filter(Boolean).join(', ')}</dd></div>}
                </dl>
                {r.responsibilities && <p className="mt-1 text-sm">{r.responsibilities}</p>}</div>
            </div>
            {r.bio && <p className="whitespace-pre-line text-sm">{r.bio}</p>}
            {r.links.length > 0 && <ul className="flex flex-wrap gap-2 text-sm">{r.links.map((l) => <li key={l.url}><a className="underline" href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.label}</a></li>)}</ul>}
            {r.message && <p className="rounded-lg bg-black/5 p-2 text-sm"><span className="font-medium">Their note: </span>{r.message}</p>}
            {!r.team_member_id && reqTitles(r).some(isLead) && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={!!lead[r.id]} onChange={(e) => setLead({ ...lead, [r.id]: e.target.checked })} /> Also give the leadership title(s) they asked for. Left unticked, only their everyday titles are applied.</label>}
            <p className="text-xs text-[var(--muted)]">They confirmed they agree to be listed publicly and are 18 or older. Sent {new Date(r.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>
            <TextField label="Note to them (shown if you decline)" value={note[r.id] ?? ''} maxLength={300} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void decide(r, 'approve')} loading={busy === r.id}><Check className="h-4 w-4" aria-hidden /> Accept</Button>
              <Button variant="ghost" onClick={() => void decide(r, 'reject')} disabled={busy === r.id}><X className="h-4 w-4" aria-hidden /> Decline</Button>
            </div>
          </GlassCard>
        );
      })}
    </section>
  );
}
