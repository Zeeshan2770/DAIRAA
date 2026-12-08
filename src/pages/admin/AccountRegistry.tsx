import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, ShieldCheck, UserPlus, UserX, UserCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton } from '@/ui/primitives';
import { StatusBadge, type Tone } from '@/dashboards/ui';

type Row = { user_id: string; full_name: string; email: string | null; role: string; category: string; status: string; method: string; registered_at: string; last_sign_in_at: string | null;
  invitation_status: string; invite_count: number; email_confirmed: boolean; password_set: boolean; last_activity_at: string | null };
type Detail = Row & { invited_at: string | null; last_reset_requested_at: string | null; reset_count: number; invited_by_name: string | null; mentor_approved: boolean; is_minor: boolean;
  events: { at: string; event: string; detail: Record<string, unknown>; actor: string | null }[] | null };

const METHODS: Record<string, string> = { self_registered: 'Registered independently', admin_created: 'Created by an administrator', invitation: 'Invitation link (older accounts)', mentor_application: 'Through a mentor application', linked: 'Linked existing account' };
const CATEGORIES = ['super_admin', 'admin', 'co_founder', 'coordinator', 'mentor', 'faculty', 'volunteer', 'student', 'other'];
const ROLES = ['student', 'mentor', 'volunteer', 'coordinator', 'admin'];
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const when = (s: string | null) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const PERMS: [string, string][] = [['view_accounts', 'View account records'], ['create_accounts', 'Create accounts'], ['link_accounts', 'Link existing accounts'], ['manage_roles', 'Manage account roles and these permissions'],
  ['reset_passwords', 'Initiate password resets'], ['suspend_accounts', 'Suspend accounts'], ['reactivate_accounts', 'Reactivate accounts'], ['view_audit', 'View security audit logs']];
const PAGE = 25;

