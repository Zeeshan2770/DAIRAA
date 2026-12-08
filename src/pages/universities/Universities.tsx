import { useSearchParams } from 'react-router-dom';
import { cx } from '@/ui/primitives';
import Explorer from './Explorer';
import { Deadlines, Scholarships } from './Lists';
import Tracker from './Tracker';
import Matcher from './Matcher';

const TABS = [['explore', 'Explore'], ['saved', 'Saved'], ['scholarships', 'Scholarships'], ['deadlines', 'Admission dates'], ['tracker', 'My applications'], ['matcher', 'Matcher']] as const;

export default function Universities() {
  const [sp, setSp] = useSearchParams();
  const tab = (TABS.find(([k]) => k === sp.get('tab'))?.[0]) ?? 'explore';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div><h1 className="text-3xl">University tools</h1><p className="text-sm text-[var(--muted)]">Explore universities, scholarships and admission windows, track your applications and find a shortlist. Everything is labelled with how well it has been verified.</p></div>
      <div className="glass-solid flex max-w-full overflow-x-auto rounded-xl p-1" role="tablist" aria-label="University tools">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setSp({ tab: k })} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{l}</button>)}
      </div>
      <div role="tabpanel">
        {tab === 'explore' && <Explorer />}{tab === 'saved' && <Explorer savedOnly />}{tab === 'scholarships' && <Scholarships />}
        {tab === 'deadlines' && <Deadlines />}{tab === 'tracker' && <Tracker />}{tab === 'matcher' && <Matcher />}
      </div>
    </div>
  );
}
