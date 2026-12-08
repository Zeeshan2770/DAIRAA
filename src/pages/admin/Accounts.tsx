import { useState } from 'react';
import { Copy, Download, UserPlus, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton } from '@/ui/primitives';
import DataTable from '@/ui/DataTable';
import { downloadCsv, toCsv } from '@/lib/csv';
import { generatePassword, parseCsv, PASSWORD_MIN, type Row } from '../../../supabase/functions/account-creator/lib';

type Check = { row: number; email: string; full_name: string; role: string; ok: boolean; problem: string | null };
type Batch = { id: string; note: string | null; status: string; created_at: string; programme_id: string | null };
type Item = { id: string; email: string; full_name: string; role: string; status: string; error: string | null };
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const SAMPLE = 'email,name,role,password (optional)\nperson@example.org,Full Name,mentor,';
type Cred = { email: string; full_name: string; role: string; password: string };

export default function Accounts() {
  const [text, setText] = useState(''); const [note, setNote] = useState(''); const [prog, setProg] = useState('');
  const [adult, setAdult] = useState(false); const [preview, setPreview] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Row[]>([]); const [creds, setCreds] = useState<Cred[] | null>(null);
  const progs = useAsync(async () => unwrap(await supabase.from('programmes').select('id,title').order('title')) as { id: string; title: string }[], []);
  const batches = useAsync(async () => unwrap(await supabase.from('account_batches').select('*').order('created_at', { ascending: false }).limit(30)) as Batch[], []);
  const items = useAsync(async () => (open ? (unwrap(await supabase.from('account_batch_items').select('id,email,full_name,role,status,error').eq('batch_id', open)) as Item[]) : []), [open]);

  async function check() {
    setMsg(null); setPreview(null); setCreds(null); const { rows, errors } = parseCsv(text);
    if (errors.length) return setMsg({ kind: 'error', text: errors.join(' ') });
    if (!rows.length) return setMsg({ kind: 'error', text: 'Add at least one row.' });
    setBusy(true);
    try { setPreview(unwrap(await supabase.rpc('preview_account_rows', { p_rows: rows.map(({ email, full_name, role }) => ({ email, full_name, role })) })) as Check[]); setParsed(rows); } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }
  async function run() {
    if (!preview) return; setBusy(true); setMsg(null);
    try {
      const own = new Map(parsed.map((r) => [r.email, r.password]));
      const passwords: Record<string, string> = {};
      for (const r of preview) if (r.ok) passwords[r.email] = own.get(r.email) || generatePassword();
      const created = unwrap(await supabase.rpc('create_account_batch', { p_rows: preview.map(({ email, full_name, role }) => ({ email, full_name, role })), p_note: note || null, p_programme: prog || null, p_adult_confirmed: adult })) as { batch_id: string; pending: number; already_exist: number };
      const made: string[] = []; let failed = 0, left = created.pending;
      while (left > 0) {
        const { data, error } = await supabase.functions.invoke('account-creator', { body: { batch_id: created.batch_id, passwords } });
        if (error || !data) throw new Error('The account service did not respond. Open the batch below to see which accounts were created, then try again.');
        made.push(...(data.created as string[])); failed += data.failed; if (data.remaining === left) break; left = data.remaining;
      }
      const info = new Map(preview.map((r) => [r.email, r]));
      setCreds(made.map((email) => ({ email, full_name: info.get(email)?.full_name ?? '', role: info.get(email)?.role ?? '', password: passwords[email] })));
      setMsg({ kind: failed ? 'info' : 'success', text: `${made.length} account${made.length === 1 ? '' : 's'} created and ready to use, ${created.already_exist} already existed, ${failed} failed.` });
      setPreview(null); setParsed([]); setText(''); setAdult(false); await batches.reload();
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); await batches.reload(); } finally { setBusy(false); }
  }
  const credsCsv = () => creds ? toCsv(['Email', 'Name', 'Role', 'Password'], creds.map((c) => [c.email, c.full_name, c.role, c.password])) : '';
  async function copyCreds() { try { await navigator.clipboard.writeText(creds?.map((c) => `${c.email}\t${c.password}`).join('\n') ?? ''); setMsg({ kind: 'success', text: 'Copied. Paste it somewhere private.' }); } catch { setMsg({ kind: 'error', text: 'Copying was blocked by the browser. Use the download instead.' }); } }
  const good = preview?.filter((r) => r.ok).length ?? 0;
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
      <div><h1 className="t-admin-title text-[var(--heading)]">Account creator</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Create accounts for adult staff, mentors, volunteers and students. Each account is active immediately: nothing is e-mailed and nobody has to accept anything. You set a password for each person, or leave it blank and one is generated, then pass it on yourself; people can change it after signing in. Mentors still need approval before they appear to students. Under-18 students must register themselves.</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-3 p-4">
        <label htmlFor="acsv" className="text-sm font-medium">People to create <span className="font-normal text-[var(--muted)]">(one per line: email, name, role &mdash; student, mentor, volunteer or coordinator &mdash; and optionally a password of {PASSWORD_MIN}+ characters; up to 200)</span></label>
        <textarea id="acsv" className="field min-h-[140px] font-mono text-sm" placeholder={SAMPLE} value={text} onChange={(e) => { setText(e.target.value); setPreview(null); setParsed([]); }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="anote" className="mb-1 block text-sm font-medium">Note for your records</label><input id="anote" className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <SelectField label="Add to programme (optional)" value={prog} onChange={(e) => setProg(e.target.value)} options={[{ value: '', label: 'None' }, ...(progs.data ?? []).map((p) => ({ value: p.id, label: p.title }))]} />
        </div>
        <div><Button variant="ghost" onClick={check} loading={busy && !preview}>Check the list</Button></div>
      </GlassCard>
      {preview && <GlassCard className="grid gap-3 p-4">
        <p className="text-sm"><strong>{good}</strong> of {preview.length} rows are ready to create.</p>
        <DataTable label="Preview" rows={preview} rowId={(r) => String(r.row)} pageSize={10} cols={[{ key: 'email', label: 'Email' }, { key: 'full_name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'pw', label: 'Password', value: (r) => (parsed.find((p) => p.email === r.email)?.password ? 'Set by you' : 'Generated') }, { key: 'problem', label: 'Status', value: (r) => (r.ok ? 'Ready' : r.problem), render: (r) => <span className={r.ok ? 'text-[#0f7a4f]' : 'text-[#B3303A]'}>{r.ok ? 'Ready' : r.problem}</span> }]} />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I confirm everyone on this list is 18 or older.</label>
        <div><Button onClick={run} loading={busy} disabled={!adult || good === 0 || preview.some((r) => !r.ok && r.problem !== 'exists')}><UserPlus className="h-4 w-4" aria-hidden /> Create {good} account{good === 1 ? '' : 's'}</Button>{preview.some((r) => !r.ok && r.problem !== 'exists') && <p className="mt-2 text-sm text-[#B3303A]">Fix the rows marked with a problem first. Rows that already exist are skipped.</p>}</div>
      </GlassCard>}
      {creds && creds.length > 0 && <GlassCard className="grid gap-3 p-4" aria-label="New account passwords">
        <div><h2 className="font-display text-lg font-semibold">Passwords for the new accounts</h2><p className="mt-1 text-sm text-[var(--muted)]">These are shown only now and are not stored anywhere. Copy or download them before you leave this page and share each one privately. If one is lost, send a password reset from Accounts &amp; access.</p></div>
        <DataTable label="New accounts" rows={creds} rowId={(c) => c.email} pageSize={10} cols={[{ key: 'email', label: 'Email' }, { key: 'full_name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'password', label: 'Password', render: (c) => <code className="select-all">{c.password}</code> }]} />
        <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => void copyCreds()}><Copy className="h-4 w-4" aria-hidden /> Copy email and password</Button><Button variant="ghost" onClick={() => downloadCsv(`daira-new-accounts-${new Date().toISOString().slice(0, 10)}.csv`, credsCsv())}><Download className="h-4 w-4" aria-hidden /> Download CSV</Button><Button variant="ghost" onClick={() => setCreds(null)}>Done, hide passwords</Button></div>
      </GlassCard>}
      <section aria-labelledby="hist"><h2 id="hist" className="mb-2 font-display text-lg font-semibold">History</h2>
        {batches.loading ? <Skeleton className="h-20" /> : !batches.data?.length ? <EmptyState icon={<Users className="h-6 w-6" />} title="No batches yet" body="Batches you create will be listed here." /> :
          <DataTable label="Batches" rows={batches.data} rowId={(b) => b.id} pageSize={8} searchable={false} cols={[{ key: 'created_at', label: 'When', value: (b) => b.created_at, render: (b) => new Date(b.created_at).toLocaleString() }, { key: 'note', label: 'Note', value: (b) => b.note ?? '' }, { key: 'status', label: 'Status' }, { key: 'open', label: 'Details', render: (b) => <button className="text-sm underline" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Hide' : 'Details'}</button> }]} />}
        {open && <div className="mt-3">{items.loading ? <Skeleton className="h-16" /> : <DataTable label="Batch details" rows={items.data ?? []} rowId={(i) => i.id} pageSize={10} cols={[{ key: 'email', label: 'Email' }, { key: 'full_name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'status', label: 'Status' }, { key: 'error', label: 'Note', value: (i) => i.error ?? '' }]} />}</div>}
      </section>
    </div>
  );
}
