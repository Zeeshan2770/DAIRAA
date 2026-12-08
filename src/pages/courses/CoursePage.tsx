import { useEffect, useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Link, useParams } from 'react-router-dom';
import { Award, Check, ChevronLeft, ExternalLink, Lock, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';
import { LEVELS, TYPES } from './Courses';
import { AssignmentPlayer, Discussion, Notes, QuizPlayer } from './LessonParts';

type Course = { id: string; title: string; description: string | null; short_description: string | null; category: string | null; level: string; objectives: string[]; prerequisites: string | null; duration_hours: number | null; course_type: string; enrolment_mode: string; certificate_enabled: boolean; starts_on: string | null; ends_on: string | null; status: string };
type Row = { module_id: string; module_title: string; module_pos: number; lesson_id: string | null; title: string | null; kind: string | null; duration_min: number | null; lesson_pos: number | null; is_mandatory: boolean; is_preview: boolean };
type Lesson = { id: string; title: string; kind: string; content: string | null; url: string | null; transcript: string | null; live_session_id: string | null };
type Res = { id: string; title: string; url: string };
type Ann = { id: string; title: string; body: string; created_at: string };

const KIND: Record<string, string> = { text: 'Reading', video: 'Video', audio: 'Audio', pdf: 'PDF', presentation: 'Slides', link: 'Link', quiz: 'Quiz', assignment: 'Assignment', live: 'Live class', discussion: 'Discussion' };

export default function CoursePage() {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const d = useAsync(async () => {
    const c = unwrap(await supabase.from('courses').select('id,title,description,short_description,category,level,objectives,prerequisites,duration_hours,course_type,enrolment_mode,certificate_enabled,starts_on,ends_on,status').eq('id', id).maybeSingle()) as unknown as Course | null;
    if (!c) return { course: null as Course | null, outline: [] as Row[], status: null as string | null, done: new Set<string>(), anns: [] as Ann[], cert: null as string | null, teacher: false };
    const [o, e, p, a, cert, t] = await Promise.all([
      supabase.rpc('course_outline', { c: id }),
      supabase.from('course_enrollments').select('status').eq('course_id', id).eq('user_id', profile!.id).maybeSingle(),
      supabase.from('lesson_progress').select('lesson_id').eq('course_id', id).eq('user_id', profile!.id),
      supabase.from('course_announcements').select('id,title,body,created_at').eq('course_id', id).order('created_at', { ascending: false }).limit(5),
      supabase.from('learning_certificates').select('certificate_no').eq('course_id', id).eq('user_id', profile!.id).eq('revoked', false).maybeSingle(),
      supabase.rpc('can_teach', { c: id })]);
    return {
      course: c, outline: unwrap(o) as unknown as Row[], status: (unwrap(e) as { status: string } | null)?.status ?? null,
      done: new Set((unwrap(p) as { lesson_id: string }[]).map((x) => x.lesson_id)), anns: unwrap(a) as unknown as Ann[],
      cert: (unwrap(cert) as { certificate_no: string } | null)?.certificate_no ?? null, teacher: unwrap(t) === true };
  }, [id, profile?.id]);

  const data = d.data;
  const enrolled = data?.status === 'enrolled' || data?.status === 'completed';
  const lessons = (data?.outline ?? []).filter((r) => r.lesson_id);
  const accessible = (r: Row) => enrolled || data?.teacher || r.is_preview;
  const current = lessons.find((r) => r.lesson_id === lessonId) ?? null;

  const lesson = useAsync(async () => {
    if (!lessonId) return null;
    const l = unwrap(await supabase.from('course_lessons').select('id,title,kind,content,url,transcript,live_session_id').eq('id', lessonId).maybeSingle()) as unknown as Lesson | null;
    const r = l ? unwrap(await supabase.from('lesson_resources').select('id,title,url').eq('lesson_id', lessonId)) as unknown as Res[] : [];
    return { l, r };
  }, [lessonId, enrolled]);

  useEffect(() => { setMsg(null); }, [lessonId]);

  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok?: string) {
    setBusy(true); const { error } = await p; setBusy(false);
    setMsg(error ? { kind: 'error', text: error.message } : ok ? { kind: 'success', text: ok } : null);
    await d.reload();
  }

  if (d.loading && !data) return <Skeleton className="h-60" />;
  if (d.error) return <Banner kind="error">{d.error}</Banner>;
  if (!data?.course) return <EmptyState icon={<Lock className="h-5 w-5" />} title="Course not found" body="It may be unpublished or limited to a programme you are not in." action={<Link className="btn-ghost" to="/app/courses">Back to courses</Link>} />;
  const c = data.course;
  const total = lessons.filter((r) => r.is_mandatory).length;
  const doneN = lessons.filter((r) => r.is_mandatory && data.done.has(r.lesson_id!)).length;
  const pct = total ? Math.round((doneN / total) * 100) : 0;
  const modules = [...new Map(data.outline.map((r) => [r.module_id, r])).values()].sort((a, b) => a.module_pos - b.module_pos);
  const selfComplete = current && !['quiz', 'assignment'].includes(current.kind ?? '');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div><Link to="/app/courses" className="inline-flex items-center gap-1 text-sm underline"><ChevronLeft className="h-4 w-4" aria-hidden />All courses</Link></div>
      <div><h1 className="text-3xl">{c.title}</h1>
        <p className="text-sm text-[var(--muted)]">{[c.category, LEVELS[c.level], TYPES[c.course_type], c.duration_hours != null && `${c.duration_hours} hours`, c.starts_on && `Starts ${fmtDate(c.starts_on)}`, c.status !== 'published' && `Status: ${c.status.replace('_', ' ')}`].filter(Boolean).join(' · ')}</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      {!enrolled && !data.teacher && (
        <GlassCard strong className="grid gap-3 p-5">
          {c.short_description && <p>{c.short_description}</p>}
          {c.description && <Rich text={c.description} className="text-sm" />}
          {c.objectives.length > 0 && <div><h2 className="font-sans text-sm font-semibold">What you will learn</h2><ul className="list-disc pl-5 text-sm">{c.objectives.map((o) => <li key={o}>{o}</li>)}</ul></div>}
          {c.prerequisites && <p className="text-sm"><strong>Before you start:</strong> {c.prerequisites}</p>}
          {data.status === 'pending' ? <p className="rounded-lg bg-gold/15 p-3 text-sm">Your request is waiting for the instructor's approval.</p>
            : data.status === 'suspended' ? <p className="rounded-lg bg-gold/15 p-3 text-sm">Your enrolment is suspended. Contact the instructor.</p>
            : <div><Button variant="gold" loading={busy} onClick={() => run(supabase.rpc('enrol_in_course', { c: id }), c.enrolment_mode === 'request' ? 'Request sent. The instructor will review it.' : 'You are enrolled.')}>{c.enrolment_mode === 'request' ? 'Request to join' : 'Enrol'}</Button></div>}
        </GlassCard>)}

      {(enrolled || data.teacher) && (
        <GlassCard className="grid gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{doneN} of {total} required lessons done · {pct}%</p>
            <div className="flex flex-wrap gap-2">
              {data.teacher && <Link className="btn-ghost" to={`/app/teach/${id}`}>Edit course</Link>}
              {enrolled && data.status === 'enrolled' && <Button variant="ghost" loading={busy} onClick={() => run(supabase.rpc('withdraw_from_course', { c: id }), 'You have left the course.')}>Leave course</Button>}
            </div></div>
          <div className="h-2 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-label="Course progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div className="h-full bg-forest" style={{ width: `${pct}%` }} /></div>
          {c.certificate_enabled && enrolled && (data.cert
            ? <p className="flex items-center gap-2 text-sm font-medium text-forest"><Award className="h-4 w-4" aria-hidden />Certificate {data.cert} — <Link className="underline" to={`/app/courses/${id}/certificate`}>view and print</Link></p>
            : data.status === 'completed' ? <div><Button variant="gold" loading={busy} onClick={() => run(supabase.rpc('claim_certificate', { c: id }), 'Certificate issued.')}>Claim your certificate</Button></div> : null)}
        </GlassCard>)}

      {data.anns.length > 0 && (enrolled || data.teacher) && <section aria-labelledby="an"><h2 id="an" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Announcements</h2>
        <div className="grid gap-2">{data.anns.map((a) => <GlassCard key={a.id} className="p-4"><p className="font-medium">{a.title}</p><Rich text={a.body} className="text-sm" /><p className="mt-1 text-xs text-[var(--muted)]">{fmtDate(a.created_at)}</p></GlassCard>)}</div></section>}

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Course outline" className="grid content-start gap-3">
          {modules.length === 0 ? <p className="text-sm text-[var(--muted)]">No lessons yet.</p> : modules.map((m) => (
            <section key={m.module_id} className="glass-solid rounded-xl p-3"><h2 className="mb-1 font-sans text-sm font-semibold">{m.module_title}</h2>
              <ul className="grid gap-1">{lessons.filter((r) => r.module_id === m.module_id).sort((a, b) => (a.lesson_pos ?? 0) - (b.lesson_pos ?? 0)).map((r) => {
                const ok = accessible(r); const done = data.done.has(r.lesson_id!);
                return <li key={r.lesson_id}><button disabled={!ok} aria-current={lessonId === r.lesson_id ? 'true' : undefined} onClick={() => setLessonId(r.lesson_id)}
                  className={cx('flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-left text-sm', ok ? 'hover:bg-black/5' : 'opacity-60', lessonId === r.lesson_id && 'bg-forest text-ivory hover:bg-forest')}>
                  {done ? <Check className="h-4 w-4 shrink-0" aria-label="Done" /> : !ok ? <Lock className="h-4 w-4 shrink-0" aria-label="Locked" /> : <span className="h-4 w-4 shrink-0" />}
                  <span className="grow">{r.title}</span><span className="text-xs opacity-70">{KIND[r.kind ?? 'text']}{r.is_preview && !enrolled ? ' · free' : ''}</span></button></li>; })}</ul></section>))}
        </nav>

        <section aria-label="Lesson" className="grid content-start gap-4">
          {!current ? <GlassCard className="p-6 text-sm text-[var(--muted)]">{lessons.length ? 'Choose a lesson to begin.' : 'This course has no lessons yet.'}</GlassCard>
            : lesson.loading && !lesson.data ? <Skeleton className="h-40" />
            : !lesson.data?.l ? <Banner kind="info">Enrol to open this lesson.</Banner>
            : <GlassCard strong className="grid gap-4 p-5">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-forest">{KIND[lesson.data.l.kind]}</p><h2 className="text-2xl">{lesson.data.l.title}</h2></div>
              {lesson.data.l.content && <Rich text={lesson.data.l.content} className="text-sm leading-relaxed" compact={false} />}
              {lesson.data.l.url && <div><a className="btn-ghost inline-flex gap-2" href={lesson.data.l.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden />Open {KIND[lesson.data.l.kind].toLowerCase()} (new tab)</a></div>}
              {lesson.data.l.transcript && <details className="text-sm"><summary className="cursor-pointer font-medium">Transcript</summary><Rich text={lesson.data.l.transcript} className="mt-2" /></details>}
              {lesson.data.l.kind === 'live' && lesson.data.l.live_session_id && <Link className="btn-ghost inline-flex" to={`/app/live/${lesson.data.l.live_session_id}`}>Go to the live class</Link>}
              {lesson.data.r.length > 0 && <div><h3 className="font-sans text-sm font-semibold">Resources</h3><ul className="list-disc pl-5 text-sm">{lesson.data.r.map((r) => <li key={r.id}><a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a></li>)}</ul></div>}
              {enrolled && lesson.data.l.kind === 'quiz' && <QuizPlayer lessonId={lesson.data.l.id} onDone={() => d.reload()} />}
              {enrolled && lesson.data.l.kind === 'assignment' && <AssignmentPlayer lessonId={lesson.data.l.id} onDone={() => d.reload()} />}
              {enrolled && lesson.data.l.kind === 'discussion' && <Discussion courseId={id} canModerate={data.teacher} />}
              {enrolled && selfComplete && (data.done.has(current.lesson_id!)
                ? <div className="flex flex-wrap items-center gap-3"><p className="flex items-center gap-1.5 text-sm font-medium text-forest"><Check className="h-4 w-4" aria-hidden />Completed</p>{current.kind !== 'live' && current.kind !== 'discussion' && <Button variant="ghost" loading={busy} onClick={() => run(supabase.rpc('uncomplete_lesson', { l: current.lesson_id }))}>Mark as not done</Button>}</div>
                : <div><Button variant="gold" loading={busy} onClick={() => run(supabase.rpc('complete_lesson', { l: current.lesson_id }))}>Mark as complete</Button>
                  {current.kind === 'live' && <p className="mt-2 text-xs text-[var(--muted)]">This unlocks after the host confirms you attended.</p>}
                  {current.kind === 'discussion' && <p className="mt-2 text-xs text-[var(--muted)]">Post at least once, then mark it complete.</p>}</div>)}
              {enrolled && <Notes lessonId={lesson.data.l.id} />}
            </GlassCard>}
        </section>
      </div>
      {enrolled && lessons.every((r) => r.kind !== 'discussion') && <section aria-labelledby="cd"><h2 id="cd" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Course discussion</h2><GlassCard className="p-4"><Discussion courseId={id} canModerate={data.teacher} /></GlassCard></section>}
      {enrolled && <Feedback courseId={id} />}
    </div>
  );
}

