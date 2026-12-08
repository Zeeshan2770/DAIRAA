import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { ROLE_CONFIG, LOGIN_ROLES, isLoginRole, type LoginRole } from '@/lib/roles';
import { supabase, isConfigured } from '@/lib/supabase';
import { setRememberSession } from '@/lib/auth';
import { logActivity } from '@/lib/hooks';
import { clearLock, readLock, recordFailure, secondsLeft, type Lock } from '@/lib/authSecurity';
import { Banner, Button, TextField } from '@/ui/primitives';
import AuthLayout from './AuthLayout';
import { Captcha, captchaOn, type CaptchaHandle } from '@/ui/Captcha';

const SOCIAL = (import.meta.env.VITE_SOCIAL_PROVIDERS as string | undefined)?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];

export function RoleChooser() {
  return (
    <AuthLayout title="Sign in to DAIRA" subtitle="Choose how you use DAIRA. All roles use the same secure account system.">
      <ul className="grid gap-2">
        {LOGIN_ROLES.map((r) => { const c = ROLE_CONFIG[r]; const Icon = c.icon; return (
          <li key={r}><Link to={`/login/${r}`} className="flex min-h-[56px] items-center gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--card)] px-4 py-3 transition hover:border-[#649BE8]">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#D8E8FF] text-[#2058A5]"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="flex-1"><span className="block font-semibold text-[var(--heading)]">{c.label}</span><span className="block text-sm text-[var(--muted)]">{c.tagline}</span></span>
            <ArrowRight className="h-4 w-4 text-[#2058A5]" aria-hidden />
          </Link></li>); })}
      </ul>
      <p className="mt-5 text-center text-sm text-[var(--muted)]">New to DAIRA? <Link to="/register" className="font-semibold text-forest hover:underline">Create an account</Link></p>
    </AuthLayout>
  );
}

export default function RoleLogin() {
  const { role } = useParams();
  if (!isLoginRole(role)) return <Navigate to="/login" replace />;
  return <Login role={role} key={role} />;
}

