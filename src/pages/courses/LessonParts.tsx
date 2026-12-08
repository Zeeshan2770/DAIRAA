import { useState } from 'react';
import { Rich } from '@/ui/RichText';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, Skeleton } from '@/ui/primitives';

const errText = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

/* ------------------------------- Quiz ------------------------------- */
type Q = { id: string; kind: 'single' | 'multiple' | 'true_false' | 'short_answer'; prompt: string; points: number; position: number; assessment_options: { id: string; text: string; position: number }[] };
type Quiz = { id: string; pass_mark: number; max_attempts: number | null; time_limit_min: number | null; assessment_questions: Q[] };
type Graded = { score_pct: number; passed: boolean; pass_mark: number; questions: { question_id: string; correct: boolean; explanation: string | null }[] };
type Attempt = { id: string; attempt_no: number; submitted_at: string | null; score_pct: number | null; passed: boolean | null; started_at: string };

export function QuizPlayer({ lessonId, onDone }: { lessonId: string; onDone: () => void }) {
  const { profile } = useAuth();
  const [attempt, setAttempt] = useState<string | null>(null);
  const [ans, setAns] = useState<Record<string, string[] | string>>({});
  const [res, setRes] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const d = useAsync(async () => {
    const quiz = unwrap(await supabase.from('assessments').select('id,pass_mark,max_attempts,time_limit_min,assessment_questions(id,kind,prompt,points,position,assessment_options(id,text,position))').eq('lesson_id', lessonId).maybeSingle()) as unknown as Quiz | null;
    const mine = quiz ? (unwrap(await supabase.from('assessment_attempts').select('id,attempt_no,submitted_at,score_pct,passed,started_at').eq('assessment_id', quiz.id).eq('user_id', profile!.id).order('attempt_no')) as unknown as Attempt[]) : [];
    return { quiz, attempts: mine };
  }, [lessonId]);

  const quiz = d.data?.quiz;
  const questions = [...(quiz?.assessment_questions ?? [])].sort((a, b) => a.position - b.position);
  const used = d.data?.attempts.length ?? 0;
  const left = quiz?.max_attempts != null ? quiz.max_attempts - used : null;

  async function start() {
    setBusy(true); setErr(''); setRes(null); setAns({});
    const { data, error } = await supabase.rpc('start_attempt', { a: quiz!.id });
    setBusy(false);
    if (error) setErr(error.message); else setAttempt(data as string);
  }
  async function submit() {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('submit_attempt', { att: attempt, answers: ans });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setRes(data as Graded); setAttempt(null); await d.reload(); if ((data as Graded).passed) onDone();
  }
  const toggle = (q: Q, id: string) => setAns((a) => {
    if (q.kind === 'multiple') { const cur = (a[q.id] as string[] | undefined) ?? []; return { ...a, [q.id]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }; }
    return { ...a, [q.id]: [id] };
  });

  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  if (!quiz) return <Banner kind="info">This quiz has not been set up yet.</Banner>;
  return (
    <div className="grid gap-4">
      <p className="text-sm text-[var(--muted)]">Pass mark {quiz.pass_mark}%{quiz.time_limit_min ? ` · ${quiz.time_limit_min} minute limit` : ''}{quiz.max_attempts ? ` · ${left} of ${quiz.max_attempts} attempts left` : ''}</p>
      {err && <Banner kind="error">{err}</Banner>}
      {res && <Banner kind={res.passed ? 'success' : 'info'}>{res.passed ? `Passed with ${res.score_pct}%.` : `You scored ${res.score_pct}%. You need ${res.pass_mark}% to pass.`}</Banner>}
      {res && <ol className="grid gap-2 text-sm">{res.questions.map((r, i) => <li key={r.question_id} className="rounded-lg bg-black/5 p-3"><strong>Question {i + 1}:</strong> {r.correct ? 'Correct' : 'Not correct'}{r.explanation && <> — {r.explanation}</>}</li>)}</ol>}
      {!attempt && <div><Button variant="gold" loading={busy} disabled={left === 0} onClick={start}>{used === 0 ? 'Start quiz' : left === 0 ? 'No attempts left' : 'Try again'}</Button></div>}
      {attempt && <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {questions.map((q, i) => (
          <fieldset key={q.id} className="grid gap-2"><legend className="mb-1 text-sm font-semibold">{i + 1}. {q.prompt} <span className="font-normal text-[var(--muted)]">({q.points} pt{q.points > 1 ? 's' : ''}{q.kind === 'multiple' ? ', choose all that apply' : ''})</span></legend>
            {q.kind === 'short_answer'
              ? <><label htmlFor={`sa-${q.id}`} className="sr-only">Your answer</label><input id={`sa-${q.id}`} className="field" value={(ans[q.id] as string) ?? ''} onChange={(e) => setAns((a) => ({ ...a, [q.id]: e.target.value }))} /></>
              : [...q.assessment_options].sort((a, b) => a.position - b.position).map((o) => (
                <label key={o.id} className="flex min-h-[44px] items-center gap-3 rounded-lg border border-black/10 px-3 text-sm">
                  <input type={q.kind === 'multiple' ? 'checkbox' : 'radio'} name={q.id} checked={((ans[q.id] as string[] | undefined) ?? []).includes(o.id)} onChange={() => toggle(q, o.id)} />{o.text}
                </label>))}
          </fieldset>))}
        <div><Button type="submit" loading={busy}>Submit answers</Button></div>
      </form>}
    </div>
  );
}

