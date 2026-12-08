import type { ReactNode } from 'react';
import { parseBlocks, parseInline, tocOf, type Block } from '@/lib/mdlite.mjs';

/** Renders the safe markdown subset as real elements. No HTML from the source is ever interpreted. */
export function Inline({ text }: { text: string }) {
  return <>{parseInline(text).map((x, i): ReactNode => x.t === 'b' ? <strong key={i}>{x.v}</strong> : x.t === 'code' ? <code key={i} className="rounded bg-black/[.07] px-1 py-0.5 text-[.92em]">{x.v}</code> : x.t === 'i' ? <em key={i}>{x.v}</em>
    : x.t === 'a' ? <a key={i} href={x.href} target="_blank" rel="noopener noreferrer" className="break-words underline">{x.v}<span className="sr-only"> (opens in a new tab)</span></a> : x.v)}</>;
}

export function RichText({ text, blocks, variant = 'ui' }: { text?: string; blocks?: Block[]; variant?: 'ui' | 'article' | 'compact' }) {
  const bs = blocks ?? parseBlocks(text ?? ''); const toc = tocOf(bs); let h2 = 0;
  return <div className={variant === 'article' ? 'prose-reading [overflow-wrap:anywhere]' : variant === 'compact' ? 'grid gap-2 [overflow-wrap:anywhere]' : 'grid gap-4 [overflow-wrap:anywhere]'}>{bs.map((b, i) => {
    if (b.k === 'h') {
      const cls = variant === 'article' ? 'scroll-mt-24' : variant === 'compact' ? (b.level === 2 ? 'mt-1 text-lg font-semibold' : b.level === 3 ? 'text-base font-semibold' : 'text-sm font-semibold') : b.level === 2 ? 'mt-6 scroll-mt-24 text-2xl' : b.level === 3 ? 'mt-3 scroll-mt-24 text-xl' : 'mt-2 scroll-mt-24 text-lg font-semibold';
      const id = b.level === 2 ? toc[h2++]?.id : undefined; const C = (`h${b.level}`) as 'h2' | 'h3' | 'h4';
      return <C key={i} id={id} className={cls}><Inline text={b.text} /></C>;
    }
    if (b.k === 'ul') return <ul key={i} className={variant === 'article' ? 'list-disc pl-6' : 'grid list-disc gap-1 pl-5'}>{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
    if (b.k === 'ol') return <ol key={i} className={variant === 'article' ? 'list-decimal pl-6' : 'grid list-decimal gap-1 pl-5'}>{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
    if (b.k === 'quote') return <blockquote key={i} className="border-l-4 border-[var(--glass-border)] pl-4 italic"><Inline text={b.text} /></blockquote>;
    if (b.k === 'hr') return <hr key={i} className="border-[var(--glass-border)]" />;
    if (b.k === 'code') return <pre key={i} className="overflow-x-auto rounded-lg bg-black/[.06] p-3 text-sm" tabIndex={0}><code>{b.text}</code></pre>;
    if (b.k === 'table') return (
      <div key={i} className="overflow-x-auto rounded-xl border border-[var(--glass-border)]" tabIndex={0} role="region" aria-label="Table">
        <table className="w-full min-w-[28rem] border-collapse text-left text-sm"><thead className="bg-[var(--card)]"><tr>{b.head.map((c, j) => <th key={j} scope="col" className="border-b border-[var(--glass-border)] px-3 py-2 font-semibold"><Inline text={c} /></th>)}</tr></thead>
          <tbody>{b.rows.map((r, j) => <tr key={j} className="odd:bg-black/[.02]">{r.map((c, k) => <td key={k} className="border-b border-[var(--glass-border)] px-3 py-2 align-top"><Inline text={c} /></td>)}</tr>)}</tbody></table>
      </div>);
    return <p key={i} className="whitespace-pre-line"><Inline text={b.text} /></p>;
  })}</div>;
}

/** "On this page" list for long articles (four or more h2 sections). */
export function Toc({ text }: { text: string }) {
  const toc = tocOf(parseBlocks(text));
  if (toc.length < 4) return null;
  return <nav aria-label="On this page" className="glass-solid rounded-xl p-4 text-sm"><h2 className="font-sans text-sm font-semibold">On this page</h2><ol className="mt-2 grid gap-1">{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="underline">{t.text}</a></li>)}</ol></nav>;
}

/** Drop-in replacement for a text field shown with whitespace-pre-line: turns #, ## headings and **bold** into real formatting.
 *  Safe by construction (see mdlite.mjs): nothing from the text is ever interpreted as HTML. */
export function Rich({ text, className = '', compact = true }: { text: string | null | undefined; className?: string; compact?: boolean }) {
  if (!text) return null;
  return <div className={className}><RichText text={text} variant={compact ? 'compact' : 'ui'} /></div>;
}
