import { confirmDialog } from '@/ui/enterprise';
import { Rich } from '@/ui/RichText';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';
import { LEVELS, TYPES } from './Courses';
import { Discussion } from './LessonParts';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Course = { id: string; title: string; short_description: string | null; description: string | null; category: string | null; level: string; objectives: string[]; prerequisites: string | null; duration_hours: number | null; course_type: string; enrolment_mode: string; visibility: string; programme_id: string | null; certificate_enabled: boolean; status: string; starts_on: string | null; ends_on: string | null };
const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
const KINDS = ['text', 'video', 'audio', 'pdf', 'presentation', 'link', 'quiz', 'assignment', 'live', 'discussion'];

export default function CourseEditor({ courseId }: { courseId: string }) {
  const [tab, setTab] = useState<'details' | 'curriculum' | 'learners' | 'work' | 'announce' | 'discussion' | 'stats'>('details');
  const c = useAsync(async () => unwrap(await supabase.from('courses').select('id,title,short_description,description,category,level,objectives,prerequisites,duration_hours,course_type,enrolment_mode,visibility,programme_id,certificate_enabled,status,starts_on,ends_on').eq('id', courseId).maybeSingle()) as unknown as Course | null, [courseId]);
  const tabs = [['details', 'Details'], ['curriculum', 'Curriculum'], ['learners', 'Learners'], ['work', 'Assignments'], ['announce', 'Announce'], ['discussion', 'Discussion'], ['stats', 'Statistics']] as const;
  if (c.loading && !c.data) return <Skeleton className="h-60" />;
  if (!c.data) return <EmptyState icon={<Trash2 className="h-5 w-5" />} title="Course not found" body="You may not have access to edit it." action={<Link className="btn-ghost" to="/app/teach">Back</Link>} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link to="/app/teach" className="text-sm underline">All my courses</Link><h1 className="text-3xl">{c.data.title}</h1><p className="text-sm text-[var(--muted)]">Status: {c.data.status.replace('_', ' ')} · <Link className="underline" to={`/app/courses/${courseId}`}>Open as a learner</Link></p></div>
        <div className="glass-solid flex max-w-full overflow-x-auto rounded-xl p-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{l}</button>)}</div>
      </div>
      {tab === 'details' && <Details course={c.data} reload={c.reload} />}
      {tab === 'curriculum' && <Curriculum courseId={courseId} />}
      {tab === 'learners' && <Learners courseId={courseId} />}
      {tab === 'work' && <Submissions courseId={courseId} />}
      {tab === 'announce' && <Announce courseId={courseId} />}
      {tab === 'discussion' && <GlassCard className="p-4"><Discussion courseId={courseId} canModerate /></GlassCard>}
      {tab === 'stats' && <Stats courseId={courseId} />}
    </div>
  );
}

