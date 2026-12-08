/** Registration form definitions and validation for public events.
 *  The database repeats every rule (supabase/migrations/0047_public_event_registration.sql); this file only gives people a clear message
 *  before they send. A new form = a new key here AND in the database (the parity test in eventForms.test.ts keeps the option lists in step). */

export type FormKey = 'basic' | 'student_guidance';

export const EDUCATION_LEVELS = ['Matric', 'Intermediate Part I', 'Intermediate Part II', 'A-Level', 'Other'] as const;
export const STUDY_GROUPS = ['Pre-Medical', 'Pre-Engineering', 'ICS', 'General Science', 'Arts/Humanities', 'Other'] as const;
export const INTERESTS = ['LUMS NOP SCS', 'Undergraduate admissions', 'Scholarships and financial assistance', 'Personal statements', 'Extracurricular profiles', 'University selection', 'Other'] as const;
export const NOP_OPTIONS = ['Yes', 'Not sure yet', 'I want to learn more'] as const;

export type Values = {
  full_name: string; email: string; phone: string; city: string;
  institution: string; education_level: string; academic_year: string; study_group: string;
  interests: string[]; considering_nop: string; university_interests: string; questions_for_speakers: string;
  wants_anonymous: boolean; anonymous_question: string;
  consent: boolean; website: string; // website = honeypot, always empty for real people
};
export const EMPTY: Values = {
  full_name: '', email: '', phone: '', city: '', institution: '', education_level: '', academic_year: '', study_group: '',
  interests: [], considering_nop: '', university_interests: '', questions_for_speakers: '', wants_anonymous: false, anonymous_question: '', consent: false, website: '',
};

export type StepId = 'about' | 'academic' | 'interests' | 'review';
export type Step = { id: StepId; title: string; kicker: string; fields: (keyof Values)[] };
export const FORMS: Record<FormKey, Step[]> = {
  basic: [
    { id: 'about', title: 'About you', kicker: 'Step 1', fields: ['full_name', 'email', 'phone', 'city'] },
    { id: 'review', title: 'Review and confirm', kicker: 'Step 2', fields: ['consent'] },
  ],
  student_guidance: [
    { id: 'about', title: 'About you', kicker: 'Step 1', fields: ['full_name', 'email', 'phone', 'city'] },
    { id: 'academic', title: 'Academic background', kicker: 'Step 2', fields: ['institution', 'education_level', 'academic_year', 'study_group'] },
    { id: 'interests', title: 'Your interests and questions', kicker: 'Step 3', fields: ['interests', 'considering_nop', 'university_interests', 'questions_for_speakers', 'anonymous_question'] },
    { id: 'review', title: 'Review and confirm', kicker: 'Step 4', fields: ['consent'] },
  ],
};
export const formKeyOf = (k: string | null | undefined): FormKey => (k === 'student_guidance' ? 'student_guidance' : 'basic');

export type Errors = Partial<Record<keyof Values, string>>;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const PHONE = /^[0-9+()\s-]{7,20}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const cleanLong = (s: string) => s.replace(/\r/g, '').replace(/\t/g, ' ').trim();

function text(v: string, label: string, min: number, max: number, long = false): string | undefined {
  const s = long ? cleanLong(v) : clean(v);
  if (!s) return min > 0 ? `${label} is required.` : undefined;
  if (CONTROL.test(s)) return `${label} contains characters that are not allowed.`;
  if (s.length < min) return `${label} is too short.`;
  if (s.length > max) return `${label} must be at most ${max} characters.`;
  return undefined;
}