/* ----------------------------- Assignment ----------------------------- */
type Asg = { id: string; instructions: string; due_at: string | null; max_points: number; pass_points: number; rubric: string | null };
type Sub = { id: string; body: string | null; link_url: string | null; status: string; points: number | null; feedback: string | null; version: number };

export function AssignmentPlayer({ lessonId, onDone }: { lessonId: string; onDone: () => void }) {
  const { profile } = useAuth();
  const [body, setBody] = useState(''); const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const d = useAsync(async () => {
    const a = unwrap(await supabase.from('assignments').select('id,instructions,due_at,max_points,pass_points,rubric').eq('lesson_id', lessonId).maybeSingle()) as unknown as Asg | null;
    const s = a ? unwrap(await supabase.from('assignment_submissions').select('id,body,link_url,status,points,feedback,version').eq('assignment_id', a.id).eq('user_id', profile!.id).maybeSingle()) as unknown as Sub | null : null;
    if (s) { setBody(s.body ?? ''); setLink(s.link_url ?? ''); }
    return { a, s };
  }, [lessonId]);
  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  const a = d.data?.a; const s = d.data?.s;
  if (!a) return <Banner kind="info">This assignment has not been set up yet.</Banner>;
  const locked = s?.status === 'graded';
  const overdue = !!a.due_at && new Date(a.due_at) < new Date();
  async function submit() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('submit_assignment', { a: a!.id, p_body: body, p_link: link });
    setBusy(false);
    if (error) setMsg({ kind: 'error', text: error.message }); else { setMsg({ kind: 'success', text: 'Submitted.' }); await d.reload(); onDone(); }
  }
  return (
    <div className="grid gap-3">
      <Rich text={a.instructions} className="text-sm" />
      {a.rubric && <p className="whitespace-pre-wrap rounded-lg bg-black/5 p-3 text-sm"><strong>Marking guide:</strong> {a.rubric}</p>}
      <p className="text-xs text-[var(--muted)]">Out of {a.max_points} · pass at {a.pass_points}{a.due_at ? ` · due ${fmtDateTime(a.due_at)}` : ''}</p>
      {s && <div className="rounded-lg bg-gold/15 p-3 text-sm">Status: <strong>{s.status === 'needs_revision' ? 'Revision requested' : s.status}</strong>{s.status === 'graded' && <> — {s.points}/{a.max_points}</>}{s.feedback && <p className="mt-1">Feedback: {s.feedback}</p>}</div>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {!locked && !overdue && <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label htmlFor="asg-body" className="text-sm font-medium">Your answer</label><textarea id="asg-body" className="field min-h-[140px]" maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
        <label htmlFor="asg-link" className="text-sm font-medium">Link to your work (optional, https only)</label><input id="asg-link" className="field" type="url" pattern="https://.*" value={link} onChange={(e) => setLink(e.target.value)} />
        <div><Button type="submit" loading={busy}>{s ? 'Resubmit' : 'Submit'}</Button></div></form>}
      {!locked && overdue && <Banner kind="info">The deadline has passed.</Banner>}
    </div>
  );
}

