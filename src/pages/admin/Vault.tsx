import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { Copy, KeyRound, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';

type Item = { id: string; folder_id: string | null; title: string; url: string | null; category: string; description: string | null; rotation_days: number | null; last_rotated_at: string; expires_at: string | null };
type Folder = { id: string; name: string };
type Grant = { item_id: string; user_id: string; expires_at: string | null };
type Person = { id: string; full_name: string; role: string };
type Audit = { id: number; at: string; user_id: string | null; item_title: string | null; action: string };
const CATS = ['meeting', 'email', 'social', 'software', 'hosting', 'other'];
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const due = (i: Item) => (i.rotation_days ? new Date(new Date(i.last_rotated_at).getTime() + i.rotation_days * 864e5) : null);

export default function Vault() {
  const { profile } = useAuth(); const admin = profile?.role === 'admin';
  const items = useAsync(async () => unwrap(await supabase.from('vault_items').select('id,folder_id,title,url,category,description,rotation_days,last_rotated_at,expires_at').order('title')) as Item[], []);
  const folders = useAsync(async () => unwrap(await supabase.from('vault_folders').select('id,name').order('name')) as Folder[], []);
  const grants = useAsync(async () => (admin ? (unwrap(await supabase.from('vault_grants').select('item_id,user_id,expires_at')) as Grant[]) : []), [admin]);
  const people = useAsync(async () => (admin ? (unwrap(await supabase.from('profiles').select('id,full_name,role').neq('role', 'student').eq('status', 'active').eq('is_minor', false).order('full_name')) as Person[]) : []), [admin]);
  const audit = useAsync(async () => (admin ? (unwrap(await supabase.from('vault_audit').select('id,at,user_id,item_title,action').order('at', { ascending: false }).limit(100)) as Audit[]) : []), [admin]);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [form, setForm] = useState<(Partial<Item> & { secret: string; password: string }) | null>(null);
  const [reveal, setReveal] = useState<{ item: Item; password: string; secret: string | null } | null>(null);
  const [busy, setBusy] = useState(false); const [grantUser, setGrantUser] = useState('');
  const [folderName, setFolderName] = useState('');

  async function call(body: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke('vault', { body });
    if (error) { let m = 'The vault service did not respond.'; try { m = (await (error as { context: Response }).context.json()).error ?? m; } catch { /* keep default */ } throw new Error(m); }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async function save() {
    if (!form) return; setBusy(true); setMsg(null);
    try {
      await call({ action: 'save', id: form.id ?? crypto.randomUUID(), folder_id: form.folder_id || null, title: form.title, url: form.url, category: form.category || 'other', description: form.description, rotation_days: form.rotation_days || null, expires: form.expires_at || null, secret: form.secret || undefined, password: form.password });
      setForm(null); setMsg({ kind: 'success', text: 'Saved.' }); await Promise.all([items.reload(), audit.reload()]);
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }
  async function show() {
    if (!reveal) return; setBusy(true); setMsg(null);
    try { const d = await call({ action: 'reveal', id: reveal.item.id, password: reveal.password }); setReveal({ ...reveal, password: '', secret: d.secret }); void audit.reload(); }
    catch (e) { setMsg({ kind: 'error', text: err(e) }); setReveal({ ...reveal, password: '' }); } finally { setBusy(false); }
  }
  async function rpc(name: string, args: Record<string, unknown>, ok: string) {
    setMsg(null); const { error } = await supabase.rpc(name, args);
    if (error) return setMsg({ kind: 'error', text: err(error) });
    setMsg({ kind: 'success', text: ok }); await Promise.all([items.reload(), grants.reload(), audit.reload()]);
  }
  async function addFolder() {
    const { error } = await supabase.from('vault_folders').insert({ name: folderName.trim(), created_by: profile?.id });
    if (error) return setMsg({ kind: 'error', text: err(error) }); setFolderName(''); await folders.reload();
  }
  const name = (id: string | null) => people.data?.find((p) => p.id === id)?.full_name ?? (id ? 'Someone' : 'System');
  const sel = form?.id ? items.data?.find((i) => i.id === form.id) : null;

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="t-admin-title text-[var(--heading)]">Credential vault</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Shared logins for DAIRA&rsquo;s own tools. Secrets are encrypted on the server and shown only after you re-enter your password. Every view is logged. {admin ? '' : 'You can see only the items an administrator has shared with you.'}</p></div>
        {admin && <Button onClick={() => { setMsg(null); setForm({ secret: '', password: '', category: 'other' }); }}><Plus className="h-4 w-4" aria-hidden /> Add item</Button>}
      </div>
      <Banner kind="info">Never put a secret in the title or description: those are not encrypted. Do not store students&rsquo; or donors&rsquo; credentials here. Use this only for organisation accounts.</Banner>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {items.error && <Banner kind="error">{items.error}</Banner>}

      {form && admin && <GlassCard className="grid gap-3 p-4" role="form" aria-label="Vault item">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Title" value={form.title ?? ''} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <TextField label="Sign-in address (optional)" value={form.url ?? ''} onChange={(e) => setForm({ ...form, url: e.target.value })} hint="Must start with https://" />
          <div><label htmlFor="vcat" className="mb-1 block text-sm font-medium">Category</label><select id="vcat" className="field" value={form.category ?? 'other'} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label htmlFor="vfold" className="mb-1 block text-sm font-medium">Folder</label><select id="vfold" className="field" value={form.folder_id ?? ''} onChange={(e) => setForm({ ...form, folder_id: e.target.value || null })}><option value="">No folder</option>{folders.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
          <TextField label="Rotate every (days, optional)" type="number" value={String(form.rotation_days ?? '')} onChange={(e) => setForm({ ...form, rotation_days: e.target.value ? Number(e.target.value) : null })} hint="7 to 730" />
          <TextField label="Expires on (optional)" type="date" value={form.expires_at ?? ''} onChange={(e) => setForm({ ...form, expires_at: e.target.value || null })} />
        </div>
        <TextField label="Description (not secret)" value={form.description ?? ''} maxLength={500} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <TextField label={sel ? 'New secret (leave empty to keep the current one)' : 'Secret'} type="password" autoComplete="off" value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} />
        {form.secret && <TextField label="Your password (to confirm it is you)" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} hint="Accounts that sign in only with Google have no password and cannot change secrets here." />}
        <div className="flex gap-2"><Button onClick={save} loading={busy}>Save</Button><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button></div>
      </GlassCard>}

      {reveal && <GlassCard className="grid gap-3 p-4" role="dialog" aria-label={`Reveal ${reveal.item.title}`}>
        <p className="font-medium">{reveal.item.title}</p>
        {reveal.secret === null ? <>
          <TextField label="Your password" type="password" autoComplete="current-password" value={reveal.password} onChange={(e) => setReveal({ ...reveal, password: e.target.value })} hint="This view will be recorded in the audit log." />
          <div className="flex gap-2"><Button onClick={show} loading={busy} disabled={!reveal.password}><KeyRound className="h-4 w-4" aria-hidden /> Reveal</Button><Button variant="ghost" onClick={() => setReveal(null)}>Cancel</Button></div>
        </> : <>
          <code className="break-all rounded-lg bg-[var(--surface-2,#EAF2FF)] p-3 text-sm" aria-live="polite">{reveal.secret}</code>
          <div className="flex gap-2"><Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(reveal.secret!); setMsg({ kind: 'info', text: 'Copied. Clear your clipboard when you are done.' }); }}><Copy className="h-4 w-4" aria-hidden /> Copy</Button><Button onClick={() => setReveal(null)}>Hide</Button></div>
        </>}
      </GlassCard>}

      {items.loading ? <Skeleton className="h-32" /> : !items.data?.length ? <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title="Nothing here yet" body={admin ? 'Add the first organisation login.' : 'No credentials have been shared with you.'} /> :
        <DataTable label="Vault items" rows={items.data} rowId={(i) => i.id} pageSize={10} cols={[
          { key: 'title', label: 'Title' }, { key: 'category', label: 'Category' },
          { key: 'folder', label: 'Folder', value: (i) => folders.data?.find((f) => f.id === i.folder_id)?.name ?? '' },
          { key: 'rotate', label: 'Rotation', value: (i) => due(i)?.toISOString() ?? '', render: (i) => { const d = due(i); return !d ? '—' : d < new Date() ? <span className="text-[#B3303A]">Overdue since {d.toLocaleDateString()}</span> : `Due ${d.toLocaleDateString()}`; } },
          { key: 'act', label: 'Actions', render: (i) => <span className="flex flex-wrap gap-2"><button className="text-sm underline" onClick={() => { setMsg(null); setReveal({ item: i, password: '', secret: null }); }}>Reveal</button>{admin && <><button className="text-sm underline" onClick={() => { setMsg(null); setForm({ ...i, secret: '', password: '' }); }}>Edit</button><button className="text-sm text-[#B3303A] underline" onClick={async () => { if (await confirmDialog(`Delete "${i.title}"? The secret is destroyed and cannot be recovered. The audit log keeps a record.`)) void rpc('vault_delete_item', { p_id: i.id }, 'Deleted.'); }}><Trash2 className="inline h-3.5 w-3.5" aria-label="Delete" /></button></>}</span> },
        ]} />}

      {admin && <>
        <GlassCard className="grid gap-3 p-4"><h2 className="t-card">Sharing</h2>
          <p className="text-sm text-[var(--muted)]">Only active adult staff, mentors, volunteers and coordinators can be given access. Students and under-18s never can. Access can expire.</p>
          {(items.data ?? []).map((i) => { const gs = (grants.data ?? []).filter((g) => g.item_id === i.id); return (
            <div key={i.id} className="rounded-lg border border-[var(--border,#E2EAF5)] p-3"><p className="text-sm font-medium">{i.title}</p>
              <ul className="mt-1 text-sm">{gs.length ? gs.map((g) => <li key={g.user_id} className="flex items-center justify-between gap-2"><span>{name(g.user_id)}{g.expires_at ? ` (until ${new Date(g.expires_at).toLocaleDateString()})` : ''}</span><button className="underline" onClick={() => void rpc('vault_revoke', { p_item: i.id, p_user: g.user_id }, 'Access removed.')}>Remove</button></li>) : <li className="text-[var(--muted)]">Administrators only.</li>}</ul>
              <div className="mt-2 flex gap-2"><label className="sr-only" htmlFor={`g${i.id}`}>Share {i.title} with</label><select id={`g${i.id}`} className="field" value={grantUser} onChange={(e) => setGrantUser(e.target.value)}><option value="">Choose a person</option>{people.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name || 'Unnamed'} ({p.role})</option>)}</select><Button variant="ghost" disabled={!grantUser} onClick={() => void rpc('vault_grant', { p_item: i.id, p_user: grantUser, p_expires: new Date(Date.now() + 90 * 864e5).toISOString() }, 'Shared for 90 days.')}>Share 90 days</Button></div>
            </div>); })}
          <div className="flex gap-2"><TextField className="flex-1" label="New folder" value={folderName} onChange={(e) => setFolderName(e.target.value)} /><Button className="self-end" variant="ghost" disabled={folderName.trim().length < 2} onClick={addFolder}>Add folder</Button></div>
        </GlassCard>
        <section aria-labelledby="vaud"><h2 id="vaud" className="mb-2 font-display text-lg font-semibold">Audit trail</h2>
          <DataTable label="Vault audit" rows={audit.data ?? []} rowId={(a) => String(a.id)} pageSize={10} cols={[{ key: 'at', label: 'When', value: (a) => a.at, render: (a) => new Date(a.at).toLocaleString() }, { key: 'who', label: 'Who', value: (a) => name(a.user_id) }, { key: 'action', label: 'Action' }, { key: 'item_title', label: 'Item', value: (a) => a.item_title ?? '' }]} />
        </section></>}
    </div>
  );
}
