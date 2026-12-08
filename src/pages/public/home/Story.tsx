import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, GraduationCap, HeartHandshake, Users } from 'lucide-react';
import { useMotion } from '@/ui/motion';
import { InView, SectionHead } from './shared';

export function Intro() {
  return (
    <section aria-labelledby="intro-h" className="mx-auto max-w-7xl px-4 py-16 lg:py-24">
      <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <InView>
          <SectionHead id="intro-h" eyebrow="Introducing DAIRA" title="More Than a Platform. A Pathway to Possibility." />
          <div className="mt-6 grid max-w-2xl gap-4 text-lg text-[var(--muted)]">
            <p>Finding the right educational opportunity should not depend on where a student lives, who they know or how easily they can navigate complicated information.</p>
            <p>DAIRA brings opportunities, guidance and meaningful connections together so students can explore their options with greater clarity and confidence.</p>
            <p>From university discovery and scholarships to mentorship and financial assistance, DAIRA aims to make the journey toward higher education more accessible.</p>
          </div>
          <Link to="/about" className="btn-primary sheen mt-8 inline-flex">Learn more about DAIRA</Link>
        </InView>
        <InView delay={120} className="relative">
          <div className="relative mx-auto max-w-md rounded-[2rem] border border-[var(--glass-border)] bg-[var(--bg-2)] p-6 sm:p-8">
            <p className="t-label text-accent">Our belief</p>
            <p className="mt-3 text-3xl font-bold leading-tight text-[var(--heading)]">Potential exists everywhere. Opportunity should too.</p>
            <ul className="mt-6 grid gap-3">
              {[[GraduationCap, 'Universities and programmes'], [Award, 'Scholarships and funding'], [Users, 'Mentors and guidance'], [HeartHandshake, 'Financial assistance']].map(([I, t], i) => {
                const Icon = I as typeof Users;
                return <li key={t as string} className="glass stagger-item flex items-center gap-3 rounded-xl p-3" style={{ marginLeft: i % 2 ? '1.5rem' : 0, '--i': i } as React.CSSProperties}><span className="grid h-9 w-9 place-items-center rounded-lg bg-sage text-accent"><Icon className="h-4 w-4" aria-hidden /></span><span className="font-medium text-[var(--heading)]">{t as string}</span></li>;
              })}
            </ul>
          </div>
        </InView>
      </div>
    </section>
  );
}

const STEPS = [
  { k: 'The Potential', t: 'Across Pakistan, students carry ambitions that extend far beyond their circumstances.' },
  { k: 'The Challenge', t: 'But discovering the right university, understanding scholarships and finding reliable guidance can be difficult.' },
  { k: 'The Connection', t: 'What if opportunities, information and guidance could exist in one connected space?' },
  { k: 'The DAIRA Vision', t: 'DAIRA brings these possibilities closer together, helping students discover, understand and pursue the opportunities ahead of them.' },
];
const SCATTER: Array<[number, number, number]> = [[70, 80, -8], [300, 60, 6], [330, 190, -4], [60, 230, 5], [250, 320, -7], [120, 340, 4]];
const NODES: Array<[string, number, number]> = [['Universities', 200, 50], ['Scholarships', 340, 160], ['Mentors', 290, 310], ['Guidance', 110, 310], ['Students', 60, 160]];