function Feedback({ courseId }: { courseId: string }) {
  const { profile } = useAuth();
  const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [msg, setMsg] = useState('');
  useAsync(async () => {
    const f = unwrap(await supabase.from('course_feedback').select('rating,comment').eq('course_id', courseId).eq('user_id', profile!.id).maybeSingle()) as { rating: number; comment: string | null } | null;
    if (f) { setRating(f.rating); setComment(f.comment ?? ''); } return true;
  }, [courseId]);
  async function save() {
    const { error } = await supabase.from('course_feedback').upsert({ course_id: courseId, user_id: profile!.id, rating, comment: comment.trim() || null });
    setMsg(error ? error.message : 'Thank you for your feedback.');
  }
  return (
    <section aria-labelledby="fb"><h2 id="fb" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Rate this course</h2>
      <GlassCard className="grid gap-2 p-4">
        <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Rating</legend>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={rating === n} onClick={() => setRating(n)} className={cx('min-h-[44px] min-w-[44px] rounded-lg border px-3 text-sm', rating === n ? 'border-forest bg-forest text-ivory' : 'border-black/10')}>{n}</button>)}</fieldset>
        <label htmlFor="fbc" className="text-sm font-medium">Comment (optional)</label><textarea id="fbc" className="field min-h-[70px]" maxLength={1500} value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="flex items-center gap-3"><Button variant="ghost" disabled={!rating} onClick={save}>Send feedback</Button><span role="status" className="text-xs text-forest">{msg}</span></div>
      </GlassCard></section>
  );
}

