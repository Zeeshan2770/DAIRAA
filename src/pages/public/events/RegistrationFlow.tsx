import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, Pencil, ShieldCheck } from 'lucide-react';
import { useMotion } from '@/ui/motion';
import { EDUCATION_LEVELS, EMPTY, FORMS, INTERESTS, NOP_OPTIONS, STUDY_GROUPS, firstInvalid, formKeyOf, reviewRows, toPayload, validateStep, type Errors, type StepId, type Values } from '@/lib/eventForms';
import { isFailure, registerGuest, registerMember, type Failure, type PublicEvent, type Registered } from '@/lib/publicEvents';

type Props = { event: PublicEvent; mode: 'guest' | 'member'; defaults?: { full_name?: string; email?: string }; onCancel: () => void; onDone: (r: Registered) => void };
const draftKey = (slug: string) => `daira.event.draft.${slug}`;

/** The multi-step registration form. One component serves every public event: the steps come from the event's form_key. */
export default function RegistrationFlow({ event, mode, defaults, onCancel, onDone }: Props) {
  const form = formKeyOf(event.form_key); const steps = FORMS[form];
  const { m } = useMotion();
  const [idx, setIdx] = useState(0); const [dir, setDir] = useState(1);
  const [v, setV] = useState<Values>(() => loadDraft(event.slug, { ...EMPTY, full_name: defaults?.full_name ?? '', email: defaults?.email ?? '' }));
  const [errors, setErrors] = useState<Errors>({}); const [banner, setBanner] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false); const lock = useRef(false); const topRef = useRef<HTMLDivElement>(null);
  const step = steps[idx]; const last = idx === steps.length - 1;
  const set = <K extends keyof Values>(k: K, val: Values[K]) => { setV((p) => ({ ...p, [k]: val })); if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined })); };

  useEffect(() => { saveDraft(event.slug, v); }, [event.slug, v]);
  useEffect(() => { topRef.current?.scrollIntoView({ behavior: m.enabled ? 'smooth' : 'auto', block: 'start' }); }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  function focusFirst(e: Errors) {
    const k = Object.keys(e)[0]; if (!k) return;
    requestAnimationFrame(() => { (document.getElementById(`evt-f-${k}`) ?? document.getElementById(`evt-g-${k}`))?.focus(); });
  }
  function go(to: number) { setDir(to > idx ? 1 : -1); setIdx(to); setBanner(null); }
  function next() {
    const e = validateStep(form, step.id, v); setErrors(e);
    if (Object.keys(e).length) { focusFirst(e); return; }
    go(idx + 1);
  }
  async function submit() {
    if (lock.current) return;
    const bad = firstInvalid(form, v);
    if (bad) { setErrors(bad.errors); go(bad.index); focusFirst(bad.errors); return; }
    lock.current = true; setBusy(true); setBanner(null);
    const payload = toPayload(form, v, event.slug);
    const res = mode === 'member' ? await registerMember(event.id, payload) : await registerGuest(payload);
    lock.current = false; setBusy(false);
    if (!isFailure(res) && res.ok) { clearDraft(event.slug); onDone(res); return; }
    const f = res as Failure; setBanner(f);
    if (f.code === 'validation' && f.field) {
      const at = steps.findIndex((s) => (s.fields as string[]).includes(f.field!));
      if (at >= 0) { setErrors({ [f.field]: f.message } as Errors); go(at); focusFirst({ [f.field]: f.message } as Errors); }
    }
  }
  const rows = useMemo(() => (last ? reviewRows(form, v) : []), [last, form, v]);
  const Body = m.enabled ? motion.div : 'div';
  const bodyProps = m.enabled ? { key: step.id, initial: { opacity: 0, x: dir * 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: dir * -28 }, transition: { duration: 0.26 * (m.scale || 1), ease: 'easeOut' } } : { key: step.id };

  return (
    <div ref={topRef} className="evt-panel scroll-mt-24 p-5 sm:p-8" role="group" aria-labelledby="evt-step-title">
      <ol className="mb-5 flex items-center gap-2" aria-label="Registration progress">
        {steps.map((s, i) => (
          <li key={s.id} className="flex flex-1 items-center gap-2" aria-current={i === idx ? 'step' : undefined}>
            <span className="evt-dot" data-state={i < idx ? 'done' : i === idx ? 'active' : 'todo'}>{i < idx ? <Check className="h-4 w-4" aria-hidden /> : i + 1}</span>
            <span className={`hidden text-xs sm:block ${i === idx ? 'font-semibold text-white' : 'evt-muted'}`}>{s.title}</span>
            {i < steps.length - 1 && <span className="evt-progress mx-1 hidden flex-1 sm:block"><span style={{ transform: `scaleX(${i < idx ? 1 : 0})` }} /></span>}
          </li>))}
      </ol>
      <div className="evt-progress sm:hidden" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={idx + 1} aria-label={`Step ${idx + 1} of ${steps.length}`}><span style={{ transform: `scaleX(${(idx + 1) / steps.length})` }} /></div>
      <p className="sr-only" role="status" aria-live="polite">{`Step ${idx + 1} of ${steps.length}: ${step.title}`}</p>

      <p className="evt-kicker mt-5">{step.kicker} of {steps.length}</p>
      <h3 id="evt-step-title" className="evt-display mt-1 text-2xl sm:text-3xl">{step.title}</h3>
      {mode === 'member' && <p className="evt-muted mt-2 flex items-center gap-1.5 text-sm"><ShieldCheck className="h-4 w-4" aria-hidden /> Registering with your DAIRA account.</p>}

      {banner && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-300/40 bg-red-400/10 px-3.5 py-3 text-sm text-red-100"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>{banner.message}{banner.code === 'duplicate' && <> <a href="#find-registration" className="evt-link" onClick={onCancel}>Find my registration</a>.</>}</div></div>}

      <form noValidate onSubmit={(e) => { e.preventDefault(); if (last) void submit(); else next(); }}>
        <div className="mt-5 overflow-hidden"><AnimatePresence mode="wait" initial={false}>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <Body {...(bodyProps as any)} className="grid gap-5">
            {step.id === 'about' && <AboutStep v={v} set={set} errors={errors} lockEmail={mode === 'member'} />}
            {step.id === 'academic' && <AcademicStep v={v} set={set} errors={errors} />}
            {step.id === 'interests' && <InterestsStep v={v} set={set} errors={errors} />}
            {step.id === 'review' && <ReviewStep rows={rows} v={v} set={set} errors={errors} onEdit={(id) => go(steps.findIndex((s) => s.id === id))} />}
          </Body>
        </AnimatePresence></div>
        {/* honeypot: hidden from people and from assistive technology; bots that fill every field are refused by the server */}
        <div aria-hidden style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}><label>Website<input tabIndex={-1} autoComplete="off" value={v.website} onChange={(e) => set('website', e.target.value)} /></label></div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="evt-btn evt-btn--line" onClick={idx === 0 ? onCancel : () => go(idx - 1)} disabled={busy}><ArrowLeft className="h-4 w-4" aria-hidden /> {idx === 0 ? 'Cancel' : 'Back'}</button>
          <button type="submit" className="evt-btn" disabled={busy} aria-busy={busy || undefined}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Registering…</> : last ? <>Complete registration <Check className="h-4 w-4" aria-hidden /></> : <>Continue <ArrowRight className="h-4 w-4" aria-hidden /></>}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------- steps ---------- */
type StepProps = { v: Values; set: <K extends keyof Values>(k: K, val: Values[K]) => void; errors: Errors };

function Stagger({ children }: { children: ReactNode[] }) {
  const { m } = useMotion();
  return <>{children.map((c, i) => m.enabled ? <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 * (m.scale || 1), delay: Math.min(i, 8) * 0.045 }}>{c}</motion.div> : <div key={i}>{c}</div>)}</>;
}

