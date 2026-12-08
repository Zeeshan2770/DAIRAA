import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Banner, Button, TextField } from '@/ui/primitives';
import AuthLayout from './AuthLayout';

/** Shown instead of the app when a session exists for an address that has not been confirmed. The database hook refuses these
 *  sessions too; this screen is what a person sees if the hook is not switched on yet. */
export function VerifyEmailGate() {
  const { session, signOut } = useAuth();
  const email = session?.user.email ?? '';
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function resend() {
    setState('sending');
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/verify` } });
    setState(error ? 'error' : 'sent');
  }
  return (
    <AuthLayout title="Confirm your email address" subtitle="We need to know this address is really yours before we open your account.">
      <div className="grid gap-4">
        <p className="text-[var(--fg)]">We sent a link to <strong>{email}</strong>. Open it to finish. If the address is wrong, sign out and register again with the correct one.</p>
        {state === 'sent' && <Banner kind="success">A new link is on its way. It can take a minute.</Banner>}
        {state === 'error' && <Banner kind="error">We could not send it just now. Please wait a minute and try again.</Banner>}
        <Button onClick={resend} loading={state === 'sending'}>Send the link again</Button>
        <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
        <p className="text-sm text-[var(--muted)]">Need help? <Link to="/support" className="font-semibold text-accent underline">Contact support</Link>.</p>
      </div>
    </AuthLayout>
  );
}

type Factor = { id: string; status: string };

/** Second step for staff: either enter the 6-digit code (already enrolled) or set up an authenticator app (first time). */
export function MfaGate({ mode, onDone, canSkip }: { mode: 'challenge' | 'enrol'; onDone: () => void; canSkip?: boolean }) {
  const { signOut } = useAuth();
  return (
    <AuthLayout title={mode === 'challenge' ? 'Enter your sign-in code' : 'Protect your staff account'} subtitle={mode === 'challenge' ? 'Open your authenticator app and type the 6-digit code.' : 'Staff accounts need an authenticator app as a second step.'}
      badge={<span className="inline-flex items-center gap-1.5 rounded-full bg-[#D8E8FF] px-3 py-1 text-xs font-semibold text-[#183B63]"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Two-step sign-in</span>}>
      {mode === 'challenge' ? <Challenge onDone={onDone} /> : <Enrol onDone={onDone} canSkip={canSkip} />}
      <p className="mt-4 text-sm"><button type="button" className="font-semibold text-accent underline" onClick={() => void signOut()}>Sign out</button></p>
    </AuthLayout>
  );
}

function Code({ onSubmit, busy, label }: { onSubmit: (code: string) => void; busy: boolean; label: string }) {
  const [code, setCode] = useState('');
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(code.replace(/\s/g, '')); }} className="grid gap-3" noValidate>
      <TextField label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} required />
      <Button type="submit" loading={busy} disabled={code.replace(/\s/g, '').length !== 6}>{label}</Button>
    </form>
  );
}

function Challenge({ onDone }: { onDone: () => void }) {
  const [factor, setFactor] = useState<Factor | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { void supabase.auth.mfa.listFactors().then(({ data }) => setFactor((data?.totp ?? [])[0] ?? null)); }, []);
  async function verify(code: string) {
    if (!factor) return; setBusy(true); setErr('');
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setBusy(false);
    if (error) return setErr('That code did not work. Codes change every 30 seconds; try the current one.');
    onDone();
  }
  const [useRecovery, setUseRecovery] = useState(false);
  if (useRecovery) return <RecoveryForm onDone={onDone} onBack={() => setUseRecovery(false)} />;
  return (
    <div className="grid gap-3">
      {err && <Banner kind="error">{err}</Banner>}
      {!factor ? <p className="text-[var(--muted)]">Loading…</p> : <Code onSubmit={verify} busy={busy} label="Continue" />}
      <button type="button" className="min-h-[44px] text-left text-sm font-semibold text-accent underline" onClick={() => setUseRecovery(true)}>I lost my authenticator. Use a recovery code</button>
    </div>
  );
}

/** A recovery code removes the old authenticator (server side), after which the person sets up a new one. It does not sign anyone in. */
function RecoveryForm({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await supabase.functions.invoke('mfa-recovery', { body: { code } });
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      let msg = 'That recovery code did not work.';
      try { const body = await (error as { context?: Response } | null)?.context?.json(); if (body?.error) msg = body.error; } catch { /* keep default */ }
      setBusy(false); return setErr(msg);
    }
    await supabase.auth.refreshSession(); setBusy(false); onDone();
  }
  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      {err && <Banner kind="error">{err}</Banner>}
      <p className="text-sm text-[var(--fg)]">Enter one of the 10 recovery codes you saved. Each works once. Afterwards you will set up a new authenticator.</p>
      <TextField label="Recovery code" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="xxxx-xxxx-xxxx-xxxx" value={code} onChange={(e) => setCode(e.target.value)} required />
      <Button type="submit" loading={busy} disabled={code.trim().length < 16}>Use this code</Button>
      <button type="button" className="min-h-[44px] text-left text-sm font-semibold text-accent underline" onClick={onBack}>Back to the code from my app</button>
      <p className="text-xs text-[var(--muted)]">No codes? Another administrator can remove your authenticator in Supabase (Authentication, Users).</p>
    </form>
  );
}

export function Enrol({ onDone, canSkip }: { onDone: () => void; canSkip?: boolean }) {
  const [data, setData] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [err, setErr] = useState(''); const [unavailable, setUnavailable] = useState(false); const [busy, setBusy] = useState(false);
  const start = useCallback(async () => {
    setErr('');
    // Clear any half-finished set-up first so enrolment never fails on a leftover factor.
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const f of (all?.all ?? []) as Factor[]) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data: d, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `DAIRA ${new Date().toISOString().slice(0, 10)}` });
    if (error || !d) { if (/disabled|not enabled|not allowed/i.test(error?.message ?? '')) setUnavailable(true); else setErr('We could not start set-up. Please try again.'); return; }
    setData({ id: d.id, qr: d.totp.qr_code, secret: d.totp.secret });
  }, []);
  useEffect(() => { void start(); }, [start]);
  async function confirm(code: string) {
    if (!data) return; setBusy(true); setErr('');
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: data.id, code });
    setBusy(false);
    if (error) return setErr('That code did not match. Check the app shows the DAIRA entry and try the current code.');
    onDone();
  }
  if (unavailable) return (
    <div className="grid gap-3">
      <Banner kind="info">Two-step sign-in is switched off in your Supabase project, so it cannot be set up yet. An administrator can turn it on under Authentication, Multi-factor (TOTP).</Banner>
      {canSkip && <Button onClick={onDone}>Continue for now</Button>}
    </div>);
  return (
    <div className="grid gap-4">
      {err && <Banner kind="error">{err}</Banner>}
      {!data ? <p className="text-[var(--muted)]">Preparing…</p> : (
        <>
          <ol className="grid list-decimal gap-2 pl-5 text-[var(--fg)]">
            <li>Install an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</li>
            <li>Scan this code, or type the key by hand.</li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          <img src={data.qr} alt="QR code to add DAIRA to your authenticator app" className="mx-auto h-44 w-44 rounded-xl bg-white p-2" />
          <p className="break-all text-center text-sm text-[var(--muted)]">Key: <code className="font-mono text-[var(--heading)]">{data.secret}</code></p>
          <Code onSubmit={confirm} busy={busy} label="Turn on two-step sign-in" />
        </>)}
    </div>
  );
}
