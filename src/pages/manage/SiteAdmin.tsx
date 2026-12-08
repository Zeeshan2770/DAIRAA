import DataTable, { type Col } from '@/ui/DataTable';
import { ReceiptLink } from '@/ui/ReceiptUpload';
import { Rich } from '@/ui/RichText';
import { Drawer, StatusBadge } from '@/ui/enterprise';
import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';
import { PostBody } from '@/pages/public/Blog';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Req = { id: string; reference: string; name: string; email: string; topic: string; message: string; status: string; created_at: string; replied_at: string | null };
type Note = { id: string; body: string; created_at: string };
type Post = { id: string; slug: string; title: string; excerpt: string | null; body: string; cover_url: string | null; status: string; tags: string[]; published_at: string | null; seo_title: string | null; seo_description: string | null; author_name: string };

export function ContactInbox() {
  const [filter, setFilter] = useState('active'); const [sel, setSel] = useState<string | null>(null); const [msg, setMsg] = useState<Msg>(null); const [note, setNote] = useState('');
  const q = useAsync(async () => unwrap(await supabase.from('contact_requests').select('id,reference,name,email,topic,message,status,created_at,replied_at').order('created_at', { ascending: false }).limit(300)) as unknown as Req[], []);
  const notes = useAsync(async () => sel ? unwrap(await supabase.from('contact_notes').select('id,body,created_at').eq('request_id', sel).order('created_at', { ascending: false })) as unknown as Note[] : [], [sel]);
  const rows = (q.data ?? []).filter((r) => filter === 'all' ? true : filter === 'active' ? ['new', 'open'].includes(r.status) : r.status === filter);
  const cur = (q.data ?? []).find((r) => r.id === sel);
  async function setStatus(id: string, status: string) {
    const { error } = await supabase.from('contact_requests').update({ status, ...(status === 'replied' ? { replied_at: new Date().toISOString() } : {}) }).eq('id', id);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await q.reload();
  }
  async function addNote(e: FormEvent) {
    e.preventDefault(); const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('contact_notes').insert({ request_id: sel, author_id: u.user?.id, body: note });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Note saved.' }); if (!error) { setNote(''); await notes.reload(); }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <GlassCard className="grid content-start gap-2 p-3">
        <SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'active', label: 'New and open' }, { value: 'replied', label: 'Replied' }, { value: 'closed', label: 'Closed' }, { value: 'spam', label: 'Spam' }, { value: 'all', label: 'All' }]} />
        {q.loading && !q.data ? <Skeleton className="h-14" /> : rows.length === 0 ? <p className="p-2 text-sm text-[var(--muted)]">Nothing here.</p> : rows.map((r) => (
          <button key={r.id} onClick={() => { setSel(r.id); setMsg(null); }} className={cx('rounded-xl p-3 text-left text-sm', sel === r.id ? 'bg-[var(--card)]' : 'hover:bg-[var(--card)]')}>
            <span className="block font-medium">{r.name}{r.status === 'new' ? ' · new' : ''}</span><span className="block text-[var(--muted)]">{r.topic} · {fmtDate(r.created_at)}</span></button>))}
      </GlassCard>
      {cur ? (
        <GlassCard strong className="grid content-start gap-3 p-5">
          {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
          <div><h2 className="t-card">{cur.name}</h2><p className="text-sm text-[var(--muted)]">{cur.reference} · {cur.topic} · {fmtDate(cur.created_at)} · {cur.status}</p><p className="text-sm"><a className="underline" href={`mailto:${cur.email}?subject=${encodeURIComponent('Re: your message to DAIRA (' + cur.reference + ')')}`}>{cur.email}</a></p></div>
          <Rich text={cur.message} className="rounded-xl border border-[var(--line,#ddd)] p-3 text-sm" />
          {cur.topic === 'safeguarding' && <Banner kind="info">This is a safeguarding message. Follow your safeguarding procedure and reply promptly.</Banner>}
          <p className="text-xs text-[var(--muted)]">DAIRA does not send email from here. Reply from your own mailbox with the link above, then mark the message replied.</p>
          <div className="flex flex-wrap gap-2">{[['open', 'Mark open'], ['replied', 'Mark replied'], ['closed', 'Close'], ['spam', 'Spam']].map(([s, l]) => <Button key={s} variant="ghost" disabled={cur.status === s} onClick={() => setStatus(cur.id, s)}>{l}</Button>)}</div>
          <form onSubmit={addNote} className="grid gap-2"><label htmlFor="cn" className="text-sm font-medium">Private note</label><textarea id="cn" className="field min-h-16" value={note} onChange={(e) => setNote(e.target.value)} /><div><Button type="submit" variant="ghost" disabled={!note.trim()}>Save note</Button></div></form>
          <ul className="grid gap-1 text-sm">{(notes.data ?? []).map((n) => <li key={n.id}><span className="text-[var(--muted)]">{fmtDate(n.created_at)}</span> — {n.body}</li>)}</ul>
        </GlassCard>) : <GlassCard className="p-6 text-sm text-[var(--muted)]">Choose a message.</GlassCard>}
    </div>
  );
}

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