/* ------------------------------ Details ------------------------------ */
function Details({ course, reload }: { course: Course; reload: () => Promise<void> }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ ...course, objectives_text: course.objectives.join('\n') });
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const progs = useAsync(async () => unwrap(await supabase.from('programmes').select('id,name').eq('is_active', true).order('name')) as { id: string; name: string }[], []);
  const canPublish = useAsync(async () => unwrap(await supabase.rpc('can_publish_course', { c: course.id })) === true, [course.id]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from('courses').update({
      title: f.title.trim(), short_description: f.short_description || null, description: f.description || null, category: f.category || null, level: f.level,
      objectives: f.objectives_text.split('\n').map((x) => x.trim()).filter(Boolean), prerequisites: f.prerequisites || null, duration_hours: f.duration_hours, course_type: f.course_type,
      enrolment_mode: f.enrolment_mode, visibility: f.visibility, programme_id: f.programme_id || null, certificate_enabled: f.certificate_enabled, starts_on: f.starts_on || null, ends_on: f.ends_on || null,
      ...(f.status !== course.status ? { status: f.status } : {}),
    }).eq('id', course.id);
    setBusy(false);
    if (error) setMsg({ kind: 'error', text: error.message }); else { setMsg({ kind: 'success', text: 'Saved.' }); await reload(); }
  }
  const statuses = canPublish.data ? ['draft', 'in_review', 'published', 'scheduled', 'archived', 'suspended'] : ['draft', 'in_review'];
  return (
    <GlassCard className="grid gap-3 p-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <TextField label="Title" value={f.title} maxLength={160} onChange={(e) => set('title', e.target.value)} />
      <TextField label="Short description" value={f.short_description ?? ''} maxLength={300} onChange={(e) => set('short_description', e.target.value)} />
      <div><label htmlFor="cd-d" className="mb-1.5 block text-sm font-medium">Full description</label><textarea id="cd-d" className="field min-h-[120px]" maxLength={10000} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
      <div><label htmlFor="cd-o" className="mb-1.5 block text-sm font-medium">Learning objectives (one per line)</label><textarea id="cd-o" className="field min-h-[80px]" value={f.objectives_text} onChange={(e) => set('objectives_text', e.target.value)} /></div>
      <TextField label="Prerequisites" value={f.prerequisites ?? ''} maxLength={1000} onChange={(e) => set('prerequisites', e.target.value)} />
      <div className="grid gap-3 md:grid-cols-3">
        <TextField label="Category" value={f.category ?? ''} onChange={(e) => set('category', e.target.value)} />
        <SelectField label="Level" value={f.level} options={opts(LEVELS)} onChange={(e) => set('level', e.target.value)} />
        <SelectField label="Course type" value={f.course_type} options={opts(TYPES)} onChange={(e) => set('course_type', e.target.value)} />
        <TextField label="Duration (hours)" type="number" min={0} step="0.5" value={f.duration_hours ?? ''} onChange={(e) => set('duration_hours', e.target.value === '' ? null : Number(e.target.value))} />
        <TextField label="Starts" type="date" value={f.starts_on ?? ''} onChange={(e) => set('starts_on', e.target.value)} />
        <TextField label="Ends" type="date" value={f.ends_on ?? ''} onChange={(e) => set('ends_on', e.target.value)} />
        <SelectField label="Joining" value={f.enrolment_mode} options={[{ value: 'open', label: 'Open — join instantly' }, { value: 'request', label: 'Request — teacher approves' }]} onChange={(e) => set('enrolment_mode', e.target.value)} />
        <SelectField label="Who can see it" value={f.visibility} options={[{ value: 'members', label: 'All DAIRA members' }, { value: 'programme', label: 'Programme members only' }]} onChange={(e) => set('visibility', e.target.value)} />
        <SelectField label="Programme" value={f.programme_id ?? ''} placeholder="None" options={(progs.data ?? []).map((p) => ({ value: p.id, label: p.name }))} onChange={(e) => set('programme_id', e.target.value || null)} disabled={profile?.role !== 'admin' && !canPublish.data} />
      </div>
      <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.certificate_enabled} onChange={(e) => set('certificate_enabled', e.target.checked)} />Issue a certificate on completion</label>
      <SelectField label="Status" value={f.status} options={statuses.map((s) => ({ value: s, label: s.replace('_', ' ') }))} onChange={(e) => set('status', e.target.value)}
        error={canPublish.data ? undefined : undefined} />
      {!canPublish.data && <p className="text-xs text-[var(--muted)]">Only an administrator or the programme coordinator can publish. Choose “in review” when you are ready.</p>}
      <div><Button variant="gold" loading={busy} onClick={save} disabled={f.title.trim().length < 3}>Save changes</Button></div>
    </GlassCard>
  );
}

/* ---------------------------- Curriculum ---------------------------- */
type Mod = { id: string; title: string; position: number };
type Les = { id: string; module_id: string; title: string; kind: string; content: string | null; url: string | null; transcript: string | null; live_session_id: string | null; duration_min: number | null; position: number; is_mandatory: boolean; is_published: boolean; is_preview: boolean };

