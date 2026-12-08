import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, Chips, EmptyState, GlassCard, SelectField, TextField } from '@/ui/primitives';
import { CATEGORY, PROVINCES, Pill, SECTOR, errText } from './shared';

type Res = { id: string; name: string; city: string | null; province: string | null; sector: string; category: string | null; score: number; max: number; reasons: string[] };
type Out = { results: Res[]; advanced: boolean; remaining: number | null; limit: number | null };
type W = { key: string; label: string; weight: number; is_advanced: boolean };

export default function Matcher() {
  const [provs, setProvs] = useState<string[]>([]); const [cats, setCats] = useState<string[]>([]); const [sec, setSec] = useState(''); const [prog, setProg] = useState(''); const [city, setCity] = useState('');
  const [out, setOut] = useState<Out | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const w = useAsync(async () => unwrap(await supabase.from('university_match_weights').select('*').order('weight', { ascending: false })) as W[], []);
  const st = useAsync(async () => unwrap(await supabase.rpc('feature_status', { k: 'university_matcher' })) as { enabled: boolean; remaining: number | null; limit: number | null; unlimited: boolean }, [out]);
  const catLabels = Object.values(CATEGORY);
  async function run() {
    setBusy(true); setErr('');
    try {
      const prefs = { provinces: provs, categories: cats.map((l) => Object.keys(CATEGORY).find((k) => CATEGORY[k] === l)), sector: sec, program: prog, cities: city.split(',').map((x) => x.trim()).filter(Boolean) };
      setOut(unwrap(await supabase.rpc('run_university_match', { p: prefs })) as Out);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <GlassCard className="grid gap-4 p-4">
        <p className="text-sm text-[var(--muted)]">Tell us what you are looking for. We compare it with what DAIRA has recorded and show why each university appeared. This is a search aid. It does <strong>not</strong> predict whether you would be admitted.</p>
        <Chips label="Province" options={PROVINCES} value={provs} onChange={setProvs} />
        <Chips label="Field" options={catLabels} value={cats} onChange={setCats} />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label="Public or private" value={sec} onChange={(e) => setSec(e.target.value)} placeholder="No preference" options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }]} />
          <TextField label="Programme keyword" value={prog} maxLength={80} onChange={(e) => setProg(e.target.value)} placeholder="e.g. computer science" />
          <TextField label="Cities (Plus and Premium)" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lahore, Islamabad" hint="Comma separated" />
        </div>
        <div className="flex flex-wrap items-center gap-3"><Button loading={busy} onClick={run}><Sparkles className="h-4 w-4" aria-hidden /> Find matches</Button>
          {st.data && <span className="text-sm text-[var(--muted)]">{st.data.unlimited ? 'Unlimited runs on your plan' : st.data.remaining != null ? `${st.data.remaining} of ${st.data.limit} runs left this month` : ''} · <Link to="/app/membership" className="underline">Membership</Link></span>}</div>
      </GlassCard>
      {err && <Banner kind="error">{err}</Banner>}
      {out && (out.results.length === 0 ? <EmptyState icon={<Sparkles className="h-6 w-6" />} title="No matches" body="Nothing recorded fits all of that. Try fewer filters." />
        : <><p className="text-sm text-[var(--muted)]" aria-live="polite">{out.results.length} matches{out.advanced ? ' (advanced matching on)' : '. City, open-window and scholarship matching are available on Plus and Premium'}.</p>
          <ul className="grid gap-3 md:grid-cols-2">{out.results.map((r) => (
            <li key={r.id}><GlassCard className="grid h-full gap-1.5 p-4 text-sm">
              <div className="flex items-start justify-between gap-2"><h2 className="text-base font-semibold">{r.name}</h2><span className="shrink-0 rounded-full border border-[var(--glass-border)] px-2.5 py-0.5 text-xs" aria-label={`Matches ${r.score} of ${r.max} points`}>{r.score} / {r.max}</span></div>
              <p className="text-[var(--muted)]">{[r.city, r.province].filter(Boolean).join(', ')}</p>
              <div className="flex flex-wrap gap-1.5"><Pill>{SECTOR[r.sector]}</Pill><Pill tone="warn">Partly verified</Pill></div>
              <ul className="list-disc pl-5">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
            </GlassCard></li>))}</ul></>)}
      {w.data && <details className="text-sm"><summary className="cursor-pointer font-medium">How scoring works</summary>
        <ul className="mt-2 grid gap-1">{w.data.map((x) => <li key={x.key}>{x.label}: {x.weight} points{x.is_advanced ? ' (Plus and Premium)' : ''}</li>)}</ul>
        <p className="mt-2 text-[var(--muted)]">Only criteria you filled in count. Missing data counts as no match, not as a bad match.</p></details>}
    </div>
  );
}
