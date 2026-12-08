import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { GraduationCap, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, hasStaffRole } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import CourseEditor from './CourseEditor';

type Row = { id: string; title: string; status: string; course_type: string };

/** Teaching area: staff and approved mentors. Server-side RLS decides what each person may change. */
export default function Teach() {
  const { id } = useParams();
  if (id) return <CourseEditor courseId={id} />;
  return <TeachList />;
}

function TeachList() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [title, setTitle] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const allowed = hasStaffRole(profile) || profile?.mentor_approved;
  const admin = profile?.role === 'admin';
  const d = useAsync(async () => {
    if (admin) return unwrap(await supabase.from('courses').select('id,title,status,course_type').order('created_at', { ascending: false })) as unknown as Row[];
    const mine = unwrap(await supabase.from('course_instructors').select('course_id').eq('user_id', profile!.id)) as { course_id: string }[];
    if (!mine.length) return [] as Row[];
    return unwrap(await supabase.from('courses').select('id,title,status,course_type').in('id', mine.map((x) => x.course_id)).order('created_at', { ascending: false })) as unknown as Row[];
  }, [profile?.id]);

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await supabase.from('courses').insert({ title: title.trim(), created_by: profile!.id }).select('id').single();
    setBusy(false);
    if (error) setErr(error.message); else nav(`/app/teach/${(data as { id: string }).id}`);
  }

  if (!allowed) return <div className="grid gap-5"><h1 className="text-3xl">Teach</h1><EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Teaching is for staff and approved mentors" body="Become a DAIRA mentor to create courses." action={<Link className="btn-ghost" to="/app/mentoring">Mentor hub</Link>} /></div>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div><h1 className="text-3xl">Teach</h1><p className="text-sm text-[var(--muted)]">Create and run courses. New courses start as drafts; an administrator or the programme coordinator publishes them.</p></div>
      {err && <Banner kind="error">{err}</Banner>}
      <GlassCard className="p-4"><form onSubmit={create} className="flex flex-wrap items-end gap-3"><TextField className="min-w-[240px] flex-1" label="New course title" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={160} required /><Button type="submit" variant="gold" loading={busy} disabled={title.trim().length < 3}><Plus className="h-4 w-4" aria-hidden />Create course</Button></form></GlassCard>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-24" /> : (d.data ?? []).length === 0 ? <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="You are not teaching any course yet" body="Create one above." />
        : <div className="grid gap-3 md:grid-cols-2">{d.data!.map((c) => <GlassCard key={c.id} className="flex items-center justify-between gap-3 p-4"><div><h2 className="font-sans text-base font-semibold"><Link className="hover:underline" to={`/app/teach/${c.id}`}>{c.title}</Link></h2><p className="text-xs uppercase tracking-wide text-[var(--muted)]">{c.status.replace('_', ' ')}</p></div><Link className="btn-ghost" to={`/app/teach/${c.id}`}>Open</Link></GlassCard>)}</div>}
      {admin && <PathsAdmin />}
    </div>
  );
}

type Path = { id: string; title: string; is_published: boolean; learning_path_courses: { course_id: string; position: number }[] };
function PathsAdmin() {
  const [title, setTitle] = useState(''); const [err, setErr] = useState('');
  const d = useAsync(async () => {
    const [p, c] = await Promise.all([supabase.from('learning_paths').select('id,title,is_published,learning_path_courses(course_id,position)').order('created_at', { ascending: false }), supabase.from('courses').select('id,title').eq('status', 'published').order('title')]);
    return { paths: unwrap(p) as unknown as Path[], courses: unwrap(c) as { id: string; title: string }[] };
  }, []);
  async function run(p: PromiseLike<{ error: { message: string } | null }>) { const { error } = await p; setErr(error?.message ?? ''); await d.reload(); }
  return (
    <section aria-labelledby="lp" className="grid gap-3"><h2 id="lp" className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Learning paths (administrators)</h2>
      {err && <Banner kind="error">{err}</Banner>}
      <GlassCard className="p-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(supabase.from('learning_paths').insert({ title: title.trim() })).then(() => setTitle('')); }}>
        <TextField className="min-w-[240px] flex-1" label="New learning path" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} required /><Button type="submit" variant="ghost" disabled={title.trim().length < 3}>Add path</Button></form></GlassCard>
      {(d.data?.paths ?? []).map((p) => {
        const inPath = new Set(p.learning_path_courses.map((x) => x.course_id));
        return <GlassCard key={p.id} className="grid gap-2 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-sans font-semibold">{p.title}</h3>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.is_published} onChange={(e) => run(supabase.from('learning_paths').update({ is_published: e.target.checked }).eq('id', p.id))} />Published</label></div>
          <ul className="grid gap-1 text-sm">{d.data!.courses.map((c) => <li key={c.id}><label className="flex min-h-[36px] items-center gap-2"><input type="checkbox" checked={inPath.has(c.id)}
            onChange={(e) => run(e.target.checked ? supabase.from('learning_path_courses').insert({ path_id: p.id, course_id: c.id, position: inPath.size + 1 }) : supabase.from('learning_path_courses').delete().eq('path_id', p.id).eq('course_id', c.id))} />{c.title}</label></li>)}</ul></GlassCard>; })}
    </section>
  );
}