function Curriculum({ courseId }: { courseId: string }) {
  const [msg, setMsg] = useState<Msg>(null); const [modTitle, setModTitle] = useState(''); const [edit, setEdit] = useState<string | null>(null);
  const d = useAsync(async () => {
    const [m, l] = await Promise.all([supabase.from('course_modules').select('id,title,position').eq('course_id', courseId).order('position'), supabase.from('course_lessons').select('id,module_id,title,kind,content,url,transcript,live_session_id,duration_min,position,is_mandatory,is_published,is_preview').eq('course_id', courseId).order('position')]);
    return { mods: unwrap(m) as unknown as Mod[], lessons: unwrap(l) as unknown as Les[] };
  }, [courseId]);
  async function run(p: PromiseLike<{ error: { message: string } | null }>) { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : null); await d.reload(); }
  async function swap<T extends { id: string; position: number }>(table: string, a: T, b: T | undefined) {
    if (!b) return;
    await run(Promise.all([supabase.from(table).update({ position: b.position }).eq('id', a.id), supabase.from(table).update({ position: a.position }).eq('id', b.id)]).then((r) => r.find((x) => x.error) ?? { error: null }));
  }
  const mods = d.data?.mods ?? [];
  return (
    <div className="grid gap-4">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="p-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(supabase.from('course_modules').insert({ course_id: courseId, title: modTitle.trim(), position: (mods[mods.length - 1]?.position ?? 0) + 1 })).then(() => setModTitle('')); }}>
        <TextField className="min-w-[220px] flex-1" label="New module" value={modTitle} onChange={(e) => setModTitle(e.target.value)} required maxLength={160} /><Button type="submit" variant="gold" disabled={!modTitle.trim()}>Add module</Button></form></GlassCard>
      {d.loading && !d.data ? <Skeleton className="h-24" /> : mods.map((m, mi) => {
        const ls = (d.data!.lessons).filter((l) => l.module_id === m.id).sort((a, b) => a.position - b.position);
        return (
          <GlassCard key={m.id} className="grid gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2"><ModuleTitle mod={m} onSave={(t) => run(supabase.from('course_modules').update({ title: t }).eq('id', m.id))} />
              <button className="btn-ghost" aria-label={`Move ${m.title} up`} disabled={mi === 0} onClick={() => swap('course_modules', m, mods[mi - 1])}><ChevronUp className="h-4 w-4" /></button>
              <button className="btn-ghost" aria-label={`Move ${m.title} down`} disabled={mi === mods.length - 1} onClick={() => swap('course_modules', m, mods[mi + 1])}><ChevronDown className="h-4 w-4" /></button>
              <button className="btn-ghost" aria-label={`Delete module ${m.title}`} onClick={async () => { if (await confirmDialog(`Delete “${m.title}” and all its lessons?`, { danger: true })) void run(supabase.from('course_modules').delete().eq('id', m.id)); }}><Trash2 className="h-4 w-4" /></button></div>
            <ul className="grid gap-2">{ls.map((l, li) => (
              <li key={l.id} className="rounded-lg bg-black/5 p-3">
                <div className="flex flex-wrap items-center gap-2"><span className="grow text-sm font-medium">{l.title} <span className="text-xs font-normal text-[var(--muted)]">· {l.kind}{!l.is_published && ' · hidden'}{l.is_preview && ' · free preview'}{!l.is_mandatory && ' · optional'}</span></span>
                  <button className="btn-ghost" aria-label={`Move ${l.title} up`} disabled={li === 0} onClick={() => swap('course_lessons', l, ls[li - 1])}><ChevronUp className="h-4 w-4" /></button>
                  <button className="btn-ghost" aria-label={`Move ${l.title} down`} disabled={li === ls.length - 1} onClick={() => swap('course_lessons', l, ls[li + 1])}><ChevronDown className="h-4 w-4" /></button>
                  <Button variant="ghost" onClick={() => setEdit(edit === l.id ? null : l.id)}>{edit === l.id ? 'Close' : 'Edit'}</Button></div>
                {edit === l.id && <LessonForm lesson={l} onChange={() => d.reload()} onDelete={() => run(supabase.from('course_lessons').delete().eq('id', l.id))} />}
              </li>))}</ul>
            <AddLesson courseId={courseId} moduleId={m.id} next={(ls[ls.length - 1]?.position ?? 0) + 1} onDone={() => d.reload()} />
          </GlassCard>); })}
      {d.data && mods.length === 0 && <EmptyState icon={<ChevronDown className="h-5 w-5" />} title="No modules yet" body="Add a module, then add lessons to it." />}
    </div>
  );
}
function ModuleTitle({ mod, onSave }: { mod: Mod; onSave: (t: string) => void }) {
  const [t, setT] = useState(mod.title);
  return <><label htmlFor={`mt-${mod.id}`} className="sr-only">Module title</label><input id={`mt-${mod.id}`} className="field max-w-sm grow font-semibold" value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { if (t.trim() && t !== mod.title) onSave(t.trim()); }} /></>;
}
function AddLesson({ courseId, moduleId, next, onDone }: { courseId: string; moduleId: string; next: number; onDone: () => void }) {
  const [title, setTitle] = useState(''); const [kind, setKind] = useState('text'); const [err, setErr] = useState('');
  async function add() {
    const { error } = await supabase.from('course_lessons').insert({ course_id: courseId, module_id: moduleId, title: title.trim(), kind, position: next });
    if (error) setErr(error.message); else { setTitle(''); setErr(''); onDone(); }
  }
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
    <TextField className="min-w-[200px] flex-1" label="New lesson" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
    <SelectField label="Type" value={kind} options={KINDS.map((k) => ({ value: k, label: k }))} onChange={(e) => setKind(e.target.value)} />
    <Button type="submit" variant="ghost" disabled={!title.trim()}>Add lesson</Button>{err && <p role="alert" className="w-full text-xs text-[#B3303A]">{err}</p>}</form>;
}