/** Printable certificate for the signed-in learner. Anyone can confirm the number at /verify-certificate. */
export function CertificateView() {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const d = useAsync(async () => unwrap(await supabase.from('learning_certificates').select('certificate_no,learner_name,course_title,issued_at,issuer').eq('course_id', id).eq('user_id', profile!.id).eq('revoked', false).maybeSingle()) as { certificate_no: string; learner_name: string; course_title: string; issued_at: string; issuer: string } | null, [id]);
  if (d.loading && !d.data) return <Skeleton className="h-60" />;
  if (!d.data) return <EmptyState icon={<Award className="h-5 w-5" />} title="No certificate yet" body="Finish every required lesson, then claim it on the course page." action={<Link className="btn-ghost" to={`/app/courses/${id}`}>Back to the course</Link>} />;
  const x = d.data;
  return (
    <div className="grid gap-4">
      <div className="flex gap-2 print:hidden"><Link className="btn-ghost" to={`/app/courses/${id}`}>Back</Link><Button onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print or save as PDF</Button></div>
      <div className="mx-auto grid w-full max-w-2xl gap-3 rounded-2xl border-4 border-double border-gold bg-ivory p-10 text-center text-[#1d2b24]">
        <Award className="mx-auto h-10 w-10 text-gold" aria-hidden />
        <h1 className="text-3xl">Certificate of Completion</h1>
        <p className="text-sm">This certifies that</p><p className="text-3xl font-semibold">{x.learner_name}</p>
        <p className="text-sm">has completed</p><p className="text-xl font-semibold">{x.course_title}</p>
        <p className="text-sm">Issued {fmtDate(x.issued_at)} by {x.issuer}</p>
        <p className="mt-2 font-mono text-xs">No. {x.certificate_no} · verify at /verify-certificate/{x.certificate_no}</p>
      </div>
    </div>
  );
}
