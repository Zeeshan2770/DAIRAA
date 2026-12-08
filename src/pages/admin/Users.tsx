import { confirmDialog } from '@/ui/enterprise';
import { useEffect, useState } from 'react';
import { Download, UserCog } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { toCsv, downloadCsv } from '@/lib/csv';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, SelectField, TextField } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';
import { useProfilePhoto } from '@/lib/profilePhoto';

type Full = { id: string; avatar_path: string | null; avatar_url: string | null; headline: string | null; bio: string | null; city: string | null; country: string | null; institution: string | null; education_level: string | null; skills: string[]; academic_interests: string[]; areas_of_interest: string[]; opportunity_preferences: string[]; preferred_language: string | null; profile_visibility: string; updated_at: string };
const FULL_COLS = 'id,avatar_path,avatar_url,headline,bio,city,country,institution,education_level,skills,academic_interests,areas_of_interest,opportunity_preferences,preferred_language,profile_visibility,updated_at';
const initials = (n: string | null) => (n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');

/** Round member photo (private bucket, short-lived address). Falls back to initials. */
function Avatar({ path, name, size = 40 }: { path: string | null | undefined; name: string | null; size?: number }) {
  const url = useProfilePhoto(path);
  return url
    ? <img src={url} alt={name ? `Photo of ${name}` : ''} width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-[var(--glass-bg)] text-xs font-semibold text-[var(--muted)]" style={{ width: size, height: size }}>{initials(name)}</span>;
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="grid grid-cols-[9rem_1fr] gap-2 text-sm"><dt className="text-[var(--muted)]">{k}</dt><dd className="min-w-0 break-words">{v || '—'}</dd></div>;
const list = (a: string[] | null | undefined) => (a && a.length ? a.join(', ') : '');

type U = { id: string; full_name: string | null; email: string | null; role: string; status: string; is_minor: boolean; mentor_approved: boolean; messaging_restricted: boolean; created_at: string; total: number };
type Change = { id: number; at: string; actor_name: string | null; detail: Record<string, { from: unknown; to: unknown } | string> };
const PAGE = 20; const ROLES = ['student', 'mentor', 'volunteer', 'coordinator', 'admin'];
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

export default function Users() {
  const { profile } = useAuth();
  const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [role, setRole] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(0);
  const [sel, setSel] = useState<U | null>(null); const [msg, setMsg] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  const list = useAsync(async () => unwrap(await supabase.rpc('admin_list_users', { p_search: dq || null, p_role: role || null, p_status: status || null, p_limit: PAGE, p_offset: page * PAGE })) as U[], [dq, role, status, page]);
  const rows = list.data ?? []; const total = rows[0]?.total ?? 0;
  const ids = rows.map((r) => r.id).join(',');
  const paths = useAsync(async () => { if (!ids) return {} as Record<string, string | null>; const d = unwrap(await supabase.from('profiles').select('id,avatar_path').in('id', ids.split(','))) as { id: string; avatar_path: string | null }[]; return Object.fromEntries(d.map((x) => [x.id, x.avatar_path])); }, [ids]);

  async function exportCsv() {
    setMsg(null);
    try {
      const all: U[] = [];
      for (let off = 0; off < 5000; off += 100) {
        const part = unwrap(await supabase.rpc('admin_list_users', { p_search: dq || null, p_role: role || null, p_status: status || null, p_limit: 100, p_offset: off })) as U[];
        all.push(...part); if (part.length < 100) break;
      }
      await supabase.rpc('admin_log_export', { p_what: 'users', p_rows: all.length });
      downloadCsv(`daira-users-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['Name', 'Email', 'Role', 'Status', 'Under 18', 'Approved mentor', 'Messaging restricted', 'Joined'], all.map((u) => [u.full_name, u.email, u.role, u.status, u.is_minor, u.mentor_approved, u.messaging_restricted, u.created_at])));
      setMsg({ kind: 'success', text: `Exported ${all.length} account${all.length === 1 ? '' : 's'}${all.length >= 5000 ? ' (stopped at the 5,000 limit; narrow the filter for the rest)' : ''}. The export was recorded in the audit log.` });
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); }
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="t-admin-title text-[var(--heading)]">Users</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Search, filter and manage every account. Role and status changes need a written reason and are recorded in the audit log. You cannot change your own role.</p></div>
        <Button variant="ghost" onClick={exportCsv}><Download className="h-4 w-4" aria-hidden /> Export CSV</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Role" value={role} onChange={(e) => { setRole(e.target.value); setPage(0); }} options={[{ value: '', label: 'All roles' }, ...ROLES.map((r) => ({ value: r, label: r }))]} />
        <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} options={[{ value: '', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'pending', label: 'Pending' }]} />
      </div>
      {list.error && <Banner kind="error">{list.error}</Banner>}
      <DataTable label="users" rows={rows} rowId={(u) => u.id} pageSize={PAGE} server={{ total, page, onPage: setPage, query: q, onQuery: setQ, loading: list.loading }} cols={[
        { key: 'photo', label: 'Photo', render: (u) => <Avatar path={paths.data?.[u.id]} name={u.full_name} /> },
        { key: 'full_name', label: 'Name', value: (u) => u.full_name || 'Unnamed' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' },
        { key: 'status', label: 'Status', render: (u) => <span className={u.status === 'active' ? 'text-[#0f7a4f]' : u.status === 'suspended' ? 'text-[#B3303A]' : 'text-[#8a5f0a]'}>{u.status}</span> },
        { key: 'flags', label: 'Flags', value: (u) => [u.is_minor && 'under 18', u.mentor_approved && 'approved mentor', u.messaging_restricted && 'messaging restricted'].filter(Boolean).join(', ') || '—' },
        { key: 'created_at', label: 'Joined', value: (u) => u.created_at, render: (u) => new Date(u.created_at).toLocaleDateString() },
        { key: 'act', label: 'Actions', render: (u) => <button className="inline-flex items-center gap-1 text-sm underline" onClick={() => { setSel(u); setMsg(null); }} aria-label={`Manage ${u.full_name || u.email || 'account'}`}><UserCog className="h-3.5 w-3.5" aria-hidden /> Manage</button> },
      ]} />
      {sel && <Editor key={sel.id} u={sel} self={sel.id === profile?.id} onClose={() => setSel(null)} onSaved={async (t) => { setSel(null); setMsg({ kind: 'success', text: t }); await list.reload(); }} />}
    </div>
  );
}

function Editor({ u, self, onClose, onSaved }: { u: U; self: boolean; onClose: () => void; onSaved: (t: string) => void }) {
  const [role, setRole] = useState(u.role); const [status, setStatus] = useState(u.status); const [reason, setReason] = useState('');
  const [minor, setMinor] = useState(u.is_minor); const [approved, setApproved] = useState(u.mentor_approved); const [restr, setRestr] = useState(u.messaging_restricted);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const hist = useAsync(async () => unwrap(await supabase.from('admin_audit').select('id,at,detail,actor_profile:profiles!admin_audit_actor_fkey(full_name)').eq('target', u.id).eq('action', 'user.change').order('at', { ascending: false }).limit(10)) as unknown as (Omit<Change, 'actor_name'> & { actor_profile: { full_name: string | null } | null })[], [u.id]);
  const full = useAsync(async () => { const [p, l] = await Promise.all([supabase.from('profiles').select(FULL_COLS).eq('id', u.id).maybeSingle(), supabase.from('profile_links').select('platform,url').eq('user_id', u.id).order('display_order')]); return { p: unwrap(p) as Full | null, links: (unwrap(l) ?? []) as { platform: string; url: string }[] }; }, [u.id]);
  const accessChanged = role !== u.role || status !== u.status;
  async function save() {
    setError('');
    if (accessChanged && reason.trim().length < 5) return setError('Write a reason of at least 5 characters for the role or status change.');
    if (role === 'admin' && u.role !== 'admin' && !await confirmDialog('Give this person full administrator access?')) return;
    setBusy(true);
    try {
      if (accessChanged) unwrap(await supabase.rpc('admin_set_user_access', { p_user: u.id, p_role: role, p_status: status, p_reason: reason.trim() }));
      if (minor !== u.is_minor || approved !== u.mentor_approved) unwrap(await supabase.from('profiles').update({ is_minor: minor, mentor_approved: approved }).eq('id', u.id));
      if (restr !== u.messaging_restricted) unwrap(await supabase.rpc('restrict_user_messaging', { u: u.id, restrict: restr, why: reason.trim() || 'Updated from Users admin' }));
      onSaved('Saved. The change was recorded in the audit log.');
    } catch (e) { setError(err(e)); } finally { setBusy(false); }
  }
  return (
    <GlassCard strong className="grid gap-3 p-4" role="form" aria-label={`Manage ${u.full_name || 'account'}`}>
      <div className="flex items-start justify-between gap-2"><div><h2 className="t-card">{u.full_name || 'Unnamed member'}</h2><p className="text-sm text-[var(--muted)]">{u.email}</p></div><button className="text-sm underline" onClick={onClose}>Close</button></div>
      <section aria-labelledby="fp" className="grid gap-3 rounded-xl border border-[var(--glass-border)] p-3">
        <h3 id="fp" className="text-sm font-semibold">Full profile</h3>
        {full.loading && !full.data ? <p className="text-sm text-[var(--muted)]">Loading profile…</p> : full.data?.p ? (
          <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
            <Avatar path={full.data.p.avatar_path} name={u.full_name} size={112} />
            <dl className="grid gap-1.5">
              <Row k="Name" v={u.full_name} /><Row k="Email" v={u.email} /><Row k="Role" v={u.role} /><Row k="Headline" v={full.data.p.headline} /><Row k="About" v={full.data.p.bio} />
              <Row k="City" v={full.data.p.city} /><Row k="Country" v={full.data.p.country} /><Row k="School / institution" v={full.data.p.institution} /><Row k="Education level" v={full.data.p.education_level} />
              <Row k="Skills" v={list(full.data.p.skills)} /><Row k="Academic interests" v={list(full.data.p.academic_interests)} /><Row k="Areas of interest" v={list(full.data.p.areas_of_interest)} /><Row k="Looking for" v={list(full.data.p.opportunity_preferences)} />
              <Row k="Language" v={full.data.p.preferred_language} /><Row k="Profile visibility" v={full.data.p.profile_visibility === 'members' ? 'Signed-in members' : 'Private'} />
              <Row k="Links" v={full.data.links.length ? <span className="flex flex-wrap gap-x-3">{full.data.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="underline">{l.platform}</a>)}</span> : ''} />
              <Row k="Joined" v={new Date(u.created_at).toLocaleDateString()} /><Row k="Last profile update" v={new Date(full.data.p.updated_at).toLocaleString()} />
            </dl>
          </div>
        ) : <p className="text-sm text-[var(--muted)]">No profile data found.</p>}
      </section>
      {error && <Banner kind="error">{error}</Banner>}
      {self && <Banner kind="info">This is your own account. Role and status can only be changed by another administrator.</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Role" value={role} disabled={self} onChange={(e) => setRole(e.target.value)} options={ROLES.map((r) => ({ value: r, label: r }))} />
        <SelectField label="Account status" value={status} disabled={self} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'pending', label: 'Pending' }]} />
      </div>
      {[['Under 18 (stricter safeguarding)', minor, setMinor], ['Approved mentor', approved, setApproved], ['Messaging restricted', restr, setRestr]].map(([l, v, set]) => (
        <label key={l as string} className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={v as boolean} onChange={(e) => (set as (b: boolean) => void)(e.target.checked)} /> {l as string}</label>))}
      <TextField label={accessChanged ? 'Reason (required for role or status changes)' : 'Reason (optional)'} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2"><Button onClick={save} loading={busy}>Save changes</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
      <section aria-labelledby="uh"><h3 id="uh" className="mb-1 text-sm font-semibold">Recent changes to this account</h3>
        {!hist.data?.length ? <p className="text-sm text-[var(--muted)]">No recorded changes.</p> : <ul className="grid gap-1 text-sm">{hist.data.map((h) => <li key={h.id}>{new Date(h.at).toLocaleString()} · {h.actor_profile?.full_name || 'An administrator'}: {Object.entries(h.detail).filter(([k]) => k !== 'reason').map(([k, v]) => `${k.replace(/_/g, ' ')} ${(v as { from: unknown }).from} → ${(v as { to: unknown }).to}`).join(', ')}{typeof h.detail.reason === 'string' ? ` (“${h.detail.reason}”)` : ''}</li>)}</ul>}
      </section>
    </GlassCard>
  );
}