function LessonForm({ lesson, onChange, onDelete }: { lesson: Les; onChange: () => void; onDelete: () => void }) {
  const [f, setF] = useState(lesson); const [msg, setMsg] = useState<Msg>(null);
  const sessions = useAsync(async () => lesson.kind === 'live' ? unwrap(await supabase.from('live_sessions').select('id,title').order('scheduled_at', { ascending: false }).limit(50)) as { id: string; title: string }[] : [], [lesson.id]);
  async function save() {
    const { error } = await supabase.from('course_lessons').update({ title: f.title.trim(), content: f.content || null, url: f.url || null, transcript: f.transcript || null, live_session_id: f.live_session_id || null, duration_min: f.duration_min, is_mandatory: f.is_mandatory, is_published: f.is_published, is_preview: f.is_preview }).eq('id', lesson.id);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); if (!error) onChange();
  }
  const hasUrl = ['video', 'audio', 'pdf', 'presentation', 'link'].includes(lesson.kind);
  return (
    <div className="mt-3 grid gap-3 border-t border-black/10 pt-3">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <TextField label="Lesson title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      {hasUrl && <TextField label="Link (https only)" type="url" value={f.url ?? ''} onChange={(e) => setF({ ...f, url: e.target.value })} hint="Host files on a service you control and paste the share link. DAIRA does not store videos or PDFs." />}
      {lesson.kind === 'live' && <SelectField label="Live class" value={f.live_session_id ?? ''} placeholder="Choose a session" options={(sessions.data ?? []).map((s) => ({ value: s.id, label: s.title }))} onChange={(e) => setF({ ...f, live_session_id: e.target.value || null })} />}
      {!['quiz', 'assignment'].includes(lesson.kind) && <div><label htmlFor={`lc-${lesson.id}`} className="mb-1.5 block text-sm font-medium">Content (plain text)</label><textarea id={`lc-${lesson.id}`} className="field min-h-[140px]" maxLength={50000} value={f.content ?? ''} onChange={(e) => setF({ ...f, content: e.target.value })} /></div>}
      {hasUrl && lesson.kind !== 'link' && <div><label htmlFor={`lt-${lesson.id}`} className="mb-1.5 block text-sm font-medium">Transcript or captions (recommended for accessibility)</label><textarea id={`lt-${lesson.id}`} className="field min-h-[80px]" value={f.transcript ?? ''} onChange={(e) => setF({ ...f, transcript: e.target.value })} /></div>}
      <TextField label="Estimated minutes" type="number" min={0} value={f.duration_min ?? ''} onChange={(e) => setF({ ...f, duration_min: e.target.value === '' ? null : Number(e.target.value) })} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={f.is_published} onChange={(e) => setF({ ...f, is_published: e.target.checked })} />Visible to learners</label>
        <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={f.is_mandatory} onChange={(e) => setF({ ...f, is_mandatory: e.target.checked })} />Required for completion</label>
        <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={f.is_preview} onChange={(e) => setF({ ...f, is_preview: e.target.checked })} />Free preview (anyone signed in can open it)</label></div>
      <div className="flex gap-2"><Button variant="gold" onClick={save}>Save lesson</Button><Button variant="ghost" onClick={async () => { if (await confirmDialog('Delete this lesson?', { danger: true })) onDelete(); }}>Delete</Button></div>
      {lesson.kind === 'quiz' && <QuizBuilder lessonId={lesson.id} />}
      {lesson.kind === 'assignment' && <AssignmentBuilder lessonId={lesson.id} />}
      <Resources lessonId={lesson.id} />
    </div>
  );
}

function Resources({ lessonId }: { lessonId: string }) {
  const [t, setT] = useState(''); const [u, setU] = useState(''); const [err, setErr] = useState('');
  const d = useAsync(async () => unwrap(await supabase.from('lesson_resources').select('id,title,url').eq('lesson_id', lessonId)) as { id: string; title: string; url: string }[], [lessonId]);
  async function add() { const { error } = await supabase.from('lesson_resources').insert({ lesson_id: lessonId, title: t.trim(), url: u.trim() }); setErr(error?.message ?? ''); if (!error) { setT(''); setU(''); await d.reload(); } }
  return <div className="grid gap-2"><h4 className="font-sans text-sm font-semibold">Extra resources</h4>
    <ul className="grid gap-1 text-sm">{(d.data ?? []).map((r) => <li key={r.id} className="flex items-center gap-2"><a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a><button className="text-xs underline" onClick={async () => { await supabase.from('lesson_resources').delete().eq('id', r.id); await d.reload(); }}>Remove</button></li>)}</ul>
    {err && <Banner kind="error">{err}</Banner>}
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}><TextField label="Title" value={t} onChange={(e) => setT(e.target.value)} className="min-w-[160px] flex-1" /><TextField label="https link" type="url" value={u} onChange={(e) => setU(e.target.value)} className="min-w-[200px] flex-1" /><Button type="submit" variant="ghost" disabled={!t.trim() || !u.trim()}>Add</Button></form></div>;
}

