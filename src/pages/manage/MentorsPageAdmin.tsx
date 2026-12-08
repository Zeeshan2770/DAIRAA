import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { Eye, EyeOff, ImagePlus, Pencil, Star, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import { MentorCard, type PublicMentor } from '@/pages/public/Mentors';

type Row = PublicMentor & { consent_confirmed: boolean; is_published: boolean; sort_order: number; mentor_user_id: string | null };
type Form = { id: string | null; full_name: string; headline: string; bio: string; expertise: string; languages: string; profile_url: string; photo_alt: string; sort_order: string; is_featured: boolean; consent: boolean; photo_path: string | null };
const blank: Form = { id: null, full_name: '', headline: '', bio: '', expertise: '', languages: '', profile_url: '', photo_alt: '', sort_order: '100', is_featured: false, consent: false, photo_path: null };
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';
const slugify = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function MentorsPageAdmin() {
  const d = useAsync(async () => unwrap(await supabase.from('public_mentors').select('*').order('sort_order').order('full_name')) as Row[], []);
  const [f, setF] = useState<Form | null>(null); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const edit = (r: Row) => { setMsg(null); setFile(null); setF({ id: r.id, full_name: r.full_name, headline: r.headline, bio: r.bio, expertise: r.expertise.join(', '), languages: r.languages.join(', '), profile_url: r.profile_url ?? '', photo_alt: r.photo_alt ?? '', sort_order: String(r.sort_order), is_featured: r.is_featured, consent: r.consent_confirmed, photo_path: r.photo_path }); };

  async function save() {
    if (!f) return; setBusy(true); setMsg(null);
    try {
      if (file && (file.size > 2 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))) throw new Error('Use a PNG, JPEG or WebP photo under 2 MB.');
      const rec = { full_name: f.full_name.trim(), headline: f.headline.trim(), bio: f.bio.trim(), expertise: list(f.expertise), languages: list(f.languages), profile_url: f.profile_url.trim() || null, photo_alt: f.photo_alt.trim() || null, sort_order: Number(f.sort_order) || 100, is_featured: f.is_featured, consent_confirmed: f.consent };
      let id = f.id;
      if (id) { const { error } = await supabase.from('public_mentors').update(rec).eq('id', id); if (error) throw error; }
      else { const { data, error } = await supabase.from('public_mentors').insert({ ...rec, slug: `${slugify(rec.full_name)}-${Math.random().toString(36).slice(2, 6)}` }).select('id').single(); if (error) throw error; id = (data as { id: string }).id; }
      if (file) {
        const path = `${id}/${Date.now()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
        const up = await supabase.storage.from('mentor-photos').upload(path, file, { contentType: file.type }); if (up.error) throw up.error;
        const { error } = await supabase.from('public_mentors').update({ photo_path: path }).eq('id', id); if (error) throw error;
        if (f.photo_path) await supabase.storage.from('mentor-photos').remove([f.photo_path]);
      }
      setF(null); setFile(null); setMsg({ kind: 'success', text: 'Saved. It stays hidden until you publish it.' }); await d.reload();
    } catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }
  async function patch(r: Row, p: Partial<Row>, ok: string) { setMsg(null); const { error } = await supabase.from('public_mentors').update(p).eq('id', r.id); if (error) setMsg({ kind: 'error', text: err(error) }); else { setMsg({ kind: 'success', text: ok }); await d.reload(); } }
  async function del(r: Row) {
    if (!await confirmDialog(`Delete ${r.full_name} from the website? This cannot be undone.`)) return;
    const { error } = await supabase.from('public_mentors').delete().eq('id', r.id);
    if (error) return setMsg({ kind: 'error', text: err(error) });
    if (r.photo_path) await supabase.storage.from('mentor-photos').remove([r.photo_path]);
    setMsg({ kind: 'success', text: 'Deleted.' }); await d.reload();
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-2xl text-sm text-[var(--muted)]">Mentors shown to visitors on the homepage and the Our mentors page. Only published profiles are public. Publish only with the mentor&rsquo;s agreement to a public listing of their name, photo and text.</p><Button onClick={() => { setMsg(null); setFile(null); setF({ ...blank }); }}><ImagePlus className="h-4 w-4" aria-hidden /> Add mentor</Button></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
      {f && <GlassCard className="grid gap-3 p-4" role="form" aria-label="Mentor profile">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Full name" value={f.full_name} maxLength={120} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <TextField label="Headline" value={f.headline} maxLength={160} onChange={(e) => setF({ ...f, headline: e.target.value })} hint="For example: Software engineer, scholarship coach" />
          <TextField label="Expertise" value={f.expertise} onChange={(e) => setF({ ...f, expertise: e.target.value })} hint="Comma separated, up to 12" />
          <TextField label="Languages" value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} hint="Comma separated" />
          <TextField label="Profile link (optional)" value={f.profile_url} onChange={(e) => setF({ ...f, profile_url: e.target.value })} hint="Must start with https://" />
          <TextField label="Display order" type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} hint="Lower numbers appear first" />
        </div>
        <div><label htmlFor="mbio" className="mb-1 block text-sm font-medium">About the mentor <span className="font-normal text-[var(--muted)]">({f.bio.length}/1500)</span></label><textarea id="mbio" className="field min-h-[110px]" maxLength={1500} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="mphoto" className="mb-1 block text-sm font-medium">Photo (PNG, JPEG or WebP, up to 2 MB)</label><input id="mphoto" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />{f.photo_path && !file && <p className="mt-1 text-xs text-[var(--muted)]">A photo is already uploaded. Choose a file to replace it.</p>}</div>
          <TextField label="Photo description (for screen readers)" value={f.photo_alt} maxLength={200} onChange={(e) => setF({ ...f, photo_alt: e.target.value })} hint="Leave blank to use the name" />
        </div>
        <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I confirm this mentor agreed to a public listing of their name, photo and the text above. Required to publish. Never list anyone under 18.</label>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={f.is_featured} onChange={(e) => setF({ ...f, is_featured: e.target.checked })} /> Feature on the homepage</label>
        <div className="flex gap-2"><Button loading={busy} onClick={save} disabled={f.full_name.trim().length < 2}>Save</Button><Button variant="ghost" onClick={() => setF(null)}>Cancel</Button></div>
      </GlassCard>}
      {d.loading ? <Skeleton className="h-40" /> : !d.data?.length ? <EmptyState icon={<ImagePlus className="h-6 w-6" />} title="No mentors added yet" body="Add a mentor, upload a photo and publish when you have their agreement." />
        : <ul className="grid gap-4 lg:grid-cols-2">{d.data.map((r) => (
          <li key={r.id} className="grid gap-2"><MentorCard m={r} level={2} />
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className={r.is_published ? 'font-medium text-[#0f7a4f]' : 'text-[var(--muted)]'}>{r.is_published ? 'Published' : 'Draft (not public)'}</span>
              <Button variant="ghost" onClick={() => patch(r, { is_published: !r.is_published }, r.is_published ? 'Hidden from the website.' : 'Published.')}>{r.is_published ? <><EyeOff className="h-4 w-4" aria-hidden /> Unpublish</> : <><Eye className="h-4 w-4" aria-hidden /> Publish</>}</Button>
              <Button variant="ghost" onClick={() => patch(r, { is_featured: !r.is_featured }, r.is_featured ? 'Removed from featured.' : 'Featured.')}><Star className="h-4 w-4" aria-hidden /> {r.is_featured ? 'Unfeature' : 'Feature'}</Button>
              <Button variant="ghost" onClick={() => edit(r)}><Pencil className="h-4 w-4" aria-hidden /> Edit</Button>
              <Button variant="ghost" onClick={() => del(r)}><Trash2 className="h-4 w-4" aria-hidden /> Delete</Button></div></li>))}</ul>}
    </div>
  );
}
