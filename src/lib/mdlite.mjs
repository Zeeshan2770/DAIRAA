// A deliberately small, SAFE markdown subset for DAIRA content. It never produces raw HTML from input:
// it returns plain data (blocks and inline tokens) that React renders as elements, and `blocksToHtml` escapes everything.
// Supported: # to ###### headings (levels 1-6 map to h2-h4), paragraphs, - * + • lists, 1. lists, > quotes, --- rules, | tables |, ``` code blocks,
// **bold**, __bold__, *italic*, _italic_, `code`, \* escapes, [text](https://link), bare https:// links. This is what AI assistants write, so it all renders.
// Only http(s) links are ever produced. Everything else stays as text.

const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/;
const SAFE_HREF = /^https?:\/\/[^\s<>"]+$/i;

/** Inline tokens: {t:'text',v} | {t:'b',v} | {t:'i',v} | {t:'code',v} | {t:'a',v,href} */
export function parseInline(src) {
  const out = []; let s = String(src ?? ''); let buf = '';
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  while (s.length) {
    let m;
    if ((m = /^\\([\\`*_{}\[\]()#+\-.!|>~])/.exec(s))) { buf += m[1]; s = s.slice(2); continue; }
    if ((m = /^`([^`\n]+)`/.exec(s))) { flush(); out.push({ t: 'code', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^\*\*\*([^*\n][^*]*?)\*\*\*/.exec(s))) { flush(); out.push({ t: 'b', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^__([^_\n][^_]*?)__(?![A-Za-z0-9])/.exec(s)) && !/[A-Za-z0-9]$/.test(buf)) { flush(); out.push({ t: 'b', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^_([^_\s][^_\n]*?)_(?![A-Za-z0-9])/.exec(s)) && !/[A-Za-z0-9]$/.test(buf)) { flush(); out.push({ t: 'i', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^\*\*([^*\n][^*]*?)\*\*/.exec(s))) { flush(); out.push({ t: 'b', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^\*([^*\s][^*\n]*?)\*/.exec(s))) { flush(); out.push({ t: 'i', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(s))) { if (SAFE_HREF.test(m[2])) { flush(); out.push({ t: 'a', v: m[1], href: m[2] }); } else buf += m[1]; s = s.slice(m[0].length); continue; }
    if ((m = new RegExp('^' + URL_RE.source).exec(s)) && SAFE_HREF.test(m[0])) { flush(); out.push({ t: 'a', v: m[0], href: m[0] }); s = s.slice(m[0].length); continue; }
    buf += s[0]; s = s.slice(1);
  }
  flush(); return out;
}

const isTableLine = (l) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l) => /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** Blocks: {k:'h',level,text} | {k:'p',text} | {k:'ul',items} | {k:'ol',items} | {k:'quote',text} | {k:'hr'} | {k:'code',text} | {k:'table',head,rows} */
export function parseBlocks(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n'); const blocks = []; let para = [];
  const flushP = () => { if (para.length) { blocks.push({ k: 'p', text: para.join('\n') }); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const t = l.trim();
    if (!t) { flushP(); continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(t))) { flushP(); blocks.push({ k: 'h', level: Math.min(4, Math.max(2, m[1].length)), text: m[2].trim() }); continue; }
    if ((m = /^```/.exec(t))) { flushP(); const code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; } blocks.push({ k: 'code', text: code.join('\n') }); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flushP(); blocks.push({ k: 'hr' }); continue; }
    if (isTableLine(l) && i + 1 < lines.length && isSep(lines[i + 1])) {
      flushP(); const head = cells(l); const rows = []; i += 2;
      while (i < lines.length && isTableLine(lines[i])) { rows.push(cells(lines[i])); i++; }
      i--; blocks.push({ k: 'table', head, rows }); continue;
    }
    if (/^[-*+•]\s+/.test(t)) { flushP(); const items = []; while (i < lines.length && /^\s*[-*+•]\s+/.test(lines[i])) { items.push(lines[i].trim().replace(/^[-*+•]\s+/, '')); i++; } i--; blocks.push({ k: 'ul', items }); continue; }
    if (/^\d+[.)]\s+/.test(t)) { flushP(); const items = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].trim().replace(/^\d+[.)]\s+/, '')); i++; } i--; blocks.push({ k: 'ol', items }); continue; }
    if (/^>\s?/.test(t)) { flushP(); const q = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].trim().replace(/^>\s?/, '')); i++; } i--; blocks.push({ k: 'quote', text: q.join('\n') }); continue; }
    para.push(t);
  }
  flushP(); return blocks;
}

export function headingId(text) { return String(text).toLowerCase().replace(/\*\*|\*/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section'; }

/** Table of contents entries from the h2 headings, with de-duplicated ids. */
export function tocOf(blocks) {
  const seen = new Map(); const out = [];
  for (const b of blocks) if (b.k === 'h' && b.level === 2) { const base = headingId(b.text); const n = (seen.get(base) ?? 0) + 1; seen.set(base, n); out.push({ id: n > 1 ? `${base}-${n}` : base, text: b.text.replace(/\*\*|\*/g, '') }); }
  return out;
}

export function readingMinutes(text) { const words = String(text ?? '').split(/\s+/).filter(Boolean).length; return Math.max(1, Math.round(words / 200)); }

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const inlineToHtml = (src) => parseInline(src).map((x) => x.t === 'b' ? `<strong>${esc(x.v)}</strong>` : x.t === 'code' ? `<code>${esc(x.v)}</code>` : x.t === 'i' ? `<em>${esc(x.v)}</em>` : x.t === 'a' ? `<a href="${esc(x.href)}" rel="noopener noreferrer">${esc(x.v)}</a>` : esc(x.v)).join('');
/** Static HTML for crawlers (prerender). Every character from the source is escaped. */
export function blocksToHtml(blocks) {
  const toc = tocOf(blocks); let h2 = 0;
  return blocks.map((b) => {
    if (b.k === 'h') { const id = b.level === 2 ? ` id="${esc(toc[h2++]?.id ?? '')}"` : ''; return `<h${b.level}${id}>${inlineToHtml(b.text)}</h${b.level}>`; }
    if (b.k === 'p') return `<p>${inlineToHtml(b.text).replace(/\n/g, '<br />')}</p>`;
    if (b.k === 'ul' || b.k === 'ol') return `<${b.k}>${b.items.map((x) => `<li>${inlineToHtml(x)}</li>`).join('')}</${b.k}>`;
    if (b.k === 'quote') return `<blockquote>${inlineToHtml(b.text)}</blockquote>`;
    if (b.k === 'hr') return '<hr />';
    if (b.k === 'code') return `<pre><code>${esc(b.text)}</code></pre>`;
    if (b.k === 'table') return `<table><thead><tr>${b.head.map((c) => `<th scope="col">${inlineToHtml(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inlineToHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return '';
  }).join('');
}
