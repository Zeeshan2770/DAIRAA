import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { SiteHeader, SiteFooter } from './SiteChrome';
import { BadgeDollarSign, BookOpen, ChevronDown, GraduationCap, HeartHandshake, Menu, ShieldCheck, Users, Video, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import pages from '@/content/publicPages.json';
import HomePage from './home/Home';
const ReceiptUpload = lazy(() => import('@/ui/ReceiptUpload'));

type Section = { h2: string; body?: string[]; bullets?: string[] };
type Page = { title: string; description: string; h1: string; lead: string; sections: Section[] };
export const PUBLIC_PATHS = Object.keys(pages);

export function PublicShell({ path, children, wide, xl }: { path: string; children: React.ReactNode; wide?: boolean; xl?: boolean }) {
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  return (
    <div className="ambient min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">Skip to content</a>
      <SiteHeader path={path} overHero={path === '/'} />
      <main id="main" className={path === '/' ? '' : (xl ? 'mx-auto max-w-7xl' : wide ? 'mx-auto max-w-5xl' : 'mx-auto max-w-3xl') + ' px-4 pb-16 pt-6 sm:pt-12'}>{children}</main>
      <SiteFooter />
    </div>
  );
}

export default function PublicPage({ path }: { path?: string }) {
  const loc = useLocation(); const p = path ?? loc.pathname;
  if (p === '/') return <PublicShell path={p}><HomePage /></PublicShell>; // the homepage sets its own SEO and structured data
  return <StaticPage p={p} />;
}

function StaticPage({ p }: { p: string }) {
  const page = (pages as Record<string, Page>)[p] ?? (pages as Record<string, Page>)['/'];
  const { session } = useAuth();
  useSeo({ path: p, title: page.title, description: page.description });
  return (
    <PublicShell path={p}>
      <h1 className="t-page">{page.h1}</h1>
      <p className="mt-4 text-lg text-[var(--muted)]">{page.lead}</p>
      {page.sections.map((s) => (
        <section key={s.h2} className="mt-10"><h2 className="text-2xl">{s.h2}</h2>
          {s.body?.map((t) => <p key={t} className="mt-2">{t}</p>)}
          {s.bullets && <ul className="mt-2 grid list-disc gap-1.5 pl-5">{s.bullets.map((t) => <li key={t}>{t}</li>)}</ul>}
        </section>))}
      {p === '/contact' && <ContactForm />}
      {p === '/support' && <DonateForm />}
      {(p === '/for-students' || p === '/for-mentors') && !session && <p className="mt-10"><Link to="/register" className="btn-primary">Get started</Link></p>}
    </PublicShell>
  );
}

function DonateForm() {
  const { profile } = useAuth();
  const [info, setInfo] = useState<{ is_open: boolean; instructions: string; currency: string; min_amount: number; thank_you: string } | null | undefined>(undefined);
  const [f, setF] = useState({ name: profile?.full_name ?? '', email: '', amount: '', anonymous: false, ref: '', message: '', website: '' }); const [proof, setProof] = useState<string | null>(null);
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' | 'error'; text?: string }>({ kind: 'idle' });
  useEffect(() => { import('@/lib/supabase').then(async ({ supabase }) => { const { data } = await supabase.from('donation_settings').select('is_open,instructions,currency,min_amount,thank_you').maybeSingle(); setInfo((data as typeof info) ?? null); }).catch(() => setInfo(null)); }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setState({ kind: 'sending' });
    const { supabase } = await import('@/lib/supabase');
    const { data, error } = await supabase.rpc('submit_donation', { p_name: f.name, p_email: f.email, p_amount: Number(f.amount), p_anonymous: f.anonymous, p_ref: f.ref, p_message: f.message, p_website: f.website, p_receipt: proof });
    setState(error ? { kind: 'error', text: error.message } : { kind: 'done', text: String(data) });
  }
  if (info === undefined) return null;
  if (!info || !info.is_open) return <div className="glass mt-8 rounded-glass p-5"><p className="font-medium">Donations are not open yet.</p><p className="mt-1 text-sm text-[var(--muted)]">Please check back soon, or <Link to="/contact" className="underline">contact us</Link> to talk about supporting DAIRA.</p></div>;
  if (state.kind === 'done') return <div role="status" className="glass mt-8 rounded-glass p-5"><p className="font-medium">{info.thank_you}</p><p className="mt-1 text-sm text-[var(--muted)]">Your reference is {state.text}. We will confirm once the transfer has arrived, and email you a receipt number.</p></div>;
  return (
    <div className="mt-8 grid gap-4">
      <section className="glass rounded-glass p-5"><h2 className="text-2xl">How to pay</h2><div className="mt-2 whitespace-pre-wrap rounded-lg bg-black/5 p-3 text-sm">{info.instructions}</div><p className="mt-2 text-sm text-[var(--muted)]">After you pay, fill in the form below with the transaction number from your bank or wallet.</p></section>
      <form onSubmit={send} className="glass grid gap-3 rounded-glass p-5">
        <h2 className="text-2xl">I have made a transfer</h2>
        {state.kind === 'error' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state.text}</p>}
        <div><label htmlFor="d-name" className="mb-1.5 block text-sm font-medium">Your name</label><input id="d-name" className="field" required minLength={2} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>
        <div><label htmlFor="d-email" className="mb-1.5 block text-sm font-medium">Email (for your receipt)</label><input id="d-email" type="email" className="field" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="d-amt" className="mb-1.5 block text-sm font-medium">Amount sent ({info.currency})</label><input id="d-amt" type="number" inputMode="decimal" min={info.min_amount} step="any" className="field" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
          <div><label htmlFor="d-ref" className="mb-1.5 block text-sm font-medium">Transaction number</label><input id="d-ref" className="field" required minLength={3} maxLength={100} value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></div>
        </div>
        <Suspense fallback={null}><ReceiptUpload folder={profile?.id ?? 'donations'} value={proof} onChange={setProof} /></Suspense>
        <div><label htmlFor="d-msg" className="mb-1.5 block text-sm font-medium">Message (optional)</label><textarea id="d-msg" className="field min-h-20" maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} />Keep my name out of any public thank-you</label>
        <div className="absolute -left-[9999px]" aria-hidden><label htmlFor="d-web">Leave this empty</label><input id="d-web" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></div>
        <div><button type="submit" className="btn-primary" disabled={state.kind === 'sending'}>{state.kind === 'sending' ? 'Sending…' : 'Submit'}</button></div>
      </form>
    </div>
  );
}

