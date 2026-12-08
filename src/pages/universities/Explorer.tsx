import { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Flag, GitCompare, Search, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';
import { CATEGORY, DEADLINE, Honesty, Locked, OPEN, PROVINCES, Pill, SECTOR, SourceNote, errText, money, type Profile, type Uni } from './shared';

type Msg = { kind: 'error' | 'success'; text: string } | null;

export default function Explorer({ savedOnly }: { savedOnly?: boolean }) {
  const [q, setQ] = useState(''); const [prov, setProv] = useState(''); const [sec, setSec] = useState(''); const [cat, setCat] = useState('');
  const [openId, setOpenId] = useState<string | null>(null); const [pick, setPick] = useState<string[]>([]); const [cmp, setCmp] = useState<Profile[] | null>(null);
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState('');
  const d = useAsync(async () => {
    const [u, s] = await Promise.all([supabase.from('universities').select('*').order('name'), supabase.from('saved_universities').select('university_id,note')]);
    return { unis: unwrap(u) as Uni[], saved: unwrap(s) as { university_id: string; note: string | null }[] };
  }, []);
  const savedSet = useMemo(() => new Set((d.data?.saved ?? []).map((x) => x.university_id)), [d.data]);
  const list = useMemo(() => (d.data?.unis ?? []).filter((u) =>
    (!savedOnly || savedSet.has(u.id)) && (!prov || u.province === prov) && (!sec || u.sector === sec) && (!cat || u.category === cat) &&
    (!q.trim() || `${u.name} ${u.city ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [d.data, savedOnly, savedSet, prov, sec, cat, q]);

  async function toggleSave(id: string) {
    setBusy(id); setMsg(null);
    try {
      if (savedSet.has(id)) { const { error } = await supabase.rpc('unsave_university', { p_id: id }); if (error) throw error; }
      else { const { error } = await supabase.rpc('save_university', { p_id: id, p_note: null }); if (error) throw error; }
      await d.reload();
    } catch (e) { setMsg({ kind: 'error', text: errText(e) }); } finally { setBusy(''); }
  }
  async function compare() {
    setBusy('cmp'); setMsg(null);
    try { setCmp(unwrap(await supabase.rpc('compare_universities', { p_ids: pick })) as Profile[]); }
    catch (e) { setMsg({ kind: 'error', text: errText(e) }); } finally { setBusy(''); }
  }
  const togglePick = (id: string) => { setCmp(null); setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1"><TextField label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="University or city" /><Search className="pointer-events-none absolute right-3 top-[2.45rem] h-4 w-4 text-[var(--muted)]" aria-hidden /></div>
        <SelectField label="Province" value={prov} onChange={(e) => setProv(e.target.value)} placeholder="All provinces" options={PROVINCES.map((p) => ({ value: p, label: p }))} />
        <SelectField label="Sector" value={sec} onChange={(e) => setSec(e.target.value)} placeholder="Public or private" options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }, { value: 'unknown', label: 'Not confirmed' }]} />
        <SelectField label="Field" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="All fields" options={Object.entries(CATEGORY).map(([v, l]) => ({ value: v, label: l }))} />
      </form>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.error && <Banner kind="error">{d.error}</Banner>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
        <span className="text-[var(--muted)]">{d.loading ? 'Loading…' : `${list.length} ${list.length === 1 ? 'university' : 'universities'}`}</span>
        <div className="flex items-center gap-2">
          <span className="text-[var(--muted)]">{pick.length} selected to compare</span>
          <Button variant="ghost" disabled={pick.length < 2} loading={busy === 'cmp'} onClick={compare}><GitCompare className="h-4 w-4" aria-hidden /> Compare</Button>
          {pick.length > 0 && <Button variant="ghost" onClick={() => { setPick([]); setCmp(null); }}>Clear</Button>}
        </div>
      </div>
      {cmp && <Comparison items={cmp} onClose={() => setCmp(null)} />}
      {d.loading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)}</div>
        : list.length === 0 ? <EmptyState icon={<Search className="h-6 w-6" />} title={savedOnly ? 'No saved universities yet' : 'No universities match'} body={savedOnly ? 'Use the bookmark on any university in Explore to keep it here.' : 'Try clearing a filter.'} />
        : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((u) => (
          <li key={u.id}><GlassCard className="flex h-full flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <button className="text-left" onClick={() => setOpenId(u.id)}><h2 className="text-lg leading-snug underline-offset-2 hover:underline">{u.name}</h2></button>
              <button aria-label={savedSet.has(u.id) ? `Remove ${u.name} from saved` : `Save ${u.name}`} aria-pressed={savedSet.has(u.id)} disabled={busy === u.id} onClick={() => toggleSave(u.id)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-[var(--card)]">
                {savedSet.has(u.id) ? <BookmarkCheck className="h-5 w-5" aria-hidden /> : <Bookmark className="h-5 w-5" aria-hidden />}
              </button>
            </div>
            <p className="text-sm text-[var(--muted)]">{[u.city, u.province].filter(Boolean).join(', ')}</p>
            <div className="flex flex-wrap gap-1.5"><Pill>{SECTOR[u.sector]}</Pill>{u.category && <Pill>{CATEGORY[u.category] ?? u.category}</Pill>}<Pill tone="warn">Partly verified</Pill></div>
            <label className="mt-auto flex min-h-[40px] items-center gap-2 pt-2 text-sm"><input type="checkbox" checked={pick.includes(u.id)} onChange={() => togglePick(u.id)} className="h-4 w-4" /> Add to comparison</label>
          </GlassCard></li>))}</ul>}
      {openId && <Detail id={openId} saved={savedSet.has(openId)} onClose={() => setOpenId(null)} onToggleSave={() => toggleSave(openId)} />}
      <Honesty />
    </div>
  );
}

function Detail({ id, saved, onClose, onToggleSave }: { id: string; saved: boolean; onClose: () => void; onToggleSave: () => void }) {
  const p = useAsync(async () => unwrap(await supabase.rpc('university_profile', { p_id: id })) as Profile, [id]);
  const [rep, setRep] = useState(false); const [text, setText] = useState(''); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  async function report() {
    setBusy(true); setMsg(null);
    try { const { error } = await supabase.rpc('report_university_issue', { p_university: id, p_kind: 'university', p_message: text }); if (error) throw error; setMsg({ kind: 'success', text: 'Thank you. The DAIRA team will review it.' }); setText(''); setRep(false); }
    catch (e) { setMsg({ kind: 'error', text: errText(e) }); } finally { setBusy(false); }
  }
  const u = p.data?.university;
  return (
    <div role="dialog" aria-modal="true" aria-label={u?.name ?? 'University details'} className="fixed inset-0 z-50 grid place-items-end bg-[#183B63]/30 backdrop-blur-sm sm:place-items-center" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="glass-strong max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-2xl">{u?.name ?? 'Loading…'}</h2>{u && <p className="text-sm text-[var(--muted)]">{[u.city, u.province].filter(Boolean).join(', ')}{u.established_year ? ` · est. ${u.established_year}` : ''}</p>}</div>
          <button autoFocus aria-label="Close" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[var(--card)]"><X className="h-5 w-5" aria-hidden /></button>
        </div>
        {p.error && <Banner kind="error">{p.error}</Banner>}
        {p.loading && <Skeleton className="mt-4 h-40" />}
        {p.data && u && ((pd: Profile) => <div className="mt-4 grid gap-5 text-sm">
          <div className="flex flex-wrap gap-1.5"><Pill>{SECTOR[u.sector]}</Pill>{u.category && <Pill>{CATEGORY[u.category] ?? u.category}</Pill>}<Pill tone="warn">Partly verified{u.data_as_of ? `, as of ${u.data_as_of}` : ''}</Pill><Pill>{u.hec_status === 'confirmed' ? 'HEC recognition confirmed' : u.hec_status === 'seen_in_search_snippet' ? 'HEC listing seen in a search result: confirm on hec.gov.pk' : 'HEC recognition not confirmed'}</Pill></div>
          <div className="flex flex-wrap gap-2">
            {u.website && <a className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[var(--glass-border)] px-3 underline-offset-2 hover:underline" href={u.website} target="_blank" rel="noopener noreferrer">Official website <ExternalLink className="inline h-3.5 w-3.5" aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>}
            {u.admissions_url && <a className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[var(--glass-border)] px-3 underline-offset-2 hover:underline" href={u.admissions_url} target="_blank" rel="noopener noreferrer">Admissions page <ExternalLink className="inline h-3.5 w-3.5" aria-hidden /></a>}
            {u.fees_url && <a className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[var(--glass-border)] px-3 underline-offset-2 hover:underline" href={u.fees_url} target="_blank" rel="noopener noreferrer">Fee page <ExternalLink className="inline h-3.5 w-3.5" aria-hidden /></a>}
            {u.scholarships_url && <a className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[var(--glass-border)] px-3 underline-offset-2 hover:underline" href={u.scholarships_url} target="_blank" rel="noopener noreferrer">Scholarships page <ExternalLink className="inline h-3.5 w-3.5" aria-hidden /></a>}
            <Button variant="ghost" onClick={onToggleSave}>{saved ? 'Remove from saved' : 'Save'}</Button>
          </div>
          {u.entry_test && <section><h3 className="font-semibold">Entry test</h3><p>{u.entry_test}</p></section>}
          <section><h3 className="font-semibold">Programmes recorded ({pd.programs.length})</h3>
            {pd.programs.length === 0 ? <p className="text-[var(--muted)]">No programmes have been recorded yet. See the programmes page on the official website.</p>
              : <ul className="mt-1 grid gap-1 sm:grid-cols-2">{pd.programs.map((g) => <li key={g.id} className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5"><span className="font-medium">{g.name}</span>{(g.duration || g.level) && <span className="text-[var(--muted)]"> · {[g.level, g.duration].filter(Boolean).join(', ')}</span>}{g.source_type === 'secondary' && <span className="block text-xs text-[var(--muted)]">From a secondary source: confirm on the official site</span>}</li>)}</ul>}
            <p className="mt-1 text-xs text-[var(--muted)]">This may not be the full list. Programme availability changes each admission cycle.</p></section>
          <section><h3 className="font-semibold">Fees</h3>
            {pd.detail_unlocked ? (pd.fees.length ? <ul className="mt-1 grid gap-1">{pd.fees.map((f) => <li key={f.id} className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5"><strong>{money(f.amount, f.currency)}</strong> · {[f.cycle, f.category].filter(Boolean).join(' · ')}{f.note && <span className="block text-xs text-[var(--muted)]">{f.note}</span>}<SourceNote type={f.source_type} url={f.source_url} /></li>)}</ul> : <p className="text-[var(--muted)]">No fee amount has been extracted yet. Use the fee page on the official website.</p>)
              : <Locked what={pd.fee_count ? `${pd.fee_count} recorded fee ${pd.fee_count === 1 ? 'entry' : 'entries'}` : 'Fee detail'} />}</section>
          <section><h3 className="font-semibold">Admission dates</h3>
            {pd.deadlines.length === 0 ? <p className="text-[var(--muted)]">Nothing recorded.</p> : <ul className="mt-1 grid gap-1">{pd.deadlines.map((x) => <li key={x.id} className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5"><Pill tone={x.status === 'open_now' ? 'good' : 'plain'}>{DEADLINE[x.status] ?? x.status}</Pill> {x.intake}{x.key_dates && <span className="block">{x.key_dates}</span>}<SourceNote type={x.source_type} url={x.source_url} />{x.checked_on && <span className="block text-xs text-[var(--muted)]">Checked {x.checked_on}</span>}</li>)}</ul>}
            {!pd.detail_unlocked && pd.deadlines.length > 0 && <div className="mt-2"><Locked what="Exact dates" /></div>}</section>
          <section><h3 className="font-semibold">Scholarships ({pd.scholarships.length})</h3>
            {pd.scholarships.length === 0 ? <p className="text-[var(--muted)]">None recorded.</p> : <ul className="mt-1 grid gap-1">{pd.scholarships.map((s) => <li key={s.id} className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5"><span className="font-medium">{s.name}</span> <Pill>{OPEN[s.open_status]}</Pill>{pd.scholarship_detail_unlocked && <>{s.detail && <span className="block">{s.detail}</span>}{s.eligibility && <span className="block text-[var(--muted)]">Eligibility: {s.eligibility}</span>}{s.amount_text && <span className="block text-[var(--muted)]">Amount: {s.amount_text}</span>}</>}<SourceNote type={s.source_type} url={s.source_url} /></li>)}</ul>}
            {!pd.scholarship_detail_unlocked && pd.scholarships.length > 0 && <div className="mt-2"><Locked what="Scholarship eligibility and amounts" /></div>}</section>
          {(u.contact.length > 0 || u.campuses.length > 0) && <section><h3 className="font-semibold">Contact and campuses</h3>
            {u.contact.map((c, i) => <p key={i}>{[c.purpose, c.email, c.phone, c.address].filter(Boolean).join(' · ')}</p>)}
            {u.campuses.length > 0 && <p className="text-[var(--muted)]">Campuses seen in research (provisional): {u.campuses.map((c) => c.name).join(', ')}</p>}</section>}
          {u.notes && <section><h3 className="font-semibold">Research notes</h3><p className="text-[var(--muted)]">{u.notes}</p></section>}
          <section>
            {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
            {rep ? <div className="grid gap-2"><TextField label="What looks wrong or out of date?" value={text} onChange={(e) => setText(e.target.value)} hint="10 to 1500 characters. Do not include personal information." /><div className="flex gap-2"><Button loading={busy} onClick={report} disabled={text.trim().length < 10}>Send report</Button><Button variant="ghost" onClick={() => setRep(false)}>Cancel</Button></div></div>
              : <Button variant="ghost" onClick={() => setRep(true)}><Flag className="h-4 w-4" aria-hidden /> Report a problem with this information</Button>}
          </section>
          <Honesty />
        </div>)(p.data)}
      </div>
    </div>
  );
}

function Comparison({ items, onClose }: { items: Profile[]; onClose: () => void }) {
  const rows: [string, (p: Profile) => React.ReactNode][] = [
    ['Location', (p) => [p.university.city, p.university.province].filter(Boolean).join(', ') || '—'],
    ['Sector', (p) => SECTOR[p.university.sector]], ['Field', (p) => (p.university.category ? CATEGORY[p.university.category] : '—')],
    ['Established', (p) => p.university.established_year ?? '—'], ['Entry test', (p) => p.university.entry_test ?? 'Not recorded'],
    ['Programmes recorded', (p) => p.programs.length], ['Scholarships recorded', (p) => p.scholarships.length],
    ['Lowest recorded fee', (p) => (p.fees.length ? money(Math.min(...p.fees.map((f) => f.amount)), p.fees[0].currency) : p.detail_unlocked ? 'None extracted' : 'Plan detail')],
    ['Admission window', (p) => p.deadlines[0] ? DEADLINE[p.deadlines[0].status] : 'Nothing recorded'],
    ['Data status', () => 'Partly verified'],
  ];
  return (
    <GlassCard className="overflow-x-auto p-4">
      <div className="mb-2 flex items-center justify-between"><h2 className="text-lg">Side-by-side comparison</h2><button aria-label="Close comparison" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[var(--card)]"><X className="h-4 w-4" aria-hidden /></button></div>
      <table className="w-full min-w-[520px] text-left text-sm"><thead><tr><th className="p-2" scope="col"><span className="sr-only">Measure</span></th>{items.map((p) => <th key={p.university.id} scope="col" className="p-2 align-bottom">{p.university.name}</th>)}</tr></thead>
        <tbody>{rows.map(([l, f]) => <tr key={l} className="border-t border-[var(--glass-border)]"><th scope="row" className={cx('p-2 font-medium text-[var(--muted)]')}>{l}</th>{items.map((p) => <td key={p.university.id} className="p-2">{f(p)}</td>)}</tr>)}</tbody></table>
      <p className="mt-2 text-xs text-[var(--muted)]">Blank or missing values mean the research has not recorded them, not that they do not exist.</p>
    </GlassCard>
  );
}