/* ------------------------------ Quiz builder ------------------------------ */
type QRow = { id: string; kind: string; prompt: string; points: number; assessment_options: { id: string; text: string; position: number }[]; question_keys: { correct_option_ids: string[]; accepted_answers: string[] } | null };

function QuizBuilder({ lessonId }: { lessonId: string }) {
  const [err, setErr] = useState('');
  const d = useAsync(async () => {
    type A = { id: string; pass_mark: number; max_attempts: number | null; time_limit_min: number | null };
    let a = unwrap(await supabase.from('assessments').select('id,pass_mark,max_attempts,time_limit_min').eq('lesson_id', lessonId).maybeSingle()) as unknown as A | null;
    if (!a) { const r = await supabase.from('assessments').insert({ lesson_id: lessonId }).select('id,pass_mark,max_attempts,time_limit_min').single(); a = unwrap(r) as unknown as A; }
    const q = unwrap(await supabase.from('assessment_questions').select('id,kind,prompt,points,assessment_options(id,text,position),question_keys(correct_option_ids,accepted_answers)').eq('assessment_id', a!.id).order('position')) as unknown as QRow[];
    return { a: a!, q };
  }, [lessonId]);
  const [s, setS] = useState<{ pass: string; max: string; time: string } | null>(null);
  const a = d.data?.a;
  const set = s ?? (a ? { pass: String(a.pass_mark), max: a.max_attempts?.toString() ?? '', time: a.time_limit_min?.toString() ?? '' } : null);
  async function saveSettings() {
    const { error } = await supabase.from('assessments').update({ pass_mark: Number(set!.pass), max_attempts: set!.max ? Number(set!.max) : null, time_limit_min: set!.time ? Number(set!.time) : null }).eq('id', a!.id);
    setErr(error?.message ?? ''); await d.reload();
  }
  return (
    <div className="grid gap-3 rounded-lg border border-black/10 p-3"><h4 className="font-sans text-sm font-semibold">Quiz</h4>
      {err && <Banner kind="error">{err}</Banner>}
      {set && <div className="flex flex-wrap items-end gap-2"><TextField label="Pass mark %" type="number" min={0} max={100} value={set.pass} onChange={(e) => setS({ ...set, pass: e.target.value })} className="w-28" /><TextField label="Max attempts" type="number" min={1} value={set.max} onChange={(e) => setS({ ...set, max: e.target.value })} className="w-28" hint="Blank = unlimited" /><TextField label="Time limit (min)" type="number" min={1} value={set.time} onChange={(e) => setS({ ...set, time: e.target.value })} className="w-32" /><Button variant="ghost" onClick={saveSettings}>Save settings</Button></div>}
      <ol className="grid gap-2 text-sm">{(d.data?.q ?? []).map((q, i) => (
        <li key={q.id} className="rounded-lg bg-black/5 p-2"><div className="flex items-start justify-between gap-2"><p><strong>{i + 1}.</strong> {q.prompt} <span className="text-xs text-[var(--muted)]">({q.kind.replace('_', ' ')}, {q.points} pt)</span></p>
          <button className="text-xs underline" onClick={async () => { await supabase.from('assessment_questions').delete().eq('id', q.id); await d.reload(); }}>Delete</button></div>
          <ul className="ml-4 list-disc">{q.assessment_options.sort((x, y) => x.position - y.position).map((o) => <li key={o.id}>{o.text}{q.question_keys?.correct_option_ids.includes(o.id) && <strong> ✓</strong>}</li>)}</ul>
          {q.kind === 'short_answer' && <p className="ml-4 text-xs">Accepted: {q.question_keys?.accepted_answers.join(' | ') || 'none yet'}</p>}</li>))}</ol>
      {a && <AddQuestion assessmentId={a.id} next={(d.data?.q.length ?? 0) + 1} onDone={() => d.reload()} />}
    </div>
  );
}
function AddQuestion({ assessmentId, next, onDone }: { assessmentId: string; next: number; onDone: () => void }) {
  const [kind, setKind] = useState('single'); const [prompt, setPrompt] = useState(''); const [points, setPoints] = useState('1');
  const [options, setOptions] = useState(['', '']); const [correct, setCorrect] = useState<number[]>([]); const [accepted, setAccepted] = useState(''); const [tf, setTf] = useState(0);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const texts = kind === 'true_false' ? ['True', 'False'] : options.map((o) => o.trim());
  const right = kind === 'true_false' ? [tf] : correct;
  const valid = prompt.trim() && (kind === 'short_answer' ? accepted.trim() : texts.every(Boolean) && texts.length >= 2 && right.length >= 1 && (kind === 'multiple' || right.length === 1));
  async function add() {
    setBusy(true); setErr('');
    const q = await supabase.from('assessment_questions').insert({ assessment_id: assessmentId, kind, prompt: prompt.trim(), points: Number(points) || 1, position: next }).select('id').single();
    if (q.error) { setBusy(false); setErr(q.error.message); return; }
    const qid = (q.data as { id: string }).id; let correctIds: string[] = [];
    if (kind !== 'short_answer') {
      const o = await supabase.from('assessment_options').insert(texts.map((text, i) => ({ question_id: qid, text, position: i + 1 }))).select('id,position');
      if (o.error) { setBusy(false); setErr(o.error.message); await supabase.from('assessment_questions').delete().eq('id', qid); return; }
      const rows = (o.data as { id: string; position: number }[]).sort((a, b) => a.position - b.position);
      correctIds = right.map((i) => rows[i].id);
    }
    const k = await supabase.from('question_keys').insert({ question_id: qid, correct_option_ids: correctIds, accepted_answers: kind === 'short_answer' ? accepted.split('\n').map((x) => x.trim()).filter(Boolean) : [] });
    setBusy(false);
    if (k.error) { setErr(k.error.message); await supabase.from('assessment_questions').delete().eq('id', qid); return; }
    setPrompt(''); setOptions(['', '']); setCorrect([]); setAccepted(''); onDone();
  }
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <h5 className="font-sans text-sm font-semibold">Add a question</h5>{err && <Banner kind="error">{err}</Banner>}
      <div className="flex flex-wrap gap-2"><SelectField label="Type" value={kind} options={[{ value: 'single', label: 'Single choice' }, { value: 'multiple', label: 'Multiple choice' }, { value: 'true_false', label: 'True / false' }, { value: 'short_answer', label: 'Short answer' }]} onChange={(e) => { setKind(e.target.value); setCorrect([]); }} /><TextField label="Points" type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)} className="w-24" /></div>
      <TextField label="Question" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} />
      {kind === 'short_answer' && <div><label htmlFor="acc" className="mb-1.5 block text-sm font-medium">Accepted answers (one per line, not case-sensitive)</label><textarea id="acc" className="field" value={accepted} onChange={(e) => setAccepted(e.target.value)} /></div>}
      {kind === 'true_false' && <fieldset><legend className="mb-1 text-sm font-medium">Correct answer</legend><label className="mr-4 text-sm"><input type="radio" checked={tf === 0} onChange={() => setTf(0)} /> True</label><label className="text-sm"><input type="radio" checked={tf === 1} onChange={() => setTf(1)} /> False</label></fieldset>}
      {(kind === 'single' || kind === 'multiple') && <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Options — tick the correct {kind === 'multiple' ? 'ones' : 'one'}</legend>
        {options.map((o, i) => <div key={i} className="flex items-center gap-2"><input type={kind === 'multiple' ? 'checkbox' : 'radio'} name="correct" aria-label={`Option ${i + 1} is correct`} checked={correct.includes(i)} onChange={() => setCorrect((c) => kind === 'multiple' ? (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]) : [i])} />
          <input className="field" aria-label={`Option ${i + 1} text`} value={o} maxLength={500} onChange={(e) => setOptions((x) => x.map((y, j) => j === i ? e.target.value : y))} /></div>)}
        {options.length < 6 && <div><Button type="button" variant="ghost" onClick={() => setOptions((x) => [...x, ''])}>Add option</Button></div>}</fieldset>}
      <div><Button type="submit" variant="gold" loading={busy} disabled={!valid}>Add question</Button></div>
    </form>
  );
}