function Login({ role }: { role: LoginRole }) {
  const cfg = ROLE_CONFIG[role]; const RoleIcon = cfg.icon;
  const [show, setShow] = useState(false);
  const nav = useNavigate();
  const loc = useLocation() as { state?: { notice?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);
  const [wrongRole, setWrongRole] = useState<LoginRole | null | undefined>(undefined);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [lock, setLock] = useState<Lock>(() => readLock());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (secondsLeft(lock) <= 0) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [lock]);
  const waiting = secondsLeft(lock, now);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setUnverified(false); setWrongRole(undefined);
    if (waiting > 0) return setError(`Too many attempts. Please wait ${waiting} seconds before trying again.`);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    if (captchaOn && !captcha) return setError('Please complete the security check below.');
    setLoading(true);
    setRememberSession(remember);
    const { data: signed, error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password, options: captchaOn ? { captchaToken: captcha ?? undefined } : undefined });
    captchaRef.current?.reset();
    if (err) {
      setLoading(false);
      if (/confirm/i.test(err.message)) setUnverified(true);
      else if (/suspend/i.test(err.message)) setError('This account is suspended. Please contact DAIRA support.');
      else if (err.status === 429 || /rate|too many/i.test(err.message)) setError('Too many attempts. Please wait a few minutes and try again.');
      else { setLock(recordFailure()); setNow(Date.now()); setError(err.message === 'Invalid login credentials' ? 'That email and password do not match.' : 'We could not sign you in. Please try again.'); }
      return;
    }
    clearLock(); setLock({ fails: 0, until: 0 });
    // Belt and braces: the database hook already refuses unconfirmed addresses; if it is not switched on yet, stop here.
    if (!signed.user.email_confirmed_at) { await supabase.auth.signOut(); setLoading(false); setUnverified(true); return; }
    // The role is read from the trusted server-side profile, never from this page or the URL.
    const { data: prof } = await supabase.from('profiles').select('role,status').eq('id', signed.user.id).maybeSingle();
    setLoading(false);
    if (!prof) { await supabase.auth.signOut(); return setError('We could not load your account. Please try again.'); }
    if (prof.status === 'pending') { await supabase.auth.signOut(); return setError('Your account is waiting for approval. You will be able to sign in once the team has approved it.'); }
    if (prof.role !== role && prof.status !== 'suspended') {
      await supabase.auth.signOut();
      const right = isLoginRole(prof.role) ? prof.role : null;
      return setWrongRole(right);
    }
    void logActivity('signed_in');
    nav('/app', { replace: true }); // /app resolves the destination (and the suspended notice) from the profile
  }

  async function resend() {
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    if (err) setError('Could not resend the email right now. Please try again shortly.'); else setResent(true);
  }

  async function social(provider: string) {
    await supabase.auth.signInWithOAuth({ provider: provider as 'google', options: { redirectTo: `${window.location.origin}/app` } });
  }

  return (
    <AuthLayout title={cfg.title} subtitle={cfg.subtitle} message={{ h: cfg.headline, b: cfg.blurb }} badge={<span className="inline-flex items-center gap-1.5 rounded-full bg-[#D8E8FF] px-3 py-1 text-xs font-semibold text-[#183B63]"><RoleIcon className="h-3.5 w-3.5" aria-hidden /> {cfg.label}</span>}>
      <form onSubmit={submit} className="grid gap-4" noValidate>
        {!isConfigured && <Banner kind="info">Supabase is not configured yet. Copy <code>.env.example</code> to <code>.env</code> and add your project keys.</Banner>}
        {loc.state?.notice && <Banner kind="success">{loc.state.notice}</Banner>}
        {error && <Banner kind="error">{error}</Banner>}
        {wrongRole !== undefined && <Banner kind="info">{wrongRole ? <>That account is a {ROLE_CONFIG[wrongRole].label.toLowerCase()} account. <Link to={`/login/${wrongRole}`} className="font-semibold underline">Use the {ROLE_CONFIG[wrongRole].label} sign in</Link>.</> : <>That account cannot sign in here. <Link to="/login" className="font-semibold underline">Choose another sign in</Link>.</>}</Banner>}
        {cfg.note && <p className="text-sm text-[var(--muted)]">{cfg.note}</p>}
        {unverified && (
          <Banner kind="info">
            Please verify your email first.{' '}
            {resent ? 'A new link is on its way.' : <button type="button" onClick={resend} className="font-semibold underline">Resend verification email</button>}
          </Banner>
        )}
        <TextField label="Email address" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <div className="relative"><TextField label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute bottom-0 right-0 grid h-11 w-11 place-items-center text-[var(--muted)]">{show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}</button></div>
        <div className="flex items-center justify-between text-sm">
          <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[#2058A5]" /> Keep me signed in</label>
          <Link to="/forgot-password" className="font-medium text-forest underline-offset-2 hover:underline">Forgot password?</Link>
        </div>
        <Captcha ref={captchaRef} onToken={setCaptcha} />
        <Button type="submit" disabled={waiting > 0} loading={loading}>{loading ? 'Signing in…' : waiting > 0 ? `Try again in ${waiting}s` : 'Sign in'}</Button>
        {SOCIAL.length > 0 && (
          <div className="grid gap-2 border-t border-[var(--glass-border)] pt-4">
            {SOCIAL.map((p) => <Button key={p} type="button" variant="ghost" onClick={() => social(p)}>Continue with {p[0].toUpperCase() + p.slice(1)}</Button>)}
          </div>
        )}
        {cfg.signup === 'register' && <p className="text-center text-sm text-[var(--muted)]">New to DAIRA? <Link to="/register" className="font-semibold text-forest hover:underline">Create an account</Link></p>}
        {cfg.signup === 'mentor' && <p className="text-center text-sm text-[var(--muted)]">Want to mentor? <Link to="/for-mentors" className="font-semibold text-forest hover:underline">Learn how</Link></p>}
        <p className="text-center text-sm"><Link to="/login" className="text-[var(--muted)] underline-offset-2 hover:underline">Signing in as someone else? Choose another role</Link></p>
      </form>
    </AuthLayout>
  );
}
