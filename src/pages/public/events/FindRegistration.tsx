import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findRegistration, isFailure, confirmationPath } from '@/lib/publicEvents';

/** "I lost my link": the reference plus the email used gives a fresh private link (older links stop working). */
export default function FindRegistration({ slug, initialReference = '' }: { slug: string; initialReference?: string }) {
  const nav = useNavigate();
  const [ref, setRef] = useState(initialReference); const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    if (!ref.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim())) { setErr('Enter your reference and the email address you registered with.'); return; }
    setBusy(true); setErr('');
    const r = await findRegistration(slug, ref.trim(), email.trim());
    setBusy(false);
    if (isFailure(r)) { setErr(r.message); return; }
    nav(`${confirmationPath(slug, r.reference)}#t=${r.access_token}`);
  }
  return (
    <form onSubmit={go} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
      <div><label htmlFor="fr-ref" className="evt-label">Registration reference</label><input id="fr-ref" className="evt-input" placeholder="DR-XXXXX-XXXXX" autoCapitalize="characters" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
      <div><label htmlFor="fr-email" className="evt-label">Email you registered with</label><input id="fr-email" type="email" className="evt-input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <button className="evt-btn evt-btn--line" disabled={busy}>{busy ? 'Looking…' : 'Find my registration'}</button>
      {err && <p role="alert" className="evt-error sm:col-span-3">{err}</p>}
    </form>
  );
}