export default function AccountRegistry() {
  const [mine, setMine] = useState<string[] | null>(null);
  const [f, setF] = useState({ q: '', category: '', method: '', state: '', sort: 'registered_at', desc: true });
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; rows: Row[] } | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { void supabase.rpc('my_account_perms').then(({ data: d }) => setMine((d as string[]) ?? [])); }, []);
  const load = useCallback(async () => {
    setLoadErr('');
    const { data: d, error } = await supabase.rpc('list_accounts', { p_search: f.q || null, p_category: f.category || null, p_method: f.method || null, p_state: f.state || null, p_sort: f.sort, p_desc: f.desc, p_limit: PAGE, p_offset: page * PAGE });
    if (error) { setLoadErr(error.message); setData(null); } else setData(d as { total: number; rows: Row[] });
  }, [f, page]);
  useEffect(() => { if (mine?.includes('view_accounts')) { const t = setTimeout(() => void load(), f.q ? 250 : 0); return () => clearTimeout(t); } }, [load, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (p: Partial<typeof f>) => { setPage(0); setF((x) => ({ ...x, ...p })); };

  if (mine === null) return <div className="p-6"><Skeleton className="h-24" /></div>;
  if (!mine.includes('view_accounts')) return <div className="mx-auto max-w-2xl p-6"><Banner kind="info">You do not have permission to view account records. Ask an administrator who manages vault permissions.</Banner></div>;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="t-admin-title text-[var(--heading)]">Account &amp; credential vault</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Every sign-in on DAIRA, how it was created and what has been done to it. Accounts you create are active immediately. No passwords are stored or shown here: Supabase keeps the credentials, and anyone can be sent a password-reset e-mail.</p></div>
        {mine.includes('create_accounts') && <Link to="/app/accounts" className="btn-ghost"><UserPlus className="h-4 w-4" aria-hidden /> Create accounts</Link>}
      </div>
      <GlassCard className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2"><label htmlFor="acq" className="mb-1.5 block text-sm font-medium">Search</label><input id="acq" type="search" className="field" placeholder="Name, e-mail or account ID" value={f.q} onChange={(e) => upd({ q: e.target.value })} /></div>
        <SelectField label="Category" value={f.category} onChange={(e) => upd({ category: e.target.value })} options={[{ value: '', label: 'All' }, ...CATEGORIES.map((c) => ({ value: c, label: label(c) }))]} />
        <SelectField label="How created" value={f.method} onChange={(e) => upd({ method: e.target.value })} options={[{ value: '', label: 'All' }, ...Object.entries(METHODS).map(([v, l]) => ({ value: v, label: l }))]} />
        <SelectField label="State" value={f.state} onChange={(e) => upd({ state: e.target.value })} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'awaiting_activation', label: 'Not activated yet' }, { value: 'no_password', label: 'No password set' }, { value: 'never_signed_in', label: 'Never signed in' }]} />
        <SelectField label="Sort by" value={f.sort} onChange={(e) => upd({ sort: e.target.value })} options={[{ value: 'registered_at', label: 'Registered' }, { value: 'full_name', label: 'Name' }, { value: 'last_sign_in_at', label: 'Last sign-in' }, { value: 'last_activity_at', label: 'Last credential activity' }, { value: 'role', label: 'Role' }]} />
        <SelectField label="Order" value={f.desc ? 'd' : 'a'} onChange={(e) => upd({ desc: e.target.value === 'd' })} options={[{ value: 'd', label: 'Newest / largest first' }, { value: 'a', label: 'Oldest / smallest first' }]} />
      </GlassCard>
      {loadErr && <Banner kind="error">{loadErr}</Banner>}
      {!data && !loadErr ? <Skeleton className="h-40" /> : data && !data.rows.length ? <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="No accounts match" body="Change the search or filters." /> : data && (
        <GlassCard className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">Accounts</caption>
            <thead><tr className="border-b border-[var(--line)] text-xs uppercase tracking-wide text-[var(--muted)]">{['Person', 'Category / role', 'How created', 'Registered', 'Last sign-in', 'State'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.user_id} className="border-b border-[var(--line)] last:border-0 hover:bg-black/[0.03]">
                <td className="px-3 py-2"><button type="button" onClick={() => setOpen(r.user_id)} className="text-left font-medium text-forest hover:underline">{r.full_name || '(no name)'}</button><div className="text-xs text-[var(--muted)]">{r.email ?? 'no e-mail'}</div></td>
                <td className="px-3 py-2">{label(r.category)}<div className="text-xs capitalize text-[var(--muted)]">{r.role}</div></td>
                <td className="px-3 py-2">{METHODS[r.method] ?? r.method}</td>
                <td className="px-3 py-2">{when(r.registered_at)}</td>
                <td className="px-3 py-2">{when(r.last_sign_in_at)}</td>
                <td className="px-3 py-2"><div className="flex flex-wrap gap-1"><StatusBadge tone={r.status === 'active' ? 'success' : 'danger'}>{label(r.status)}</StatusBadge>
                  {!r.email_confirmed && <StatusBadge tone="warning">E-mail not confirmed</StatusBadge>}</div></td>
              </tr>))}</tbody>
          </table>
          <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-3 py-2 text-sm"><span>{data.total} account{data.total === 1 ? '' : 's'}</span>
            <div className="flex items-center gap-2"><Button variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button><span>Page {page + 1} of {pages}</span><Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button></div></div>
        </GlassCard>
      )}
      {open && <DetailPanel id={open} perms={mine} onClose={() => setOpen(null)} onChanged={() => void load()} />}
      {mine.includes('manage_roles') && <Permissions />}
    </div>
  );
}