function AboutStep({ v, set, errors, lockEmail }: StepProps & { lockEmail: boolean }) {
  return <Stagger>{[
    <Field key="n" id="full_name" label="Full name" required error={errors.full_name}><input id="evt-f-full_name" className="evt-input" autoComplete="name" value={v.full_name} maxLength={120} onChange={(e) => set('full_name', e.target.value)} aria-invalid={!!errors.full_name} aria-describedby={errors.full_name ? 'evt-e-full_name' : undefined} /></Field>,
    <Field key="e" id="email" label="Email address" required error={errors.email} hint={lockEmail ? 'This is the email of your DAIRA account.' : 'We use it for your registration only.'}><input id="evt-f-email" className="evt-input" type="email" inputMode="email" autoComplete="email" value={v.email} readOnly={lockEmail} maxLength={254} onChange={(e) => set('email', e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'evt-e-email' : 'evt-h-email'} /></Field>,
    <Field key="p" id="phone" label="WhatsApp / contact number" error={errors.phone} hint="Optional."><input id="evt-f-phone" className="evt-input" type="tel" inputMode="tel" autoComplete="tel" value={v.phone} maxLength={20} onChange={(e) => set('phone', e.target.value)} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'evt-e-phone' : 'evt-h-phone'} /></Field>,
    <Field key="c" id="city" label="City" required={false} error={errors.city}><input id="evt-f-city" className="evt-input" autoComplete="address-level2" value={v.city} maxLength={80} onChange={(e) => set('city', e.target.value)} aria-invalid={!!errors.city} aria-describedby={errors.city ? 'evt-e-city' : undefined} /></Field>,
  ]}</Stagger>;
}

