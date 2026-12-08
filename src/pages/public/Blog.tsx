import { Link, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { Skeleton } from '@/ui/primitives';
import { PublicShell } from './PublicPages';
import { RichText, Toc } from '@/ui/RichText';
import { readingMinutes } from '@/lib/mdlite.mjs';

type Post = { slug: string; title: string; excerpt: string | null; body: string; cover_url: string | null; tags: string[]; author_name: string; published_at: string | null; seo_title: string | null; seo_description: string | null };

/** Safe markdown subset (see src/lib/mdlite.mjs). Nothing is ever interpreted as HTML. */
export function PostBody({ text }: { text: string }) { return <RichText text={text} variant="article" />; }

export function BlogList() {
  useSeo({ path: '/blog', title: 'Blog — DAIRA', description: 'News, guidance and stories from the DAIRA community.' });
  const d = useAsync(async () => unwrap(await supabase.from('blog_posts').select('slug,title,excerpt,author_name,published_at,tags').eq('status', 'published').order('published_at', { ascending: false }).limit(50)) as unknown as Post[], []);
  return (
    <PublicShell path="/blog">
      <h1 className="t-page">Blog</h1>
      <p className="mt-3 text-[var(--muted)]">News, guidance and stories from the DAIRA community.</p>
      {d.loading && !d.data ? <Skeleton className="mt-8 h-24" /> : d.error ? <p role="alert" className="mt-8">We could not load the posts. Please try again.</p> : (d.data ?? []).length === 0 ? <p className="mt-8 text-[var(--muted)]">No posts have been published yet.</p> : (
        <ul className="mt-8 grid gap-4">{d.data!.map((p) => <li key={p.slug}><Link to={`/blog/${p.slug}`} className="glass block rounded-glass p-5 hover:border-gold"><h2 className="text-2xl">{p.title}</h2>{p.excerpt && <p className="mt-1 text-[var(--muted)]">{p.excerpt}</p>}<p className="mt-2 text-xs text-[var(--muted)]">{p.author_name}{p.published_at ? ` · ${fmtDate(p.published_at)}` : ''}</p></Link></li>)}</ul>)}
    </PublicShell>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const d = useAsync(async () => unwrap(await supabase.from('blog_posts').select('slug,title,excerpt,body,cover_url,tags,author_name,published_at,seo_title,seo_description').eq('slug', slug!).eq('status', 'published').maybeSingle()) as unknown as Post | null, [slug]);
  const p = d.data;
  useSeo({ path: `/blog/${slug}`, title: p ? (p.seo_title || `${p.title} — DAIRA`) : 'Blog — DAIRA', description: p ? (p.seo_description || p.excerpt || '') : '', noindex: !p && !d.loading });
  return (
    <PublicShell path="/blog">
      {d.loading && !p ? <Skeleton className="h-40" /> : !p ? <div><h1 className="text-3xl">We could not find that post</h1><p className="mt-3"><Link to="/blog" className="underline">Back to the blog</Link></p></div> : (
        <article>
          <nav aria-label="Breadcrumb" className="text-sm"><ol className="flex flex-wrap gap-1"><li><Link to="/" className="underline">Home</Link> /</li><li><Link to="/blog" className="underline">Blog</Link> /</li><li aria-current="page">{p.title}</li></ol></nav>
          <h1 className="mt-3 t-page">{p.title}</h1>
          {p.excerpt && <p className="mt-3 text-lg text-[var(--muted)]">{p.excerpt}</p>}
          <p className="mt-2 text-sm text-[var(--muted)]">{p.author_name ? `${p.author_name} · ` : ''}{p.published_at ? `${fmtDate(p.published_at)} · ` : ''}{readingMinutes(p.body)} min read</p>
          {p.cover_url && <img src={p.cover_url} alt="" className="mt-6 w-full rounded-glass" loading="lazy" referrerPolicy="no-referrer" />}
          <div className="mt-6 grid gap-6"><Toc text={p.body} /><PostBody text={p.body} /></div>
        </article>)}
    </PublicShell>
  );
}