function DetailPanel({ id, perms, onClose, onChanged }: { id: string; perms: string[]; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [role, setRole] = useState(''); const [cat, setCat] = useState(''); const [reason, setReason] = useState('');
  const [extra, setExtra] = useState<string[] | null>(null); const [extraSel, setExtraSel] = useState<string[]>([]);
  const loadExtra = useCallback(async () => { if (!perms.includes('view_accounts')) return; const { data } = await supabase.rpc('account_extra_roles_of', { p_user: id }); const x = Array.isArray(data) ? (data as string[]) : []; setExtra(x); setExtraSel(x); }, [id, perms]);
  useEffect(() => { setExtra(null); void loadExtra(); }, [loadExtra]);
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('account_detail', { p_user: id }); if (error) setMsg({ kind: 'error', text: error.message }); else { const x = data as Detail; setD(x); setRole(x.role); setCat(x.category); } }, [id]);
  useEffect(() => { setD(null); setMsg(null); void load(); }, [load]);

  async function run(name: string, fn: () => Promise<{ error?: { message?: string } | null }>, ok: string) {
    setBusy(name); setMsg(null);
    try { const r = await fn(); if (r.error) throw new Error(r.error.message); setMsg({ kind: 'success', text: ok }); await load(); onChanged(); } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(''); }
  }
  const fn = (action: string) => async () => {
    const { data, error } = await supabase.functions.invoke('account-admin', { body: { action, user_id: id, redirect_to: `${window.location.origin}/login` } });
    return { error: error ? { message: (data as { error?: string } | null)?.error ?? 'The e-mail service did not respond.' } : (data as { error?: string } | null)?.error ? { message: (data as { error: string }).error } : null };
  };
  if (!d) return <GlassCard className="p-4">{msg ? <Banner kind={msg.kind}>{msg.text}</Banner> : <Skeleton className="h-24" />}</GlassCard>;
  const needReason = reason.trim().length < 3;
  return (
    <GlassCard strong className="grid gap-4 p-4 sm:p-5" aria-label="Account details">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl">{d.full_name || '(no name)'}</h2><p className="text-sm text-[var(--muted)]">{d.email} · ID <code className="break-all text-xs">{d.user_id}</code></p></div><Button variant="ghost" onClick={onClose}>Close</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {([['Category', label(d.category)], ['Role', label(d.role)], ['Account status', label(d.status)], ['How created', METHODS[d.method] ?? d.method], ['Registered', when(d.registered_at)], ['Last sign-in', when(d.last_sign_in_at)],
          ['E-mail confirmed', d.email_confirmed ? 'Yes' : 'No'], ['Password set up', d.password_set ? 'Yes' : 'Not yet'],
          ['Password resets requested', `${d.reset_count}${d.last_reset_requested_at ? `, last ${when(d.last_reset_requested_at)}` : ''}`], ['Profile', d.is_minor ? 'Under 18' : 'Adult']] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-xs text-[var(--muted)]">{k}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>
      <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3">
        <h3 className="font-sans text-sm font-semibold">Actions</h3>
        <div className="flex flex-wrap gap-2">
          {perms.includes('reset_passwords') && <Button variant="ghost" loading={busy === 'rst'} onClick={() => void run('rst', fn('reset_password'), 'A password-reset e-mail was sent to the account owner.')}><KeyRound className="h-4 w-4" aria-hidden /> Send password reset</Button>}
        </div>
        <label htmlFor="ac-reason" className="text-sm font-medium">Reason for a role or status change <span className="font-normal text-[var(--muted)]">(kept in the history)</span></label>
        <input id="ac-reason" className="field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        {perms.includes('manage_roles') && <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value)} options={ROLES.map((r) => ({ value: r, label: label(r) }))} />
          <SelectField label="Category" value={cat} onChange={(e) => setCat(e.target.value)} options={CATEGORIES.map((r) => ({ value: r, label: label(r) }))} />
          <Button variant="ghost" disabled={needReason || (role === d.role && cat === d.category)} loading={busy === 'role'} onClick={() => void run('role', async () => supabase.rpc('set_account_role', { p_user: id, p_role: role, p_category: cat, p_reason: reason }), 'Role updated.')}>Save role</Button>
        </div>}
        {perms.includes('manage_roles') && extra !== null && (
          <fieldset className="grid gap-2"><legend className="text-sm font-medium">Additional roles <span className="font-normal text-[var(--muted)]">(on top of the main role; administrator is a main role only)</span></legend>
            <div className="flex flex-wrap gap-3">{['student', 'mentor', 'volunteer', 'coordinator'].filter((r) => r !== d.role).map((r) => (
              <label key={r} className="flex min-h-[40px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={extraSel.includes(r)} onChange={(e) => setExtraSel((x) => e.target.checked ? [...x, r] : x.filter((y) => y !== r))} />{label(r)}</label>))}</div>
            <p className="text-xs text-[var(--muted)]">An extra coordinator role gives staff tools (with two-step sign-in). Mentor and volunteer labels do not approve anyone; approval still goes through the usual review.</p>
            <div><Button variant="ghost" disabled={needReason || [...extraSel].sort().join() === [...extra].sort().join()} loading={busy === 'extra'} onClick={() => void run('extra', async () => supabase.rpc('set_account_extra_roles', { p_user: id, p_roles: extraSel, p_reason: reason }), 'Additional roles updated.').then(loadExtra)}>Save additional roles</Button></div>
          </fieldset>)}
        <div className="flex flex-wrap gap-2">
          {d.status === 'active' && perms.includes('suspend_accounts') && <Button variant="ghost" disabled={needReason} loading={busy === 'sus'} onClick={() => void run('sus', async () => supabase.rpc('set_account_status', { p_user: id, p_status: 'suspended', p_reason: reason }), 'Account suspended. The person loses access to protected features.')}><UserX className="h-4 w-4" aria-hidden /> Suspend</Button>}
          {d.status !== 'active' && perms.includes('reactivate_accounts') && <Button variant="ghost" disabled={needReason} loading={busy === 'rea'} onClick={() => void run('rea', async () => supabase.rpc('set_account_status', { p_user: id, p_status: 'active', p_reason: reason }), 'Account reactivated.')}><UserCheck className="h-4 w-4" aria-hidden /> Reactivate</Button>}
        </div>
        {needReason && <p className="text-xs text-[var(--muted)]">Write a short reason to enable role changes, suspension and reactivation.</p>}
      </div>
      {d.events && <section aria-labelledby="ac-hist"><h3 id="ac-hist" className="mb-2 font-sans text-sm font-semibold">Activity</h3>
        {d.events.length === 0 ? <p className="text-sm text-[var(--muted)]">Nothing recorded yet.</p> : <ul className="grid gap-1 text-sm">{d.events.map((e, i) => <li key={i} className="flex flex-wrap gap-x-3 border-b border-[var(--line)] py-1 last:border-0"><span className="w-44 shrink-0 text-[var(--muted)]">{when(e.at)}</span><span className="font-medium">{label(e.event)}</span><span className="text-[var(--muted)]">{e.actor ? `by ${e.actor}` : 'automatic'}{typeof e.detail?.reason === 'string' ? ` — ${e.detail.reason}` : ''}</span></li>)}</ul>}</section>}
    </GlassCard>
  );
}

function Permissions() {
  const [admins, setAdmins] = useState<{ id: string; full_name: string }[]>([]);
  const [sel, setSel] = useState(''); const [held, setHeld] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  useEffect(() => { void supabase.from('profiles').select('id,full_name').eq('role', 'admin').eq('status', 'active').order('full_name').then(({ data }) => setAdmins((data ?? []) as typeof admins)); }, []);
  useEffect(() => { if (!sel) return; void supabase.rpc('account_permissions_of', { p_user: sel }).then(({ data, error }) => { if (error) setMsg({ kind: 'error', text: error.message }); else setHeld((data as string[]) ?? []); }); }, [sel]);
  async function save() { setMsg(null); const { error } = await supabase.rpc('set_account_permissions', { p_user: sel, p_perms: held }); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Permissions saved.' }); }
  return (
    <GlassCard className="grid gap-3 p-4 sm:p-5">
      <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Who may use this vault</h2>
      <p className="text-sm text-[var(--muted)]">Until you grant anything here, every administrator can do everything. Once you save permissions for someone, only people who hold a permission can use it, so give yourself what you need first. Co-founders and other administrators receive only what you tick.</p>
      <SelectField label="Administrator" value={sel} onChange={(e) => { setSel(e.target.value); setMsg(null); }} placeholder="Choose an administrator" options={admins.map((a) => ({ value: a.id, label: a.full_name || a.id }))} />
      {sel && <fieldset className="grid gap-1 sm:grid-cols-2"><legend className="sr-only">Permissions</legend>{PERMS.map(([k, l]) => <label key={k} className="flex min-h-[40px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={held.includes(k)} onChange={(e) => setHeld((h) => e.target.checked ? [...h, k] : h.filter((x) => x !== k))} />{l}</label>)}</fieldset>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {sel && <div><Button onClick={() => void save()}>Save permissions</Button></div>}
    </GlassCard>
  );
}