export function BlogAdmin() {
  const { profile } = useAuth(); const admin = profile?.role === 'admin';
  const [sel, setSel] = useState<string | 'new' | null>(null); const [msg, setMsg] = useState<Msg>(null); const [preview, setPreview] = useState(false);
  const [f, setF] = useState({ title: '', slug: '', excerpt: '', body: '', cover_url: '', tags: '', seo_title: '', seo_description: '' });
  const q = useAsync(async () => unwrap(await supabase.from('blog_posts').select('id,slug,title,excerpt,body,cover_url,status,tags,published_at,seo_title,seo_description,author_name').order('created_at', { ascending: false })) as unknown as Post[], []);
  const cur = (q.data ?? []).find((p) => p.id === sel);
  function open(p: Post | 'new') {
    setMsg(null); setPreview(false);
    if (p === 'new') { setSel('new'); setF({ title: '', slug: '', excerpt: '', body: '', cover_url: '', tags: '', seo_title: '', seo_description: '' }); return; }
    setSel(p.id); setF({ title: p.title, slug: p.slug, excerpt: p.excerpt ?? '', body: p.body, cover_url: p.cover_url ?? '', tags: p.tags.join(', '), seo_title: p.seo_title ?? '', seo_description: p.seo_description ?? '' });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    const row = { title: f.title.trim(), slug: f.slug || slugify(f.title), excerpt: f.excerpt || null, body: f.body, cover_url: f.cover_url || null, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8), seo_title: f.seo_title || null, seo_description: f.seo_description || null };
    const r = sel === 'new' ? await supabase.from('blog_posts').insert(row).select('id').single() : await supabase.from('blog_posts').update(row).eq('id', sel!).select('id').single();
    if (r.error) return setMsg({ kind: 'error', text: /duplicate/i.test(r.error.message) ? 'That address (slug) is already used by another post.' : /check|violates/i.test(r.error.message) ? 'Check the title, address (lowercase words and hyphens) and image link (https).' : r.error.message });
    setMsg({ kind: 'success', text: 'Saved.' }); await q.reload(); if (sel === 'new') setSel((r.data as { id: string }).id);
  }
  async function setStatus(status: string) {
    const { error } = await supabase.from('blog_posts').update({ status }).eq('id', sel!);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: status === 'published' ? 'Published. Redeploy to add it to the sitemap and static pages.' : `Moved to ${status}.` }); await q.reload();
  }
  async function del() { if (!await confirmDialog('Delete this post?')) return; const { error } = await supabase.from('blog_posts').delete().eq('id', sel!); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Deleted.' }); if (!error) setSel(null); await q.reload(); }
  const locked = !admin && cur?.status === 'published';
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <GlassCard className="grid content-start gap-2 p-3"><Button onClick={() => open('new')}>New post</Button>
        {(q.data ?? []).map((p) => <button key={p.id} onClick={() => open(p)} className={cx('rounded-xl p-3 text-left text-sm', sel === p.id ? 'bg-[var(--card)]' : 'hover:bg-[var(--card)]')}><span className="block font-medium">{p.title}</span><span className="text-[var(--muted)]">{p.status}</span></button>)}
        {q.data?.length === 0 && <p className="p-2 text-sm text-[var(--muted)]">No posts yet.</p>}</GlassCard>
      {sel ? (
        <GlassCard strong className="p-5"><form onSubmit={save} className="grid gap-3">
          {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
          {!admin && <Banner kind="info">You can write drafts. An administrator publishes them.</Banner>}
          <TextField label="Title" value={f.title} disabled={locked} onChange={(e) => setF({ ...f, title: e.target.value, slug: sel === 'new' && !f.slug ? '' : f.slug })} />
          <TextField label="Web address (slug)" hint={`/blog/${f.slug || slugify(f.title) || '…'}`} value={f.slug} disabled={locked} placeholder={slugify(f.title)} onChange={(e) => setF({ ...f, slug: e.target.value })} />
          <TextField label="Short summary" value={f.excerpt} disabled={locked} maxLength={300} onChange={(e) => setF({ ...f, excerpt: e.target.value })} />
          <div><div className="mb-1.5 flex items-center justify-between"><label htmlFor="bb" className="text-sm font-medium">Text</label><button type="button" className="text-sm underline" onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</button></div>
            {preview ? <div className="rounded-xl border border-[var(--line,#ddd)] p-4"><PostBody text={f.body} /></div> : <textarea id="bb" className="field min-h-64" value={f.body} disabled={locked} onChange={(e) => setF({ ...f, body: e.target.value })} />}
            <p className="mt-1 text-xs text-[var(--muted)]">Leave a blank line between paragraphs. Start a line with “## ” for a heading and “- ” for bullets. Nothing is treated as HTML.</p></div>
          <div className="grid gap-3 sm:grid-cols-2"><TextField label="Cover image (https link)" value={f.cover_url} disabled={locked} onChange={(e) => setF({ ...f, cover_url: e.target.value })} /><TextField label="Tags (comma separated)" value={f.tags} disabled={locked} onChange={(e) => setF({ ...f, tags: e.target.value })} /></div>
          <div className="grid gap-3 sm:grid-cols-2"><TextField label="Search title (optional)" value={f.seo_title} disabled={locked} onChange={(e) => setF({ ...f, seo_title: e.target.value })} /><TextField label="Search description (optional)" value={f.seo_description} disabled={locked} onChange={(e) => setF({ ...f, seo_description: e.target.value })} /></div>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={locked}>Save</Button>
            {admin && cur && cur.status !== 'published' && <Button type="button" variant="gold" onClick={() => setStatus('published')}>Publish</Button>}
            {admin && cur?.status === 'published' && <Button type="button" variant="ghost" onClick={() => setStatus('draft')}>Unpublish</Button>}
            {admin && cur && cur.status !== 'archived' && <Button type="button" variant="ghost" onClick={() => setStatus('archived')}>Archive</Button>}
            {cur && (admin || cur.status === 'draft') && <Button type="button" variant="ghost" onClick={del}>Delete</Button>}</div>
        </form></GlassCard>) : <GlassCard className="p-6 text-sm text-[var(--muted)]">Choose a post or start a new one.</GlassCard>}
    </div>
  );
}