/* ---------------------------- Discussion ---------------------------- */
type Post = { id: string; body: string; created_at: string; user_id: string; parent_id: string | null; is_hidden: boolean; profiles: { full_name: string } | null };

export function Discussion({ courseId, canModerate, onPosted }: { courseId: string; canModerate: boolean; onPosted?: () => void }) {
  const { profile } = useAuth();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const d = useAsync(async () => unwrap(await supabase.from('course_discussions').select('id,body,created_at,user_id,parent_id,is_hidden,profiles(full_name)').eq('course_id', courseId).order('created_at', { ascending: false }).limit(100)) as unknown as Post[], [courseId]);
  async function post() {
    setBusy(true); setErr('');
    const { error } = await supabase.from('course_discussions').insert({ course_id: courseId, user_id: profile!.id, body: text.trim() });
    setBusy(false);
    if (error) setErr(error.message); else { setText(''); await d.reload(); onPosted?.(); }
  }
  async function hide(p: Post) { const { error } = await supabase.from('course_discussions').update({ is_hidden: !p.is_hidden }).eq('id', p.id); if (error) setErr(error.message); else await d.reload(); }
  async function remove(p: Post) { const { error } = await supabase.from('course_discussions').delete().eq('id', p.id); if (error) setErr(error.message); else await d.reload(); }
  return (
    <div className="grid gap-3">
      {err && <Banner kind="error">{err}</Banner>}
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void post(); }}>
        <label htmlFor="disc" className="text-sm font-medium">Add to the discussion</label>
        <textarea id="disc" className="field min-h-[80px]" maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} />
        <div><Button type="submit" loading={busy} disabled={!text.trim()}>Post</Button></div>
      </form>
      {d.loading && !d.data ? <Skeleton className="h-16" /> : (d.data ?? []).length === 0 ? <p className="text-sm text-[var(--muted)]">No posts yet. Start the conversation.</p>
        : <ul className="grid gap-2">{d.data!.map((p) => (
          <li key={p.id} className="rounded-lg bg-black/5 p-3 text-sm">
            <p className="text-xs text-[var(--muted)]">{p.profiles?.full_name ?? 'Member'} · {fmtDateTime(p.created_at)}{p.is_hidden && ' · hidden by a teacher'}</p>
            <Rich text={p.body} />
            <div className="mt-1 flex gap-3">
              {canModerate && <button className="text-xs underline" onClick={() => hide(p)}>{p.is_hidden ? 'Unhide' : 'Hide'}</button>}
              {(canModerate || p.user_id === profile?.id) && <button className="text-xs underline" onClick={() => remove(p)}>Delete</button>}
            </div></li>))}</ul>}
    </div>
  );
}

/* ------------------------------- Notes ------------------------------- */
export function Notes({ lessonId }: { lessonId: string }) {
  const { profile } = useAuth();
  const [note, setNote] = useState(''); const [mark, setMark] = useState(false); const [saved, setSaved] = useState(''); const [err, setErr] = useState('');
  useAsync(async () => {
    const n = unwrap(await supabase.from('lesson_notes').select('note,bookmarked').eq('lesson_id', lessonId).eq('user_id', profile!.id).maybeSingle()) as { note: string; bookmarked: boolean } | null;
    setNote(n?.note ?? ''); setMark(n?.bookmarked ?? false); setSaved('');
    return true;
  }, [lessonId]);
  async function save(b = mark) {
    setErr('');
    const { error } = await supabase.from('lesson_notes').upsert({ user_id: profile!.id, lesson_id: lessonId, note, bookmarked: b, updated_at: new Date().toISOString() });
    if (error) setErr(errText(error)); else setSaved('Saved');
  }
  return (
    <div className="grid gap-2">
      <label htmlFor="note" className="text-sm font-medium">My private notes</label>
      <textarea id="note" className="field min-h-[90px]" maxLength={5000} value={note} onChange={(e) => { setNote(e.target.value); setSaved(''); }} />
      {err && <Banner kind="error">{err}</Banner>}
      <div className="flex flex-wrap items-center gap-3"><Button variant="ghost" onClick={() => save()}>Save note</Button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mark} onChange={(e) => { setMark(e.target.checked); void save(e.target.checked); }} />Bookmark this lesson</label>
        <span role="status" className="text-xs text-forest">{saved}</span></div>
    </div>
  );
}