function AssignmentBuilder({ lessonId }: { lessonId: string }) {
  const [f, setF] = useState({ instructions: '', max: '100', pass: '50', due: '', rubric: '' }); const [msg, setMsg] = useState<Msg>(null);
  const d = useAsync(async () => {
    const a = unwrap(await supabase.from('assignments').select('id,instructions,max_points,pass_points,due_at,rubric').eq('lesson_id', lessonId).maybeSingle()) as { id: string; instructions: string; max_points: number; pass_points: number; due_at: string | null; rubric: string | null } | null;
    if (a) setF({ instructions: a.instructions, max: String(a.max_points), pass: String(a.pass_points), due: a.due_at ? a.due_at.slice(0, 16) : '', rubric: a.rubric ?? '' });
    return a;
  }, [lessonId]);
  async function save() {
    const row = { lesson_id: lessonId, instructions: f.instructions.trim(), max_points: Number(f.max), pass_points: Number(f.pass), due_at: f.due ? new Date(f.due).toISOString() : null, rubric: f.rubric || null };
    const { error } = d.data ? await supabase.from('assignments').update(row).eq('id', d.data.id) : await supabase.from('assignments').insert(row);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Assignment saved.' }); await d.reload();
  }
  return <div className="grid gap-2 rounded-lg border border-black/10 p-3"><h4 className="font-sans text-sm font-semibold">Assignment</h4>{msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
    <div><label htmlFor={`ai-${lessonId}`} className="mb-1.5 block text-sm font-medium">Instructions</label><textarea id={`ai-${lessonId}`} className="field min-h-[100px]" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></div>
    <div><label htmlFor={`ar-${lessonId}`} className="mb-1.5 block text-sm font-medium">Marking guide (optional)</label><textarea id={`ar-${lessonId}`} className="field" value={f.rubric} onChange={(e) => setF({ ...f, rubric: e.target.value })} /></div>
    <div className="flex flex-wrap gap-2"><TextField label="Max points" type="number" min={1} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} className="w-28" /><TextField label="Pass points" type="number" min={0} value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} className="w-28" /><TextField label="Due (optional)" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></div>
    <div><Button variant="gold" onClick={save} disabled={!f.instructions.trim()}>Save assignment</Button></div></div>;
}

