import { useState } from 'react';
import { BookOpen, CheckCircle2, Circle, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logActivity, unwrap, useAsync } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { Banner, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

type Res = { id: string; programme_id: string | null; title: string; description: string | null; kind: string; url: string; programmes: { name: string } | null };
const KINDS = ['all', 'article', 'video', 'document', 'course', 'tool'];

export default function LearningHub() {
  const { profile } = useAuth();
  const [kind, setKind] = useState('all');
  const [err, setErr] = useState('');
  const data = useAsync(async () => {
    const [r, p] = await Promise.all([
      supabase.from('learning_resources').select('id,programme_id,title,description,kind,url,programmes(name)').eq('is_published', true).order('created_at', { ascending: false }).limit(200),
      supabase.from('learning_progress').select('resource_id').eq('user_id', profile!.id),
    ]);
    return { res: unwrap(r) as unknown as Res[], done: new Set((unwrap(p) as { resource_id: string }[]).map((x) => x.resource_id)) };
  }, [profile?.id]);

  async function toggle(r: Res, isDone: boolean) {
    setErr('');
    const { error } = isDone
      ? await supabase.from('learning_progress').delete().eq('user_id', profile!.id).eq('resource_id', r.id)
      : await supabase.from('learning_progress').insert({ user_id: profile!.id, resource_id: r.id });
    if (error) return setErr('Could not update your progress. Please try again.');
    if (!isDone) void logActivity('completed_resource', 'learning_resource', r.id);
    await data.reload();
  }

  const all = data.data?.res ?? [];
  const shown = all.filter((r) => kind === 'all' || r.kind === kind);
  const doneCount = all.filter((r) => data.data?.done.has(r.id)).length;
  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;

  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Learning Hub</h1><p className="text-sm text-[var(--muted)]">Resources from your programmes and open to every DAIRA member.</p></div>
      {all.length > 0 && (
        <GlassCard className="flex items-center gap-4 p-4">
          <span className="font-display text-3xl text-forest">{pct}%</span>
          <div className="flex-1"><div className="h-2.5 overflow-hidden rounded-full bg-sage" role="progressbar" aria-label="Learning progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-gold" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1.5 text-xs text-[var(--muted)]">{doneCount} of {all.length} resources completed</p></div>
        </GlassCard>)}
      <div className="flex flex-wrap gap-2">{KINDS.map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('min-h-[40px] rounded-full border px-3.5 text-sm capitalize', kind === k ? 'border-forest bg-forest text-ivory' : 'glass-solid')}>{k}</button>)}</div>
      {(data.error || err) && <Banner kind="error">{data.error || err}</Banner>}
      {data.loading && !data.data ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
        : shown.length === 0 ? <EmptyState icon={<BookOpen className="h-5 w-5" />} title="No resources yet" body="Learning materials added for your programmes will appear here." />
        : <div className="grid gap-3 md:grid-cols-2">{shown.map((r) => {
          const isDone = data.data!.done.has(r.id); const link = validateExternalLink(r.url);
          return (
            <GlassCard key={r.id} className="flex flex-col gap-2 p-5">
              <div className="flex items-start justify-between gap-3">
                <div><span className="text-xs font-semibold uppercase tracking-wide text-gold-dark">{r.kind}{r.programmes ? ` · ${r.programmes.name}` : ' · Open to all'}</span><h2 className="font-sans text-lg font-semibold leading-snug">{r.title}</h2></div>
                <button onClick={() => toggle(r, isDone)} aria-pressed={isDone} aria-label={isDone ? `Mark “${r.title}” as not completed` : `Mark “${r.title}” as completed`} className="shrink-0 rounded-lg p-2 hover:bg-black/5">
                  {isDone ? <CheckCircle2 className="h-6 w-6 text-forest" /> : <Circle className="h-6 w-6 text-[var(--muted)]" />}</button>
              </div>
              {r.description && <p className="line-clamp-3 text-sm text-[var(--muted)]">{r.description}</p>}
              {link.ok && <a href={link.url} target="_blank" rel="noopener noreferrer" className="mt-auto flex w-fit items-center gap-1 pt-2 text-sm font-semibold text-forest hover:underline">Open resource <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
            </GlassCard>);
        })}</div>}
    </div>
  );
}