/** The network assembles as the story advances: scattered pieces, then connections, then the DAIRA circle. */
function Network({ step }: { step: number }) {
  const joined = step >= 2; const circle = step >= 3;
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full" role="img" aria-label="Separate opportunity cards gradually connect into a single circle around DAIRA">
      <circle cx="200" cy="200" r="150" fill="none" stroke="#2058A5" strokeWidth="1.5" strokeOpacity={circle ? 0.35 : 0} pathLength={1} transform="rotate(-90 200 200)" className="net-fade net-line" style={{ strokeDashoffset: circle ? 0 : 1, transitionDuration: '0.7s, 1.6s' }} />
      {SCATTER.map(([x, y, r], i) => <g key={i} className="net-fade" style={{ opacity: step <= 1 ? 1 : joined ? 0 : 0.4 }} transform={`rotate(${r} ${x} ${y})`}><g className={['float-a', 'float-b', 'float-c'][i % 3]}><rect x={x - 28} y={y - 18} width="56" height="36" rx="8" fill="var(--card)" stroke="#649BE8" strokeOpacity={step === 1 ? 0.9 : 0.4} /><rect x={x - 18} y={y - 8} width="28" height="4" rx="2" fill="#649BE8" opacity=".6" /><rect x={x - 18} y={y + 2} width="20" height="4" rx="2" fill="#649BE8" opacity=".35" /></g></g>)}
      {NODES.map(([n, x, y], i) => <g key={n} className="net-fade" style={{ opacity: joined ? 1 : 0, transitionDelay: `${i * 80}ms` }}>
        <line x1="200" y1="200" x2={x} y2={y} stroke="#649BE8" strokeWidth="1.5" strokeOpacity=".6" pathLength={1} className="net-line" style={{ strokeDashoffset: joined ? 0 : 1, transitionDelay: `${i * 120}ms` }} />
        <circle cx={x} cy={y} r="22" fill="var(--card)" stroke="#3478D4" strokeWidth="2" className="net-pop" style={{ transform: joined ? 'scale(1)' : 'scale(0.3)', transitionDelay: `${300 + i * 120}ms` }} /><circle cx={x} cy={y} r="6" fill="#3478D4" className="net-pop" style={{ transform: joined ? 'scale(1)' : 'scale(0.3)', transitionDelay: `${380 + i * 120}ms` }} />
        <text x={x} y={y + (y < 200 ? -32 : 40)} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--heading)">{n}</text></g>)}
      <g className="net-fade" style={{ opacity: joined ? 1 : 0.9 }}>{circle && <circle cx="200" cy="200" r="34" fill="none" stroke="#3478D4" strokeWidth="2" className="net-ripple" />}<circle cx="200" cy="200" r={circle ? 34 : 18} fill="#2058A5" className="net-fade" /><circle cx="200" cy="200" r={circle ? 13 : 8} fill="#D8E8FF" className="net-fade" /></g>
      {step === 0 && [[110, 120], [210, 100], [300, 150], [150, 260], [260, 280]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#3478D4" className="net-pulse" style={{ animationDelay: `${i * 300}ms` }} />)}
    </svg>
  );
}

export function MissionStory() {
  const { m } = useMotion(); const [step, setStep] = useState(0); const refs = useRef<Array<HTMLLIElement | null>>([]);
  useEffect(() => {
    if (!m.enabled || typeof IntersectionObserver === 'undefined') { setStep(3); return; }
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step)); }, { rootMargin: '-45% 0px -45% 0px' });
    refs.current.forEach((el) => el && io.observe(el)); return () => io.disconnect();
  }, [m.enabled]);
  return (
    <section id="story" aria-labelledby="story-h" className="scroll-mt-16 bg-[var(--bg-2)] py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead id="story-h" eyebrow="Why DAIRA exists" title="Every student has potential. Not every student has access to opportunity." />
        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          <ol className="grid gap-6 lg:gap-[22vh]">
            {STEPS.map((s, i) => (
              <li key={s.k} ref={(el) => { refs.current[i] = el; }} data-step={i} className={'rounded-2xl border border-l-4 p-6 transition-all duration-500 ' + (m.enabled && step !== i ? 'border-transparent bg-transparent' : 'border-[var(--glass-border)] border-l-azure bg-[var(--card)] shadow-glass')}>
                <p className="t-label text-accent">0{i + 1} · {s.k}</p><p className="mt-2 text-xl font-medium leading-relaxed text-[var(--heading)]">{s.t}</p>
              </li>))}
          </ol>
          <div className="lg:sticky lg:top-24 lg:h-[min(70vh,520px)] lg:self-start"><div className="mx-auto aspect-square max-h-[520px] w-full max-w-lg rounded-[2rem] border border-[var(--glass-border)] bg-[var(--card)] p-4 shadow-glass-lg"><Network step={m.enabled ? step : 3} /></div></div>
        </div>
        <InView><p className="mt-16 text-center text-3xl font-bold text-[var(--heading)] sm:text-4xl">Connecting Potential. Creating Possibilities.</p></InView>
      </div>
    </section>
  );
}