/* ------------------------------ Learners ------------------------------ */
type Learner = { user_id: string; full_name: string; status: string; enrolled_at: string; done: number; total: number };
function Learners({ courseId }: { courseId: string }) {
  const [msg, setMsg] = useState<Msg>(null);
  const d = useAsync(async () => unwrap(await supabase.rpc('course_learners', { c: courseId })) as unknown as Learner[], [courseId]);
  async function run(p: PromiseLike<{ error: { message: string } | null }>) { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : null); await d.reload(); }
  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  const rows = d.data ?? [];
  if (!rows.length) return <EmptyState icon={<Trash2 className="h-5 w-5" />} title="No learners yet" body="People who enrol or request to join will appear here." />;
  return <div className="grid gap-2">{msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
    {rows.map((l) => <GlassCard key={l.user_id} className="flex flex-wrap items-center gap-3 p-3"><div className="grow"><p className="font-medium">{l.full_name}</p><p className="text-xs text-[var(--muted)]">{l.status} · joined {fmtDate(l.enrolled_at)} · {l.done}/{l.total} lessons</p></div>
      {l.status === 'pending' && <><Button variant="gold" onClick={() => run(supabase.rpc('review_enrolment', { c: courseId, u: l.user_id, approve: true }))}>Approve</Button><Button variant="ghost" onClick={() => run(supabase.rpc('review_enrolment', { c: courseId, u: l.user_id, approve: false }))}>Decline</Button></>}
      {(l.status === 'enrolled' || l.status === 'completed') && <Button variant="ghost" onClick={() => run(supabase.rpc('set_enrolment_status', { c: courseId, u: l.user_id, new_status: 'suspended' }))}>Suspend</Button>}
      {l.status === 'suspended' && <Button variant="ghost" onClick={() => run(supabase.rpc('set_enrolment_status', { c: courseId, u: l.user_id, new_status: 'enrolled' }))}>Reinstate</Button>}</GlassCard>)}</div>;
}