function AcademicStep({ v, set, errors }: StepProps) {
  return <Stagger>{[
    <Field key="i" id="institution" label="Current school, college or institution" required error={errors.institution}><input id="evt-f-institution" className="evt-input" autoComplete="organization" value={v.institution} maxLength={160} onChange={(e) => set('institution', e.target.value)} aria-invalid={!!errors.institution} aria-describedby={errors.institution ? 'evt-e-institution' : undefined} /></Field>,
    <Field key="l" id="education_level" label="Current education level" required error={errors.education_level}><select id="evt-f-education_level" className="evt-input" value={v.education_level} onChange={(e) => set('education_level', e.target.value)} aria-invalid={!!errors.education_level} aria-describedby={errors.education_level ? 'evt-e-education_level' : undefined}><option value="">Choose one</option>{EDUCATION_LEVELS.map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>,
    <Field key="y" id="academic_year" label="Current academic year" error={errors.academic_year} hint="For example: 1st year, 2nd year, or the year you started."><input id="evt-f-academic_year" className="evt-input" value={v.academic_year} maxLength={40} onChange={(e) => set('academic_year', e.target.value)} aria-invalid={!!errors.academic_year} aria-describedby={errors.academic_year ? 'evt-e-academic_year' : 'evt-h-academic_year'} /></Field>,
    <Field key="g" id="study_group" label="Study group" error={errors.study_group}><select id="evt-f-study_group" className="evt-input" value={v.study_group} onChange={(e) => set('study_group', e.target.value)}><option value="">Choose one (optional)</option>{STUDY_GROUPS.map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>,
  ]}</Stagger>;
}

function InterestsStep({ v, set, errors }: StepProps) {
  const toggle = (o: string) => set('interests', v.interests.includes(o) ? v.interests.filter((x) => x !== o) : [...v.interests, o]);
  return <Stagger>{[
    <fieldset key="int" aria-describedby={errors.interests ? 'evt-e-interests' : undefined}>
      <legend className="evt-label">What interests you most about this session? <span className="evt-muted font-normal">(choose any)</span></legend>
      <div className="flex flex-wrap gap-2" id="evt-g-interests" tabIndex={-1}>{INTERESTS.map((o) => <button key={o} type="button" className="evt-chipbtn" aria-pressed={v.interests.includes(o)} onClick={() => toggle(o)}>{o}</button>)}</div>
      {errors.interests && <p id="evt-e-interests" role="alert" className="evt-error">{errors.interests}</p>}
    </fieldset>,
    <fieldset key="nop" aria-describedby={errors.considering_nop ? 'evt-e-considering_nop' : undefined}>
      <legend className="evt-label">Are you considering applying for LUMS NOP SCS?</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" id="evt-g-considering_nop" tabIndex={-1}>{NOP_OPTIONS.map((o) => <button key={o} type="button" role="radio" aria-checked={v.considering_nop === o} className="evt-chipbtn" onClick={() => set('considering_nop', o)}>{o}</button>)}</div>
      {errors.considering_nop && <p id="evt-e-considering_nop" role="alert" className="evt-error">{errors.considering_nop}</p>}
    </fieldset>,
    <Field key="uni" id="university_interests" label="Which universities or academic programmes interest you?" error={errors.university_interests} hint="Optional."><input id="evt-f-university_interests" className="evt-input" value={v.university_interests} maxLength={300} onChange={(e) => set('university_interests', e.target.value)} /></Field>,
    <Field key="q" id="questions_for_speakers" label="What questions would you like our speakers to address?" error={errors.questions_for_speakers} hint={`Optional. ${v.questions_for_speakers.length}/1000. Your name is shown to the organisers with this question.`}><textarea id="evt-f-questions_for_speakers" className="evt-input min-h-[120px]" rows={4} value={v.questions_for_speakers} maxLength={1000} onChange={(e) => set('questions_for_speakers', e.target.value)} /></Field>,
    <div key="anon" className="rounded-2xl border border-white/15 bg-white/[0.04] p-4">
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#3B82F6]" checked={v.wants_anonymous} onChange={(e) => set('wants_anonymous', e.target.checked)} /><span><b className="font-semibold">I would also like to send a question anonymously.</b><br /><span className="evt-muted">It is kept completely separate from your registration: the organisers see the question, never who sent it.</span></span></label>
      {v.wants_anonymous && <div className="mt-3"><Field id="anonymous_question" label="Your anonymous question" required error={errors.anonymous_question} hint={`${v.anonymous_question.length}/1000`}><textarea id="evt-f-anonymous_question" className="evt-input min-h-[110px]" rows={4} value={v.anonymous_question} maxLength={1000} onChange={(e) => set('anonymous_question', e.target.value)} aria-invalid={!!errors.anonymous_question} /></Field></div>}
    </div>,
  ]}</Stagger>;
}

function ReviewStep({ rows, v, set, errors, onEdit }: StepProps & { rows: { stepId: StepId; label: string; value: string }[]; onEdit: (id: StepId) => void }) {
  const groups = rows.reduce<Record<string, typeof rows>>((a, r) => { (a[r.stepId] ??= []).push(r); return a; }, {});
  const titles: Record<string, string> = { about: 'About you', academic: 'Academic background', interests: 'Interests and questions' };
  const cid = useId();
  return <>
    {Object.entries(groups).map(([id, list]) => (
      <section key={id} className="rounded-2xl border border-white/12 bg-white/[0.04] p-4" aria-label={titles[id]}>
        <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold">{titles[id]}</h4><button type="button" className="evt-link inline-flex min-h-[44px] items-center gap-1 text-sm" onClick={() => onEdit(id as StepId)}><Pencil className="h-3.5 w-3.5" aria-hidden /> Edit<span className="sr-only"> {titles[id]}</span></button></div>
        <dl className="mt-1 grid gap-2.5 sm:grid-cols-2">{list.map((r) => <div key={r.label} className="min-w-0"><dt className="evt-muted text-xs">{r.label}</dt><dd className="break-words text-sm">{r.value}</dd></div>)}</dl>
      </section>))}
    <div className="rounded-2xl border border-[#D6B66C]/40 bg-[#D6B66C]/[0.07] p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-[#D6B66C]" aria-hidden /> Your privacy</p>
      <p className="evt-muted mt-1.5">We collect only what is shown above, to organise this event and answer your questions. It is visible only to the organisers, never published, and not shared with other participants. You can cancel your registration at any time and ask for your details to be deleted. See our <Link to="/privacy" target="_blank" className="evt-link">privacy notice</Link>.</p>
    </div>
    <div>
      <label htmlFor={cid} className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm"><input id={cid} type="checkbox" className="mt-1 h-5 w-5 accent-[#3B82F6]" checked={v.consent} onChange={(e) => set('consent', e.target.checked)} aria-invalid={!!errors.consent} aria-describedby={errors.consent ? 'evt-e-consent' : undefined} />
        <span>I agree to register for this event and to my details being used by the organisers as described above.</span></label>
      {errors.consent && <p id="evt-e-consent" role="alert" className="evt-error">{errors.consent}</p>}
    </div>
  </>;
}

/* ---------- field wrapper with animated validation message ---------- */
function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  const { m } = useMotion();
  return (
    <div>
      <label htmlFor={`evt-f-${id}`} className="evt-label">{label}{required && <span aria-hidden className="evt-gold"> *</span>}{required && <span className="sr-only"> (required)</span>}</label>
      {children}
      <AnimatePresence initial={false}>
        {error ? (m.enabled
          ? <motion.p id={`evt-e-${id}`} role="alert" key="err" className="evt-error" initial={{ opacity: 0, y: -4, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>{error}</motion.p>
          : <p id={`evt-e-${id}`} role="alert" className="evt-error">{error}</p>)
          : hint ? <p id={`evt-h-${id}`} className="evt-muted mt-1.5 text-xs">{hint}</p> : null}
      </AnimatePresence>
    </div>
  );
}

/* ---------- a small draft saved for this browser tab only (never the consent tick or the hidden field) ---------- */
function loadDraft(slug: string, base: Values): Values {
  try { const raw = sessionStorage.getItem(draftKey(slug)); if (!raw) return base; const d = JSON.parse(raw) as Partial<Values>; return { ...base, ...d, email: base.email || d.email || '', consent: false, website: '' }; } catch { return base; }
}
function saveDraft(slug: string, v: Values) { try { sessionStorage.setItem(draftKey(slug), JSON.stringify({ ...v, consent: false, website: '' })); } catch { /* storage blocked: the form still works */ } }
function clearDraft(slug: string) { try { sessionStorage.removeItem(draftKey(slug)); } catch { /* ignore */ } }
