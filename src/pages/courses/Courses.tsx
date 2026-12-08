import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BookOpen, Route as RouteIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

export type Course = { id: string; title: string; short_description: string | null; category: string | null; level: string; duration_hours: number | null; course_type: string; enrolment_mode: string; certificate_enabled: boolean; programme_id: string | null };
type Mine = { course_id: string; title: string; enrol_status: string; done: number; total: number; completed_at: string | null; certificate_no: string | null };
type Path = { id: string; title: string; description: string | null; learning_path_courses: { position: number; course_id: string }[] };

export const LEVELS: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
export const TYPES: Record<string, string> = { self_paced: 'Self-paced', instructor_led: 'Instructor-led', cohort: 'Cohort', mentor_led: 'Mentor-led', live_workshop: 'Live workshop', blended: 'Blended', institutional: 'Institutional' };

export default function Courses() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<'catalog' | 'mine' | 'paths'>('catalog');
  const [q, setQ] = useState('');
  const [level, setLevel] = useState('');
  const d = useAsync(async () => {
    const [c, m, p] = await Promise.all([
      supabase.from('courses').select('id,title,short_description,category,level,duration_hours,course_type,enrolment_mode,certificate_enabled,programme_id').eq('status', 'published').order('title'),
      supabase.rpc('my_courses'),
      supabase.from('learning_paths').select('id,title,description,learning_path_courses(position,course_id)').eq('is_published', true).order('title')]);
    return { courses: unwrap(c) as unknown as Course[], mine: unwrap(m) as unknown as Mine[], paths: unwrap(p) as unknown as Path[] };
  }, [profile?.id]);

  const term = q.trim().toLowerCase();
  const list = (d.data?.courses ?? []).filter((c) => (!level || c.level === level) && (!term || `${c.title} ${c.short_description ?? ''} ${c.category ?? ''}`.toLowerCase().includes(term)));
  const mineIds = new Set((d.data?.mine ?? []).map((m) => m.course_id));
  const title = (id: string) => d.data?.courses.find((c) => c.id === id)?.title ?? 'Course';

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Courses</h1><p className="text-sm text-[var(--muted)]">Structured learning with lessons, quizzes, assignments and verifiable certificates.</p></div>
        <div className="glass-solid flex rounded-xl p-1" role="tablist" aria-label="Course views">
          {([['catalog', 'Catalog'], ['mine', 'My learning'], ['paths', 'Learning paths']] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{l}</button>)}
        </div>
      </div>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-40" /> : <>
        {tab === 'catalog' && <>
          <div className="flex flex-wrap gap-3">
            <div className="min-w-[220px] flex-1"><label htmlFor="cq" className="sr-only">Search courses</label><input id="cq" className="field" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div><label htmlFor="cl" className="sr-only">Level</label><select id="cl" className="field" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All levels</option>{Object.entries(LEVELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          </div>
          {list.length === 0 ? <EmptyState icon={<BookOpen className="h-5 w-5" />} title={d.data?.courses.length ? 'No course matches your search' : 'No courses are published yet'} body={d.data?.courses.length ? 'Try a different word or level.' : 'Published courses will appear here.'} />
            : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((c) => (
              <GlassCard key={c.id} className="grid content-start gap-2 p-5">
                {c.category && <p className="text-xs font-semibold uppercase tracking-wide text-forest">{c.category}</p>}
                <h2 className="font-sans text-lg font-semibold"><Link to={`/app/courses/${c.id}`} className="hover:underline">{c.title}</Link></h2>
                {c.short_description && <p className="text-sm text-[var(--muted)]">{c.short_description}</p>}
                <p className="text-xs text-[var(--muted)]">{[LEVELS[c.level], TYPES[c.course_type], c.duration_hours != null && `${c.duration_hours} h`, c.enrolment_mode === 'request' && 'Approval required', c.certificate_enabled && 'Certificate'].filter(Boolean).join(' · ')}</p>
                {mineIds.has(c.id) && <p className="text-xs font-semibold text-forest">You are on this course</p>}
              </GlassCard>))}</div>}
        </>}
        {tab === 'mine' && ((d.data?.mine.length ?? 0) === 0 ? <EmptyState icon={<BookOpen className="h-5 w-5" />} title="You have not joined a course yet" body="Browse the catalog and enrol in a course to start learning." />
          : <div className="grid gap-3 md:grid-cols-2">{d.data!.mine.map((m) => {
            const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
            return (
              <GlassCard key={m.course_id} className="grid gap-2 p-5">
                <h2 className="font-sans text-lg font-semibold"><Link to={`/app/courses/${m.course_id}`} className="hover:underline">{m.title}</Link></h2>
                <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{m.enrol_status === 'pending' ? 'Waiting for approval' : m.enrol_status}</p>
                {m.enrol_status !== 'pending' && <><div className="h-2 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-label={`${m.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div className="h-full bg-forest" style={{ width: `${pct}%` }} /></div>
                  <p className="text-xs text-[var(--muted)]">{m.done} of {m.total} lessons · {pct}%</p></>}
                {m.certificate_no && <p className="flex items-center gap-1.5 text-sm font-medium text-forest"><Award className="h-4 w-4" aria-hidden />Certificate {m.certificate_no}</p>}
              </GlassCard>); })}</div>)}
        {tab === 'paths' && ((d.data?.paths.length ?? 0) === 0 ? <EmptyState icon={<RouteIcon className="h-5 w-5" />} title="No learning paths yet" body="Paths group courses into a recommended order." />
          : <div className="grid gap-3 md:grid-cols-2">{d.data!.paths.map((p) => (
            <GlassCard key={p.id} className="grid gap-2 p-5"><h2 className="font-sans text-lg font-semibold">{p.title}</h2>{p.description && <p className="text-sm text-[var(--muted)]">{p.description}</p>}
              <ol className="grid list-decimal gap-1 pl-5 text-sm">{[...p.learning_path_courses].sort((a, b) => a.position - b.position).map((x) => <li key={x.course_id}><Link className="underline" to={`/app/courses/${x.course_id}`}>{title(x.course_id)}</Link></li>)}</ol></GlassCard>))}</div>)}
      </>}
    </div>
  );
}
