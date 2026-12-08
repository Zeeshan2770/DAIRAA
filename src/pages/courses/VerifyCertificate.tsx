import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, ShieldCheck, ShieldX } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDate } from '@/lib/hooks';
import { Banner, Button, GlassCard, Logo } from '@/ui/primitives';

type Result = { valid: boolean; learner_name: string; course_title: string; issued_on: string; issuer: string };

/** Public page: confirms a certificate number is genuine. Reveals only name, course, date and issuer. */
export default function VerifyCertificate() {
  const { code: initial } = useParams();
  const [code, setCode] = useState(initial ?? '');
  const [res, setRes] = useState<Result | 'none' | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function check(e?: FormEvent) {
    e?.preventDefault();
    const c = code.trim();
    if (!c) return;
    setBusy(true); setErr(''); setRes(null);
    const { data, error } = await supabase.rpc('verify_certificate', { code: c });
    setBusy(false);
    if (error) { setErr('We could not check this certificate right now. Please try again.'); return; }
    const row = (data as Result[] | null)?.[0];
    setRes(row ?? 'none');
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-xl content-start gap-5 px-4 py-10">
      <Logo />
      <div><h1 className="text-3xl">Verify a certificate</h1><p className="text-sm text-[var(--muted)]">Enter the certificate number printed on a DAIRA certificate to confirm it is genuine.</p></div>
      <GlassCard strong className="p-5">
        <form onSubmit={check} className="grid gap-3">
          <label htmlFor="cert" className="text-sm font-medium">Certificate number</label>
          <input id="cert" className="field font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value)} maxLength={32} autoComplete="off" placeholder="e.g. 3F9A1C0B7D22" />
          <Button type="submit" loading={busy} disabled={!code.trim()}>Verify</Button>
        </form>
      </GlassCard>
      {err && <Banner kind="error">{err}</Banner>}
      {res === 'none' && <div role="status" className="flex items-start gap-3 rounded-xl border border-[#B3303A]/40 bg-[#B3303A]/10 p-4"><ShieldX className="mt-0.5 h-5 w-5 text-[#B3303A]" aria-hidden /><p className="text-sm"><strong>No certificate found</strong> with that number. Check it for typing mistakes.</p></div>}
      {res && res !== 'none' && (res.valid
        ? <div role="status" className="grid gap-1 rounded-xl border border-forest/40 bg-forest/10 p-4"><p className="flex items-center gap-2 font-semibold text-forest"><ShieldCheck className="h-5 w-5" aria-hidden />This certificate is genuine</p>
          <p className="flex items-center gap-2 text-lg"><Award className="h-5 w-5" aria-hidden />{res.learner_name}</p>
          <p className="text-sm">completed <strong>{res.course_title}</strong></p><p className="text-xs text-[var(--muted)]">Issued {fmtDate(res.issued_on)} by {res.issuer}</p></div>
        : <div role="status" className="flex items-start gap-3 rounded-xl border border-[#B3303A]/40 bg-[#B3303A]/10 p-4"><ShieldX className="mt-0.5 h-5 w-5 text-[#B3303A]" aria-hidden /><p className="text-sm"><strong>This certificate has been revoked</strong> and is no longer valid.</p></div>)}
      <p className="text-sm"><Link className="underline" to="/login">Sign in to DAIRA</Link></p>
    </main>
  );
}