const TOPICS: [string, string][] = [['general', 'General question'], ['students', 'I am a student'], ['mentors', 'Mentoring'], ['assistance', 'Financial assistance'], ['partnership', 'Partnership or sponsorship'], ['press', 'Press'], ['technical', 'Technical problem'], ['safeguarding', 'A safeguarding concern']];
function ContactForm() {
  const { profile } = useAuth();
  const [f, setF] = useState({ name: profile?.full_name ?? '', email: '', topic: 'general', message: '', website: '' });
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' | 'error'; text?: string }>({ kind: 'idle' });
  async function send(e: React.FormEvent) {
    e.preventDefault(); setState({ kind: 'sending' });
    const { supabase } = await import('@/lib/supabase');
    const { data, error } = await supabase.rpc('submit_contact', { p_name: f.name, p_email: f.email, p_topic: f.topic, p_message: f.message, p_website: f.website });
    setState(error ? { kind: 'error', text: error.message } : { kind: 'done', text: String(data) });
  }
  if (state.kind === 'done') return <div role="status" className="glass mt-8 rounded-glass p-5"><p className="font-medium">Thank you. We have your message.</p><p className="mt-1 text-sm text-[var(--muted)]">Your reference is {state.text}. A person on the DAIRA team will reply by email.</p></div>;
  return (
    <form onSubmit={send} className="glass mt-8 grid gap-3 rounded-glass p-5">
      <h2 className="text-2xl">Send us a message</h2>
      {state.kind === 'error' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state.text}</p>}
      <div><label htmlFor="c-name" className="mb-1.5 block text-sm font-medium">Your name</label><input id="c-name" className="field" required minLength={2} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>
      <div><label htmlFor="c-email" className="mb-1.5 block text-sm font-medium">Email address</label><input id="c-email" type="email" className="field" required maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
      <div><label htmlFor="c-topic" className="mb-1.5 block text-sm font-medium">What is it about?</label><select id="c-topic" className="field" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{TOPICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <div><label htmlFor="c-msg" className="mb-1.5 block text-sm font-medium">Message</label><textarea id="c-msg" className="field min-h-32" required minLength={10} maxLength={4000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></div>
      <div className="absolute -left-[9999px]" aria-hidden><label htmlFor="c-web">Leave this empty</label><input id="c-web" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></div>
      <p className="text-xs text-[var(--muted)]">If someone is in danger, contact your local emergency services first. We cannot respond instantly.</p>
      <div><button type="submit" className="btn-primary" disabled={state.kind === 'sending'}>{state.kind === 'sending' ? 'Sending…' : 'Send message'}</button></div>
    </form>
  );
}

export function NotFound() {
  const loc = useLocation();
  const [to, setTo] = useState<{ to: string } | null | undefined>(undefined);
  useSeo({ path: '/404', title: 'Page not found — DAIRA', description: 'This page could not be found. Use the links to get back to universities, scholarships, mentors or the home page.', noindex: true });
  useEffect(() => {
    import('@/lib/supabase').then(async ({ supabase }) => {
      const { data } = await supabase.from('seo_redirects').select('to_path').eq('from_path', loc.pathname.toLowerCase()).eq('is_enabled', true).maybeSingle();
      setTo(data ? { to: (data as { to_path: string }).to_path } : null);
    }).catch(() => setTo(null));
  }, [loc.pathname]);
  if (to) window.location.replace(to.to);
  return (
    <main id="main" className="grid min-h-screen place-items-center px-4 text-center"><div>
      <h1 className="text-4xl">{to === undefined ? 'One moment…' : 'We could not find that page'}</h1>
      {to === null && (<>
        <p className="mt-3 text-[var(--muted)]">The address may have changed, or the page may no longer exist.</p>
        <ul className="mt-5 flex flex-wrap justify-center gap-2">{([['/', 'Home'], ['/universities', 'Universities'], ['/scholarships', 'Scholarships'], ['/mentors', 'Mentors'], ['/contact', 'Contact us']] as const).map(([h, l]) => <li key={h}><Link to={h} className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--line)] px-4 text-sm font-medium hover:bg-black/5">{l}</Link></li>)}</ul>
      </>)}
    </div></main>
  );
}
