import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck, ShieldAlert, ShieldOff, TimerReset } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Captcha, captchaOn, type CaptchaHandle } from '@/ui/Captcha';
import { weakPasswordReason } from '@/lib/authSecurity';
import { useAuth } from '@/lib/auth';
import { Banner, Button, TextField } from '@/ui/primitives';
import AuthLayout from './AuthLayout';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address.');
    if (captchaOn && !captcha) return setError('Please complete the security check below.');
    setLoading(true); setError('');
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password`, captchaToken: captchaOn ? captcha ?? undefined : undefined });
    captchaRef.current?.reset();
    setLoading(false);
    setSent(true); // Same message whether or not the account exists, so emails cannot be enumerated.
  }
  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a secure link.">
      {sent ? <div className="grid gap-4"><Banner kind="success">If an account exists for {email}, a reset link is on its way.</Banner><Link to="/login" className="btn-ghost">Back to sign in</Link></div> : (
        <form onSubmit={submit} className="grid gap-4" noValidate>
          {error && <Banner kind="error">{error}</Banner>}
          <TextField label="Email address" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Captcha ref={captchaRef} onToken={setCaptcha} />
          <Button type="submit" loading={loading}>Send reset link</Button>
          <Link to="/login" className="text-center text-sm font-medium text-forest hover:underline">Back to sign in</Link>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState<'checking' | 'ok' | 'expired'>('checking');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') setReady('ok'); });
    const t = setTimeout(async () => { const { data } = await supabase.auth.getSession(); setReady((r) => (r === 'checking' ? (data.session ? 'ok' : 'expired') : r)); }, 1200);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return setErr('Use at least 10 characters.');
    if (pw !== pw2) return setErr('Passwords do not match.');
    const weak = weakPasswordReason(pw); if (weak) return setErr(weak);
    setLoading(true); setErr('');
    const { error } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (error) return setErr('Could not update your password. The link may have expired.');
    await supabase.auth.signOut();
    nav('/login', { replace: true, state: { notice: 'Password updated. Please sign in.' } });
  }
  if (ready === 'expired') return <StatusScreen icon={<TimerReset />} title="This link has expired" body="Reset links work once and expire quickly. Request a new one." action={<Link to="/forgot-password" className="btn-primary">Request a new link</Link>} />;
  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        {err && <Banner kind="error">{err}</Banner>}
        <TextField label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 10 characters." />
        <TextField label="Confirm new password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <Button type="submit" loading={loading || ready === 'checking'}>Update password</Button>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmail() {
  const { session, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const expired = /error_code=otp_expired|error=access_denied/.test(hash);
  async function resend(e: FormEvent) {
    e.preventDefault();
    await supabase.auth.resend({ type: 'signup', email: email.trim() });
    setSent(true);
  }
  if (!loading && session && !expired) return <StatusScreen icon={<MailCheck />} title="Email verified" body="Your account is active." action={<Link to="/app" className="btn-primary">Continue to DAIRA</Link>} />;
  return (
    <AuthLayout title={expired ? 'Verification link expired' : 'Verify your email'} subtitle={expired ? 'Enter your email and we will send a fresh link.' : 'Open the link we emailed you to activate your account.'}>
      {sent ? <Banner kind="success">If that address has a pending account, a new link has been sent.</Banner> : (
        <form onSubmit={resend} className="grid gap-4"><TextField label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit">Resend verification</Button></form>
      )}
    </AuthLayout>
  );
}

function StatusScreen({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <AuthLayout title={title}>
      <div className="grid gap-5">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-sage text-forest [&>svg]:h-7 [&>svg]:w-7">{icon}</div>
        <p className="text-sm text-[var(--muted)]">{body}</p>
        {action}
      </div>
    </AuthLayout>
  );
}

export function Suspended() {
  const { signOut } = useAuth();
  return <StatusScreen icon={<ShieldOff />} title="Account suspended" body="Your account has been suspended. If you believe this is a mistake, contact the DAIRA support team." action={<Button variant="ghost" onClick={signOut}>Sign out</Button>} />;
}
export function Unauthorized() {
  return <StatusScreen icon={<ShieldAlert />} title="You do not have access" body="This area is limited to other roles. If you need access, ask a DAIRA coordinator." action={<Link to="/app" className="btn-primary">Back to my dashboard</Link>} />;
}
export function SessionExpired() {
  return <StatusScreen icon={<TimerReset />} title="Your session has ended" body="For your security you were signed out. Sign in again to pick up where you left off." action={<Link to="/login" className="btn-primary">Sign in</Link>} />;
}
export function SignOutConfirm() {
  const { signOut } = useAuth();
  const nav = useNavigate();
  return <StatusScreen icon={<ShieldOff />} title="Sign out of DAIRA?" body="You will need to sign in again to access your workspace."
    action={<div className="flex gap-3"><Button variant="ghost" onClick={() => nav(-1)}>Stay signed in</Button><Button onClick={async () => { await signOut(); nav('/login', { replace: true }); }}>Sign out</Button></div>} />;
}