type An = { generated_at: string; members: { total: number; students: number; by_role: Record<string, number> }; signups_by_month: { month: string; n: number }[]; plan_distribution: { plan: string; active: number }[]; memberships_by_source: Record<string, number>;
  revenue_by_month: { month: string; currency: string; received: number; payments: number }[]; payments_by_status: Record<string, number>; assistance: { by_status: Record<string, number>; by_decision_percent: Record<string, number>; pools: { name: string; currency: string; total: number; spent: number; memberships: number }[] };
  mentoring: { by_status: Record<string, number>; by_month: { month: string; n: number }[] }; learning: { enrolments: number; completed: number; published_courses: number }; feature_usage: { feature: string; uses: number }[]; contact: { open: number; total: number } };

export function Analytics() {
  const a = useAsync(async () => unwrap(await supabase.rpc('admin_analytics')) as unknown as An, []);
  if (a.loading && !a.data) return <Skeleton className="h-60" />;
  if (!a.data) return <Banner kind="error">{a.error || 'Could not load analytics.'}</Banner>;
  const d = a.data;
  const sections: { title: string; rows: [string, string | number][] }[] = [
    { title: 'Members', rows: [['Total members', d.members.total], ['Students', d.members.students], ...Object.entries(d.members.by_role).map(([k, v]): [string, number] => [`Role: ${k}`, v])] },
    { title: 'Sign-ups by month', rows: d.signups_by_month.map((x): [string, number] => [x.month, x.n]) },
    { title: 'Active memberships by plan', rows: d.plan_distribution.map((x): [string, number] => [x.plan, x.active]) },
    { title: 'Active memberships by source', rows: Object.entries(d.memberships_by_source) },
    { title: 'Verified payments by month (money received)', rows: d.revenue_by_month.map((x): [string, string] => [`${x.month} (${x.payments} payments)`, `${x.currency} ${Number(x.received).toLocaleString()}`]) },
    { title: 'Payments by status', rows: Object.entries(d.payments_by_status) },
    { title: 'Assistance applications by status', rows: Object.entries(d.assistance.by_status) },
    { title: 'Assistance approved by percent', rows: Object.entries(d.assistance.by_decision_percent).map(([k, v]): [string, number] => [`${k}%`, v]) },
    { title: 'Sponsorship pool use', rows: d.assistance.pools.map((p): [string, string] => [p.name, `${p.currency} ${Number(p.spent).toLocaleString()} of ${Number(p.total).toLocaleString()} (${p.memberships} memberships)`]) },
    { title: 'Mentoring bookings by status', rows: Object.entries(d.mentoring.by_status) },
    { title: 'Confirmed or completed sessions by month', rows: d.mentoring.by_month.map((x): [string, number] => [x.month, x.n]) },
    { title: 'Learning', rows: [['Course enrolments', d.learning.enrolments], ['Completed', d.learning.completed], ['Published courses', d.learning.published_courses]] },
    { title: 'Feature use, last 30 days', rows: d.feature_usage.map((x): [string, number] => [x.feature, x.uses]) },
    { title: 'Contact requests', rows: [['Open', d.contact.open], ['Total', d.contact.total]] },
  ];
  function csv() {
    const esc = (v: string | number) => { const s = String(v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
    const lines = ['Section,Measure,Value', ...sections.flatMap((s) => s.rows.map(([k, v]) => [s.title, k, v].map(esc).join(',')))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const el = document.createElement('a'); el.href = url; el.download = `daira-analytics-${new Date().toISOString().slice(0, 10)}.csv`; el.click(); URL.revokeObjectURL(url);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]">Counts come straight from the database as of {new Date(d.generated_at).toLocaleString()}. Nothing is estimated. University and scholarship measures will appear when those tools open.</p><Button variant="ghost" onClick={csv}><Download className="h-4 w-4" aria-hidden />Download CSV</Button></div>
      <div className="grid gap-4 md:grid-cols-2">{sections.map((s) => (
        <GlassCard key={s.title} className="p-5"><h2 className="t-label text-[var(--muted)] mb-2 ">{s.title}</h2>
          {s.rows.length === 0 ? <p className="text-sm text-[var(--muted)]">No data yet.</p> : <dl className="grid gap-1 text-sm">{s.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="min-w-0 break-words">{k}</dt><dd className="shrink-0 font-medium tabular-nums">{typeof v === 'number' ? v.toLocaleString() : v}</dd></div>)}</dl>}
        </GlassCard>))}</div>
    </div>
  );
}

type Don = { receipt_path: string | null; id: string; reference: string; donor_name: string; donor_email: string; anonymous: boolean; amount: number; currency: string; provider_ref: string; message: string | null; status: string; received_amount: number | null; receipt_no: string | null; reject_reason: string | null; created_at: string };
type Fin = { donations_by_month: { month: string; currency: string; received: number; count: number }[]; donations_by_pool: { pool: string; currency: string; received: number; count: number }[]; donations_by_status: Record<string, number>; membership_revenue_by_month: { month: string; currency: string; received: number; count: number }[]; refunds_total: number; pool_spend: number };

export function DonationsAdmin() {
  const [msg, setMsg] = useState<Msg>(null); const [filter, setFilter] = useState('awaiting_verification');
  const [recv, setRecv] = useState<Record<string, string>>({}); const [pool, setPool] = useState<Record<string, string>>({}); const [why, setWhy] = useState<Record<string, string>>({});
  const q = useAsync(async () => unwrap(await supabase.from('donations').select('*').order('created_at', { ascending: false }).limit(300)) as unknown as Don[], []);
  const set = useAsync(async () => unwrap(await supabase.from('donation_settings').select('*').single()) as unknown as { is_open: boolean; instructions: string; thank_you: string; currency: string; min_amount: number }, []);
  const pools = useAsync(async () => (unwrap(await supabase.rpc('dfap_funding_report')) as unknown as { pools: { id: string; name: string; currency: string; is_active: boolean }[] }).pools.filter((p) => p.is_active), []);
  const fin = useAsync(async () => unwrap(await supabase.rpc('finance_report')) as unknown as Fin, []);
  const [form, setForm] = useState<{ is_open: boolean; instructions: string; thank_you: string; min_amount: string } | null>(null);
  if (set.data && !form) setForm({ is_open: set.data.is_open, instructions: set.data.instructions, thank_you: set.data.thank_you, min_amount: String(set.data.min_amount) });
  const rows = (q.data ?? []).filter((d) => filter === 'all' || d.status === filter);
  const [openId, setOpenId] = useState<string | null>(null);
  const cur = (q.data ?? []).find((d) => d.id === openId) ?? null;
  const money = (c: string, n: number) => `${c} ${Number(n).toLocaleString()}`;
  const dcols: Col<Don>[] = [
    { key: 'reference', label: 'Reference' },
    { key: 'donor_name', label: 'Donor', value: (d) => d.donor_name + (d.anonymous ? ' (anonymous)' : '') },
    { key: 'amount', label: 'Pledged', value: (d) => d.amount, render: (d) => money(d.currency, d.amount) },
    { key: 'status', label: 'Status', value: (d) => d.status, render: (d) => <StatusBadge status={d.status} /> },
    { key: 'created_at', label: 'Date', value: (d) => d.created_at, render: (d) => fmtDate(d.created_at) },
    { key: 'donor_email', label: 'Email', hideByDefault: true },
    { key: 'act', label: 'Details', render: (d) => <Button variant="ghost" onClick={() => setOpenId(d.id)}>{d.status === 'awaiting_verification' ? 'Review' : 'Open'}<span className="sr-only"> donation {d.reference}</span></Button> },
  ];
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok: string) { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await Promise.all([q.reload(), fin.reload(), pools.reload()]); }
  async function saveSettings(e: FormEvent) {
    e.preventDefault(); if (!form) return;
    if (form.is_open && !form.instructions.trim()) return setMsg({ kind: 'error', text: 'Write the payment instructions before opening donations.' });
    const { error } = await supabase.from('donation_settings').update({ is_open: form.is_open, instructions: form.instructions, thank_you: form.thank_you, min_amount: Number(form.min_amount) }).eq('id', true);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await set.reload();
  }
  function csv() {
    const esc = (v: string | number | null) => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
    const lines = ['Reference,Date,Donor,Email,Status,Currency,Pledged,Received,Receipt,Transaction number', ...(q.data ?? []).map((d) => [d.reference, d.created_at.slice(0, 10), d.donor_name, d.donor_email, d.status, d.currency, d.amount, d.received_amount, d.receipt_no, d.provider_ref].map(esc).join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); const el = document.createElement('a'); el.href = url; el.download = `daira-donations-${new Date().toISOString().slice(0, 10)}.csv`; el.click(); URL.revokeObjectURL(url);
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <Banner kind="info">Only verified donations count. DAIRA has no payment gateway: check your bank or wallet statement, then enter the amount that actually arrived.</Banner>
      {fin.data && (
        <div className="grid gap-4 md:grid-cols-2">
          <GlassCard className="p-5"><h2 className="t-label text-[var(--muted)] mb-2 ">Donations received by month</h2>{fin.data.donations_by_month.length === 0 ? <p className="text-sm text-[var(--muted)]">None yet.</p> : <dl className="grid gap-1 text-sm">{fin.data.donations_by_month.map((x) => <div key={x.month + x.currency} className="flex justify-between gap-2"><dt>{x.month} ({x.count})</dt><dd className="font-medium">{money(x.currency, x.received)}</dd></div>)}</dl>}</GlassCard>
          <GlassCard className="p-5"><h2 className="t-label text-[var(--muted)] mb-2 ">Donations by fund</h2>{fin.data.donations_by_pool.length === 0 ? <p className="text-sm text-[var(--muted)]">None yet.</p> : <dl className="grid gap-1 text-sm">{fin.data.donations_by_pool.map((x) => <div key={x.pool + x.currency} className="flex justify-between gap-2"><dt>{x.pool} ({x.count})</dt><dd className="font-medium">{money(x.currency, x.received)}</dd></div>)}</dl>}</GlassCard>
          <GlassCard className="p-5"><h2 className="t-label text-[var(--muted)] mb-2 ">Membership payments received by month</h2>{fin.data.membership_revenue_by_month.length === 0 ? <p className="text-sm text-[var(--muted)]">None yet.</p> : <dl className="grid gap-1 text-sm">{fin.data.membership_revenue_by_month.map((x) => <div key={x.month + x.currency} className="flex justify-between gap-2"><dt>{x.month} ({x.count})</dt><dd className="font-medium">{money(x.currency, x.received)}</dd></div>)}</dl>}</GlassCard>
          <GlassCard className="p-5"><h2 className="t-label text-[var(--muted)] mb-2 ">Other totals</h2><dl className="grid gap-1 text-sm"><div className="flex justify-between"><dt>Refunds recorded</dt><dd className="font-medium">{Number(fin.data.refunds_total).toLocaleString()}</dd></div><div className="flex justify-between"><dt>Charged to assistance pools</dt><dd className="font-medium">{Number(fin.data.pool_spend).toLocaleString()}</dd></div></dl></GlassCard>
        </div>)}
      <GlassCard className="grid gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="t-card">Donations</h2><div className="flex gap-2"><SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'awaiting_verification', label: 'Waiting for verification' }, { value: 'verified', label: 'Verified' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} /><Button variant="ghost" onClick={csv}><Download className="h-4 w-4" aria-hidden />CSV</Button></div></div>
        {q.loading && !q.data ? <Skeleton className="h-24" /> : <DataTable rows={rows} cols={dcols} rowId={(d) => d.id} label="donations" />}
        <Drawer open={!!cur} onClose={() => setOpenId(null)} title={cur ? `Donation ${cur.reference}` : 'Donation'}>
          {cur && <div className="grid gap-3 text-sm">
            <p className="font-medium">{cur.donor_name}{cur.anonymous ? ' (asked to be anonymous)' : ''} · {money(cur.currency, cur.amount)} pledged</p>
            <p><StatusBadge status={cur.status} /></p>
            <ul className="grid gap-1 break-words text-[var(--heading)]"><li>{cur.donor_email}</li><li>Date {fmtDate(cur.created_at)}</li><li>Transaction number {cur.provider_ref}</li>{cur.receipt_path ? <li><ReceiptLink path={cur.receipt_path} label="View the donor’s receipt" /></li> : cur.status === 'awaiting_verification' && <li className="text-[var(--muted)]">No receipt was attached.</li>}{cur.message && <li>Message: “{cur.message}”</li>}{cur.status === 'verified' && <li>Received {money(cur.currency, Number(cur.received_amount))} · receipt {cur.receipt_no}</li>}{cur.status === 'rejected' && <li>Rejected: {cur.reject_reason}</li>}</ul>
            {cur.status === 'awaiting_verification' && (
              <div className="grid gap-3">
                <TextField label="Amount received" type="number" min={0} value={recv[cur.id] ?? ''} onChange={(e) => setRecv({ ...recv, [cur.id]: e.target.value })} />
                <SelectField label="Add to fund (optional)" value={pool[cur.id] ?? ''} onChange={(e) => setPool({ ...pool, [cur.id]: e.target.value })} placeholder="No fund" options={(pools.data ?? []).filter((p) => p.currency === cur.currency).map((p) => ({ value: p.id, label: p.name }))} />
                <Button onClick={async () => { await run(supabase.rpc('verify_donation', { d: cur.id, approve: true, received: Number(recv[cur.id]), p_pool: pool[cur.id] || null }), 'Verified. A receipt number was issued.'); setOpenId(null); }}>Verify</Button>
                <TextField label="Reason if it did not arrive" value={why[cur.id] ?? ''} onChange={(e) => setWhy({ ...why, [cur.id]: e.target.value })} />
                <Button variant="ghost" onClick={async () => { await run(supabase.rpc('verify_donation', { d: cur.id, approve: false, p_reason: why[cur.id] ?? '' }), 'Rejected.'); setOpenId(null); }}>Reject</Button>
              </div>)}
          </div>}
        </Drawer>
      </GlassCard>
      {form && <GlassCard className="p-5"><form onSubmit={saveSettings} className="grid gap-3"><h2 className="t-card">Donation page</h2>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_open} onChange={(e) => setForm({ ...form, is_open: e.target.checked })} />Accept donations (shows the form on /support)</label>
        <div><label htmlFor="di" className="mb-1.5 block text-sm font-medium">Payment instructions (bank name, account title, number, wallet)</label><textarea id="di" className="field min-h-24" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></div>
        <TextField label="Thank-you message" value={form.thank_you} onChange={(e) => setForm({ ...form, thank_you: e.target.value })} /><TextField label="Smallest amount" type="number" min={1} value={form.min_amount} onChange={(e) => setForm({ ...form, min_amount: e.target.value })} />
        <div><Button type="submit">Save</Button></div></form></GlassCard>}
    </div>
  );
}

