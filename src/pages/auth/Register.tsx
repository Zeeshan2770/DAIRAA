import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isDisposableEmail, suggestEmailFix, weakPasswordReason } from '@/lib/authSecurity';
import { Banner, Button, Chips, SelectField, TextField, useMotionSafe } from '@/ui/primitives';
import AuthLayout from './AuthLayout';
import { Captcha, captchaOn, type CaptchaHandle } from '@/ui/Captcha';
import { AREAS, COUNTRIES, INTERESTS, LANGS, LEVELS, OPPS } from '@/lib/options';

const STEPS = ['Account', 'Education', 'Preferences', 'Review'];
const DRAFT = 'daira.onboarding.v1';

type Form = {
  full_name: string; email: string; password: string; confirm: string;
  country: string; education_level: string; institution: string; academic_interests: string[];
  areas_of_interest: string[]; preferred_language: string; opportunity_preferences: string[]; agree: boolean;
};
const EMPTY: Form = { full_name: '', email: '', password: '', confirm: '', country: '', education_level: '', institution: '', academic_interests: [],
  areas_of_interest: [], preferred_language: 'en', opportunity_preferences: [], agree: false };

function pwStrength(p: string) {
  let s = 0;
  if (p.length >= 10) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++;
  return s;
}

export default function Register() {
  const nav = useNavigate();
  const { reduce } = useMotionSafe();
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [f, setF] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // Restore non-sensitive progress only. Email and passwords are never stored.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT);
      if (raw) { const d = JSON.parse(raw); setF((p) => ({ ...p, ...d })); if (typeof d.step === 'number') setStep(Math.min(d.step, 2)); }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try {
      const { password: _p, confirm: _c, email: _e, agree: _a, ...safe } = f;
      localStorage.setItem(DRAFT, JSON.stringify({ ...safe, step }));
    } catch { /* ignore */ }
  }, [f, step]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const errors = useMemo(() => {
    const e: Partial<Record<keyof Form, string>> = {};
    if (step === 0) {
      if (f.full_name.trim().length < 2) e.full_name = 'Enter your full name.';
      if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email address.';
      else if (isDisposableEmail(f.email)) e.email = 'Please use a personal or school email address that you can keep. Temporary inboxes are not accepted.';
      else if (suggestEmailFix(f.email)) e.email = `Did you mean ${suggestEmailFix(f.email)}? Please correct the address; we will send a confirmation link there.`;
      if (f.password.length < 10) e.password = 'Use at least 10 characters.';
      else if (pwStrength(f.password) < 3) e.password = 'Mix upper and lower case, numbers or symbols.';
      else if (weakPasswordReason(f.password, { email: f.email, name: f.full_name })) e.password = weakPasswordReason(f.password, { email: f.email, name: f.full_name })!;
      if (f.confirm !== f.password) e.confirm = 'Passwords do not match.';
    }
    if (step === 1) {
      if (!f.country) e.country = 'Select your country.';
      if (!f.education_level) e.education_level = 'Select your education level.';
    }
    if (step === 3 && !f.agree) e.agree = 'Please accept to continue.';
    return e;
  }, [f, step]);
  const hasErr = Object.keys(errors).length > 0;
  const show = (k: keyof Form) => (touched ? errors[k] : undefined);

  function next() {
    setTouched(true);
    if (hasErr) return;
    setTouched(false); setDir(1); setStep((s) => Math.min(s + 1, 3));
  }
  function back() { setTouched(false); setDir(-1); setStep((s) => Math.max(s - 1, 0)); }

  async function create() {
    setTouched(true);
    if (hasErr) return;
    if (captchaOn && !captcha) return setError('Please complete the security check before creating your account.');
    setLoading(true); setError('');
    const { data, error: err } = await supabase.auth.signUp({
      email: f.email.trim(), password: f.password,
      options: {
        emailRedirectTo: `${window.location.origin}/verify`,
        captchaToken: captchaOn ? captcha ?? undefined : undefined,
        // Only descriptive profile data. Role/status are set by the database, never by the client.
        data: { full_name: f.full_name.trim(), country: f.country, education_level: f.education_level, institution: f.institution.trim() || null,
          academic_interests: f.academic_interests, areas_of_interest: f.areas_of_interest, opportunity_preferences: f.opportunity_preferences, preferred_language: f.preferred_language },
      },
    });
    setLoading(false); captchaRef.current?.reset();
    if (err) return setError(/registered|exists/i.test(err.message) ? 'An account with this email already exists. Try signing in.' : 'We could not create your account. Please try again.');
    try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
    // A session at this point means the project is not requiring email confirmation. Never let an unconfirmed address in.
    if (data.session && !data.session.user.email_confirmed_at) await supabase.auth.signOut();
    if (data.session?.user.email_confirmed_at) nav('/app', { replace: true }); else setDone(true);
  }

  if (done) {
    return (
      <AuthLayout title="Check your inbox" subtitle={`We sent a verification link to ${f.email}.`}>
        <Banner kind="success">Open the link in that email to activate your account. It may take a minute to arrive; check spam if you do not see it.</Banner>
        <Link to="/login" className="btn-primary mt-5 w-full">Go to sign in</Link>
      </AuthLayout>
    );
  }

  const variants = { enter: (d: number) => ({ opacity: 0, x: reduce ? 0 : 24 * d }), center: { opacity: 1, x: 0 }, exit: (d: number) => ({ opacity: 0, x: reduce ? 0 : -24 * d }) };

  return (
    <AuthLayout title="Join the circle" subtitle={`Step ${step + 1} of 4 · ${STEPS[step]}`}>
      <ol className="mb-6 flex items-center gap-2" aria-label="Registration progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === step ? 'step' : undefined}>
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition ${i < step ? 'bg-forest text-ivory' : i === step ? 'bg-gold text-charcoal' : 'bg-sage/70 text-forest'}`}>
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            {i < 3 && <span className="relative h-0.5 flex-1 overflow-hidden rounded bg-sage"><motion.span className="absolute inset-y-0 left-0 bg-forest" initial={false} animate={{ width: i < step ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.35 }} /></span>}
          </li>
        ))}
      </ol>

      {error && <div className="mb-4"><Banner kind="error">{error}</Banner></div>}

      <AnimatePresence mode="wait" custom={dir} initial={false}>
        <motion.div key={step} custom={dir} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: reduce ? 0 : 0.22 }} className="grid gap-4">
          {step === 0 && (<>
            <TextField label="Full name" autoComplete="name" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} error={show('full_name')} />
            <TextField label="Email address" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} error={show('email')} />
            <div>
              <TextField label="Password" type="password" autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} error={show('password')} hint="At least 10 characters." />
              <div className="mt-2 flex gap-1" aria-hidden>{[0, 1, 2, 3].map((n) => <span key={n} className={`h-1 flex-1 rounded ${n < pwStrength(f.password) ? 'bg-forest' : 'bg-sage'}`} />)}</div>
            </div>
            <TextField label="Confirm password" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => set('confirm', e.target.value)} error={show('confirm')} />
          </>)}
          {step === 1 && (<>
            <SelectField label="Country" value={f.country} onChange={(e) => set('country', e.target.value)} options={COUNTRIES.map((c) => ({ value: c, label: c }))} placeholder="Select country" error={show('country')} />
            <SelectField label="Education level" value={f.education_level} onChange={(e) => set('education_level', e.target.value)} options={LEVELS.map((c) => ({ value: c, label: c }))} placeholder="Select level" error={show('education_level')} />
            <TextField label="Institution (optional)" value={f.institution} onChange={(e) => set('institution', e.target.value)} autoComplete="organization" />
            <Chips label="Academic interests" options={INTERESTS} value={f.academic_interests} onChange={(v) => set('academic_interests', v)} />
          </>)}
          {step === 2 && (<>
            <Chips label="What are you looking for?" options={AREAS} value={f.areas_of_interest} onChange={(v) => set('areas_of_interest', v)} />
            <SelectField label="Preferred language" value={f.preferred_language} onChange={(e) => set('preferred_language', e.target.value)} options={LANGS} />
            <Chips label="Opportunity preferences" options={OPPS} value={f.opportunity_preferences} onChange={(v) => set('opportunity_preferences', v)} />
          </>)}
          {step === 3 && (<>
            <dl className="grid gap-2 rounded-xl glass-solid p-4 text-sm">
              {[['Name', f.full_name], ['Email', f.email], ['Country', f.country], ['Education', f.education_level], ['Institution', f.institution || '—'],
                ['Interests', f.academic_interests.join(', ') || '—'], ['Looking for', f.areas_of_interest.join(', ') || '—'], ['Language', LANGS.find((l) => l.value === f.preferred_language)?.label ?? '']].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-[var(--muted)]">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
              ))}
            </dl>
            <p className="text-xs text-[var(--muted)]">We collect only what is needed to personalise opportunities. Your information is never sold, and you can edit it from your profile settings, and ask the team to delete it.</p>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#2058A5]" checked={f.agree} onChange={(e) => set('agree', e.target.checked)} />
              <span>I agree to the <a href="/terms" target="_blank" rel="noopener" className="underline">terms of use<span className="sr-only"> (opens in a new tab)</span></a> and <a href="/privacy" target="_blank" rel="noopener" className="underline">privacy notice<span className="sr-only"> (opens in a new tab)</span></a>.</span></label>
            {show('agree') && <p role="alert" className="text-xs text-[#B3303A]">{errors.agree}</p>}
            {step === 3 && <Captcha ref={captchaRef} onToken={setCaptcha} />}
          </>)}
        </motion.div>
      </AnimatePresence>

      <div className="mt-6 flex gap-3">
        {step > 0 && <Button variant="ghost" onClick={back} type="button">Back</Button>}
        {step < 3 ? <Button className="flex-1" onClick={next} type="button">Continue</Button>
          : <Button className="flex-1" onClick={create} loading={loading} type="button">{loading ? 'Creating account…' : 'Create account'}</Button>}
      </div>
      <p className="mt-5 text-center text-sm text-[var(--muted)]">Already a member? <Link to="/login" className="font-semibold text-forest hover:underline">Sign in</Link></p>
    </AuthLayout>
  );
}