/** Validates the fields of one step (or the whole form when `steps` covers it). */
export function validateStep(form: FormKey, id: StepId, v: Values): Errors {
  const e: Errors = {};
  const need = form === 'student_guidance';
  const set = (k: keyof Values, m: string | undefined) => { if (m) e[k] = m; };
  if (id === 'about') {
    set('full_name', text(v.full_name, 'Your name', 2, 120));
    const em = v.email.trim().toLowerCase();
    if (!em) e.email = 'Your email address is required.'; else if (em.length > 254 || !EMAIL.test(em)) e.email = 'Enter a valid email address.';
    const ph = clean(v.phone);
    if (ph && !PHONE.test(ph)) e.phone = 'Enter a valid contact number, or leave it empty.';
    set('city', text(v.city, 'Your city', need ? 2 : 0, 80));
  }
  if (id === 'academic' && need) {
    set('institution', text(v.institution, 'Your school or college', 2, 160));
    if (!v.education_level) e.education_level = 'Choose your current education level.'; else if (!(EDUCATION_LEVELS as readonly string[]).includes(v.education_level)) e.education_level = 'Choose one of the options.';
    set('academic_year', text(v.academic_year, 'Academic year', 0, 40));
    if (v.study_group && !(STUDY_GROUPS as readonly string[]).includes(v.study_group)) e.study_group = 'Choose one of the options.';
  }
  if (id === 'interests' && need) {
    if (v.interests.length === 0) e.interests = 'Choose at least one thing you are interested in.';
    if (!v.considering_nop) e.considering_nop = 'Tell us whether you are considering LUMS NOP SCS.'; else if (!(NOP_OPTIONS as readonly string[]).includes(v.considering_nop)) e.considering_nop = 'Choose one of the options.';
    set('university_interests', text(v.university_interests, 'Universities or programmes', 0, 300));
    set('questions_for_speakers', text(v.questions_for_speakers, 'Your questions', 0, 1000, true));
    if (v.wants_anonymous) set('anonymous_question', text(v.anonymous_question, 'Your anonymous question', 3, 1000, true));
  }
  if (id === 'review' && !v.consent) e.consent = 'Please confirm that you agree to register.';
  return e;
}

/** The first step that has an error, with its errors; null when the whole form is valid. */
export function firstInvalid(form: FormKey, v: Values): { index: number; errors: Errors } | null {
  const steps = FORMS[form];
  for (let i = 0; i < steps.length; i++) { const errors = validateStep(form, steps[i].id, v); if (Object.keys(errors).length) return { index: i, errors }; }
  return null;
}

/** What is sent to the database. Fields the chosen form does not use are left out; an anonymous question is sent only if the person chose to ask one. */
export function toPayload(form: FormKey, v: Values, eventSlug: string): Record<string, unknown> {
  const base: Record<string, unknown> = {
    event_slug: eventSlug, full_name: clean(v.full_name), email: v.email.trim().toLowerCase(), phone: clean(v.phone), city: clean(v.city), consent: v.consent, website: v.website,
  };
  if (form === 'student_guidance') {
    Object.assign(base, {
      institution: clean(v.institution), education_level: v.education_level, academic_year: clean(v.academic_year), study_group: v.study_group,
      interests: v.interests, considering_nop: v.considering_nop, university_interests: clean(v.university_interests), questions_for_speakers: cleanLong(v.questions_for_speakers),
      anonymous_question: v.wants_anonymous ? cleanLong(v.anonymous_question) : '',
    });
  }
  return base;
}

/** Rows for the review step. */
export function reviewRows(form: FormKey, v: Values): { stepId: StepId; label: string; value: string }[] {
  const r: { stepId: StepId; label: string; value: string }[] = [
    { stepId: 'about', label: 'Name', value: clean(v.full_name) }, { stepId: 'about', label: 'Email', value: v.email.trim().toLowerCase() },
    { stepId: 'about', label: 'Contact number', value: clean(v.phone) || 'Not provided' }, { stepId: 'about', label: 'City', value: clean(v.city) || 'Not provided' },
  ];
  if (form === 'student_guidance') r.push(
    { stepId: 'academic', label: 'School or college', value: clean(v.institution) }, { stepId: 'academic', label: 'Education level', value: v.education_level },
    { stepId: 'academic', label: 'Academic year', value: clean(v.academic_year) || 'Not provided' }, { stepId: 'academic', label: 'Study group', value: v.study_group || 'Not provided' },
    { stepId: 'interests', label: 'Interested in', value: v.interests.join(', ') }, { stepId: 'interests', label: 'Considering LUMS NOP SCS', value: v.considering_nop },
    { stepId: 'interests', label: 'Universities or programmes', value: clean(v.university_interests) || 'Not provided' },
    { stepId: 'interests', label: 'Questions for the speakers', value: cleanLong(v.questions_for_speakers) || 'None' },
    { stepId: 'interests', label: 'Anonymous question', value: v.wants_anonymous && cleanLong(v.anonymous_question) ? 'Yes, you will send one (it is not linked to your name)' : 'No' },
  );
  return r;
}