/* ----------------------------- Submissions ----------------------------- */
type Sub = { id: string; learner_name: string; lesson_title: string; body: string | null; link_url: string | null; status: string; points: number | null; max_points: number; feedback: string | null; version: number; submitted_at: string };
function Submissions({ courseId }: { courseId: string }) {
  const [msg, setMsg] = useState<Msg>(null); const [open, setOpen] = useState<string | null>(null); const [pts, setPts] = useState(''); const [fb, setFb] = useState('');
  const d = useAsync(async () => unwrap(await supabase.rpc('course_submissions', { c: courseId })) as unknown as Sub[], [courseId]);
  async function grade(s: Sub, revision: boolean) {
    const { error } = await supabase.rpc('grade_assignment', { sub: s.id, p_points: revision ? null : Number(pts), p_feedback: fb, revision });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: revision ? 'Revision requested.' : 'Graded.' }); if (!error) { setOpen(null); await d.reload(); }
  }
  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  if (!(d.data ?? []).length) return <EmptyState icon={<Trash2 className="h-5 w-5" />} title="No submissions yet" body="Assignment work will appear here for grading." />;
  return <div className="grid gap-2">{msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
    {d.data!.map((s) => <GlassCard key={s.id} className="grid gap-2 p-4"><p className="font-medium">{s.learner_name} — {s.lesson_title}</p><p className="text-xs text-[var(--muted)]">{s.status.replace('_', ' ')} · version {s.version} · {fmtDate(s.submitted_at)}{s.points != null && ` · ${s.points}/${s.max_points}`}</p>
      {s.body && <Rich text={s.body} className="text-sm" />}{s.link_url && <a className="text-sm underline" href={s.link_url} target="_blank" rel="noopener noreferrer">Linked work</a>}
      {s.status !== 'graded' && (open === s.id ? <div className="grid gap-2"><TextField label={`Points (0–${s.max_points})`} type="number" min={0} max={s.max_points} value={pts} onChange={(e) => setPts(e.target.value)} className="w-40" />
        <div><label htmlFor={`fb-${s.id}`} className="mb-1.5 block text-sm font-medium">Feedback</label><textarea id={`fb-${s.id}`} className="field" value={fb} onChange={(e) => setFb(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2"><Button variant="gold" disabled={pts === ''} onClick={() => grade(s, false)}>Save grade</Button><Button variant="ghost" disabled={!fb.trim()} onClick={() => grade(s, true)}>Ask for revision</Button><Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button></div></div>
        : <div><Button variant="ghost" onClick={() => { setOpen(s.id); setPts(''); setFb(s.feedback ?? ''); }}>Grade</Button></div>)}
      {s.status === 'graded' && s.feedback && <p className="text-sm">Feedback: {s.feedback}</p>}</GlassCard>)}</div>;
}

/* ------------------------------ Announce + stats ------------------------------ */
function Announce({ courseId }: { courseId: string }) {
  const [t, setT] = useState(''); const [b, setB] = useState(''); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  async function send() { setBusy(true); const { error } = await supabase.rpc('post_course_announcement', { c: courseId, p_title: t.trim(), p_body: b.trim() }); setBusy(false); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Sent to every enrolled learner.' }); if (!error) { setT(''); setB(''); } }
  return <GlassCard className="grid gap-3 p-5">{msg && <Banner kind={msg.kind}>{msg.text}</Banner>}<TextField label="Title" value={t} onChange={(e) => setT(e.target.value)} maxLength={160} />
    <div><label htmlFor="ab" className="mb-1.5 block text-sm font-medium">Message</label><textarea id="ab" className="field min-h-[100px]" value={b} onChange={(e) => setB(e.target.value)} maxLength={3000} /></div>
    <div><Button variant="gold" loading={busy} disabled={!t.trim() || !b.trim()} onClick={send}>Post and notify learners</Button></div></GlassCard>;
}

type Stats = { enrolled: number; completed: number; pending: number; completion_rate: number | null; lessons: { id: string; title: string; completed: number }[]; avg_quiz_pct: number | null; submissions: number; graded: number; avg_rating: number | null; ratings: number };
function Stats({ courseId }: { courseId: string }) {
  const d = useAsync(async () => unwrap(await supabase.rpc('course_stats', { c: courseId })) as unknown as Stats, [courseId]);
  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  if (d.error) return <Banner kind="error">{d.error}</Banner>;
  const s = d.data!;
  const tile = (label: string, v: string | number) => <GlassCard key={label} className="p-4"><p className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</p><p className="text-2xl font-semibold">{v}</p></GlassCard>;
  return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[tile('Enrolled', s.enrolled), tile('Completed', s.completed), tile('Completion rate', s.completion_rate == null ? '—' : `${s.completion_rate}%`), tile('Waiting for approval', s.pending), tile('Average quiz score', s.avg_quiz_pct == null ? '—' : `${s.avg_quiz_pct}%`), tile('Assignments graded', `${s.graded}/${s.submissions}`), tile('Average rating', s.avg_rating == null ? '—' : `${s.avg_rating} (${s.ratings})`)]}</div>
    <GlassCard className="p-4"><h2 className="mb-2 font-sans text-sm font-semibold">Completions per lesson</h2><ul className="grid gap-2">{s.lessons.map((l) => <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm"><div><p>{l.title}</p><div className="mt-1 h-2 rounded-full bg-black/10"><div className="h-full rounded-full bg-forest" style={{ width: `${s.enrolled ? Math.min(100, (l.completed / s.enrolled) * 100) : 0}%` }} /></div></div><span className="text-xs text-[var(--muted)]">{l.completed}</span></li>)}</ul></GlassCard></div>;
}
