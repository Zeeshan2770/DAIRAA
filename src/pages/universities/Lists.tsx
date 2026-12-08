import { useState } from 'react';
import { BadgeDollarSign, CalendarClock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';
import { DEADLINE, Honesty, Locked, OPEN, Pill, SourceNote } from './shared';

type Sch = { id: string; university_id: string | null; university_name: string | null; name: string; kind: string | null; open_status: string; source_url: string | null; source_type: string; detail: string | null; eligibility: string | null; amount_text: string | null; deadline_text: string | null; detail_unlocked: boolean };
type Dl = { id: string; university_id: string; university_name: string; status: string; intake: string | null; key_dates: string | null; source_url: string | null; source_type: string; checked_on: string | null; detail_unlocked: boolean };

export function Scholarships() {
  const [q, setQ] = useState(''); const [open, setOpen] = useState('');
  const d = useAsync(async () => unwrap(await supabase.rpc('list_scholarships', { p_search: q || null, p_open: open || null })) as Sch[], [q, open]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:grid-cols-2">
        <TextField label="Search scholarships" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Scholarship or university" />
        <SelectField label="Status" value={open} onChange={(e) => setOpen(e.target.value)} placeholder="Any status" options={[{ value: 'open', label: 'Reported open' }, { value: 'not_confirmed', label: 'Not confirmed open' }, { value: 'unknown', label: 'Unknown' }]} />
      </form>
      <Banner kind="info">Most scholarships here are &ldquo;not confirmed open&rdquo;: the research found the scheme but not a current application window. Check the official page for the current cycle.</Banner>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading ? <Skeleton className="h-40" /> : !d.data?.length ? <EmptyState icon={<BadgeDollarSign className="h-6 w-6" />} title="No scholarships match" body="Try a different search or status." />
        : <>
          {!d.data[0].detail_unlocked && <Locked what="Scholarship eligibility, amounts and deadlines" />}
          <ul className="grid gap-3 md:grid-cols-2">{d.data.map((s) => (
            <li key={s.id}><GlassCard className="grid h-full gap-1.5 p-4 text-sm">
              <h2 className="text-base font-semibold">{s.name}</h2>
              <p className="text-[var(--muted)]">{s.university_name ?? 'External scheme'}{s.kind ? ` · ${s.kind}` : ''}</p>
              <div><Pill tone={s.open_status === 'open' ? 'good' : 'plain'}>{OPEN[s.open_status]}</Pill></div>
              {s.detail_unlocked && <>{s.detail && <p>{s.detail}</p>}{s.eligibility && <p className="text-[var(--muted)]">Eligibility: {s.eligibility}</p>}{s.amount_text && <p className="text-[var(--muted)]">Amount: {s.amount_text}</p>}{s.deadline_text && <p className="text-[var(--muted)]">Deadline: {s.deadline_text}</p>}</>}
              <SourceNote type={s.source_type} url={s.source_url} />
            </GlassCard></li>))}</ul></>}
      <Honesty />
    </div>
  );
}

export function Deadlines() {
  const [status, setStatus] = useState('');
  const d = useAsync(async () => unwrap(await supabase.rpc('list_deadlines')) as Dl[], []);
  const rows = (d.data ?? []).filter((x) => !status || x.status === status);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <SelectField label="Show" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All admission notices" options={Object.entries(DEADLINE).map(([v, l]) => ({ value: v, label: l }))} className="max-w-xs" />
      <Banner kind="info">These are admission windows found during research, many from secondary sources. They are not guaranteed. Confirm every date on the university&rsquo;s official website.</Banner>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading ? <Skeleton className="h-40" /> : !rows.length ? <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="Nothing to show" />
        : <>
          {d.data && d.data[0] && !d.data[0].detail_unlocked && <Locked what="Exact admission dates" />}
          <ul className="grid gap-3 md:grid-cols-2">{rows.map((x) => (
            <li key={x.id}><GlassCard className="grid h-full gap-1.5 p-4 text-sm">
              <h2 className="text-base font-semibold">{x.university_name}</h2>
              <div><Pill tone={x.status === 'open_now' ? 'good' : 'plain'}>{DEADLINE[x.status] ?? x.status}</Pill></div>
              {x.intake && <p>{x.intake}</p>}{x.key_dates && <p className="text-[var(--muted)]">{x.key_dates}</p>}
              <SourceNote type={x.source_type} url={x.source_url} />{x.checked_on && <p className="text-xs text-[var(--muted)]">Checked {x.checked_on}</p>}
            </GlassCard></li>))}</ul></>}
      <Honesty />
    </div>
  );
}
