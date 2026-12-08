import { Reveal } from '@/ui/motion';

// The portrait is whatever file is saved as src/assets/vision/portrait.(jpg|jpeg|png|webp|avif). If there is none, a plain frame with initials is shown.
const found = import.meta.glob('/src/assets/vision/portrait.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const PORTRAIT = Object.values(found)[0] ?? null;

export default function Vision() {
  return (
    <section aria-labelledby="vision-h" className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-14">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">The idea behind DAIRA</p>
          <h2 id="vision-h" className="mt-3 max-w-xl text-3xl font-bold leading-tight tracking-tight text-[var(--heading)] sm:text-4xl">Every Potential Deserves an Opportunity.</h2>
          <div className="mt-5 grid max-w-xl gap-4 text-base text-[var(--fg)]">
            <p>DAIRA was born from a simple realization: potential exists everywhere, but access to opportunities, guidance, and the right information does not always follow.</p>
            <p>I believe students deserve the chance to discover possibilities beyond their circumstances. Through DAIRA, I aim to connect young people with educational opportunities, scholarships, mentors, and meaningful guidance.</p>
          </div>
          <p className="mt-6 inline-flex items-center gap-3 text-sm font-medium text-[var(--muted)]"><span aria-hidden className="h-px w-8 bg-forest/40" />Envisioned and developed by Zeeshan Haider</p>
        </Reveal>
        <Reveal delay={0.1} className="mx-auto w-full max-w-[15rem] lg:mx-0 lg:max-w-[17rem]">
          <figure className="rounded-2xl border border-[var(--glass-border)] bg-white p-1.5 shadow-[0_18px_40px_-24px_rgba(15,39,68,.5)]">
            {PORTRAIT
              ? <img src={PORTRAIT} alt="Portrait of Zeeshan Haider, who envisioned and developed DAIRA" loading="lazy" decoding="async" className="block h-auto w-full rounded-xl" />
              : <div aria-hidden className="grid aspect-[4/5] w-full place-items-center rounded-xl bg-gradient-to-br from-azure-wash to-[#E7E3FF] text-5xl font-semibold text-forest-800">ZH</div>}
          </figure>
        </Reveal>
      </div>
    </section>
  );
}