type AS = { is_enabled: boolean; model: string; daily_limit_per_user: number; monthly_message_budget: number; max_output_tokens: number; disclaimer: string; extra_instructions: string };
type KB = { id: string; title: string; body: string; is_enabled: boolean };

export function AssistantAdmin() {
  const [msg, setMsg] = useState<Msg>(null);
  const s = useAsync(async () => unwrap(await supabase.from('assistant_settings').select('*').single()) as unknown as AS, []);
  const kb = useAsync(async () => unwrap(await supabase.from('assistant_knowledge').select('id,title,body,is_enabled').order('sort_order').order('title')) as unknown as KB[], []);
  const rep = useAsync(async () => unwrap(await supabase.rpc('assistant_report')) as unknown as { today: number; this_month: number; users_this_month: number; by_status: Record<string, number> }, []);
  const [f, setF] = useState<(Omit<AS, 'daily_limit_per_user' | 'monthly_message_budget' | 'max_output_tokens'> & { daily: string; monthly: string; tokens: string }) | null>(null);
  const [n, setN] = useState({ title: '', body: '' }); const [edit, setEdit] = useState<KB | null>(null);
  if (s.data && !f) setF({ ...s.data, daily: String(s.data.daily_limit_per_user), monthly: String(s.data.monthly_message_budget), tokens: String(s.data.max_output_tokens) });
  async function save(e: FormEvent) {
    e.preventDefault(); if (!f) return;
    const { error } = await supabase.from('assistant_settings').update({ is_enabled: f.is_enabled, model: f.model, daily_limit_per_user: Number(f.daily), monthly_message_budget: Number(f.monthly), max_output_tokens: Number(f.tokens), disclaimer: f.disclaimer, extra_instructions: f.extra_instructions }).eq('id', true);
    setMsg(error ? { kind: 'error', text: 'One of the values is out of range.' } : { kind: 'success', text: 'Saved.' }); await Promise.all([s.reload(), rep.reload()]);
  }
  async function addKb(e: FormEvent) { e.preventDefault(); const { error } = await supabase.from('assistant_knowledge').insert({ title: n.title, body: n.body }); setMsg(error ? { kind: 'error', text: 'Give a title (3+ characters) and text (10+ characters).' } : { kind: 'success', text: 'Added.' }); if (!error) setN({ title: '', body: '' }); await kb.reload(); }
  async function saveKb(e: FormEvent) { e.preventDefault(); if (!edit) return; const { error } = await supabase.from('assistant_knowledge').update({ title: edit.title, body: edit.body, is_enabled: edit.is_enabled }).eq('id', edit.id); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); if (!error) setEdit(null); await kb.reload(); }
  async function delKb(id: string) { const { error } = await supabase.from('assistant_knowledge').delete().eq('id', id); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Deleted.' }); await kb.reload(); }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <Banner kind="info">The assistant runs in a Supabase Edge Function that uses your own AI provider key (see SETUP). It answers only from the facts below plus general study guidance, never from private member data, and conversations are not stored. Crisis wording gets a fixed caring reply without calling the AI. Turn it on only after the function is deployed.</Banner>
      {rep.data && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Questions today', rep.data.today], ['This month', rep.data.this_month], ['People this month', rep.data.users_this_month], ['Crisis redirects', rep.data.by_status.crisis_redirect ?? 0]].map(([l, v]) => <GlassCard key={String(l)} className="p-4"><p className="text-xs text-[var(--muted)]">{l}</p><p className="text-2xl font-semibold">{v}</p></GlassCard>)}</div>}
      {f && <GlassCard className="p-5"><form onSubmit={save} className="grid gap-3 sm:grid-cols-2"><h2 className="text-xl sm:col-span-2">Settings</h2>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.is_enabled} onChange={(e) => setF({ ...f, is_enabled: e.target.checked })} />Assistant is on for signed-in members</label>
        <TextField label="Model" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} /><TextField label="Longest answer (tokens)" type="number" value={f.tokens} onChange={(e) => setF({ ...f, tokens: e.target.value })} />
        <TextField label="Questions per person per day" type="number" value={f.daily} onChange={(e) => setF({ ...f, daily: e.target.value })} /><TextField label="Questions for everyone per month (spending cap)" type="number" value={f.monthly} onChange={(e) => setF({ ...f, monthly: e.target.value })} />
        <div className="sm:col-span-2"><label htmlFor="dis" className="mb-1.5 block text-sm font-medium">Notice shown above the chat</label><textarea id="dis" className="field min-h-16" value={f.disclaimer} onChange={(e) => setF({ ...f, disclaimer: e.target.value })} /></div>
        <div className="sm:col-span-2"><label htmlFor="ex" className="mb-1.5 block text-sm font-medium">Extra instructions (optional, e.g. tone)</label><textarea id="ex" className="field min-h-16" value={f.extra_instructions} onChange={(e) => setF({ ...f, extra_instructions: e.target.value })} /></div>
        <div className="sm:col-span-2"><Button type="submit">Save settings</Button></div></form></GlassCard>}
      <GlassCard className="grid gap-3 p-5"><h2 className="t-card">Facts the assistant may use</h2>
        <p className="text-sm text-[var(--muted)]">Write only things that are true and that you are happy for any member to read. If a fact is not here, the assistant will say it does not know.</p>
        {(kb.data ?? []).map((k) => edit?.id === k.id ? (
          <form key={k.id} onSubmit={saveKb} className="grid gap-2 rounded-xl border border-[var(--line,#ddd)] p-3"><TextField label="Title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /><textarea aria-label="Text" className="field min-h-24" value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.is_enabled} onChange={(e) => setEdit({ ...edit, is_enabled: e.target.checked })} />In use</label><div className="flex gap-2"><Button type="submit">Save</Button><Button type="button" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div></form>
        ) : <div key={k.id} className="flex flex-wrap items-start justify-between gap-2 text-sm"><div className="min-w-0"><p className="font-medium">{k.title}{k.is_enabled ? '' : ' (off)'}</p><p className="break-words text-[var(--muted)]">{k.body}</p></div><span className="flex gap-2"><Button variant="ghost" onClick={() => setEdit(k)}>Edit</Button><Button variant="ghost" onClick={() => delKb(k.id)}>Delete</Button></span></div>)}
        <form onSubmit={addKb} className="grid gap-2 border-t border-[var(--line,#ddd)] pt-3"><TextField label="New fact: title" value={n.title} onChange={(e) => setN({ ...n, title: e.target.value })} /><div><label htmlFor="nb" className="mb-1.5 block text-sm font-medium">Text</label><textarea id="nb" className="field min-h-20" value={n.body} onChange={(e) => setN({ ...n, body: e.target.value })} /></div><div><Button type="submit">Add fact</Button></div></form>
      </GlassCard>
    </div>
  );
}
