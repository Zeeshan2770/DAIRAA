import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Search } from 'lucide-react';
import { cx } from './primitives';

export type Col<T> = { key: string; label: string; render?: (r: T) => React.ReactNode; value?: (r: T) => string | number | null | undefined; hideByDefault?: boolean; className?: string };

/** Accessible, responsive data table: search, sort, column visibility, row selection with a bulk-action slot, pagination.
 *  Below the sm breakpoint each row becomes a labelled card, so nothing scrolls sideways. */
export default function DataTable<T>({ rows, cols, rowId, label, pageSize = 15, searchable = true, bulk, server }: {
  rows: T[]; cols: Col<T>[]; rowId: (r: T) => string; label: string; pageSize?: number; searchable?: boolean; bulk?: (selected: T[], clear: () => void) => React.ReactNode;
  /** Server-side mode: `rows` is ONE page already filtered by the server; search and paging call back instead of working locally. */
  server?: { total: number; page: number; onPage: (p: number) => void; query: string; onQuery: (q: string) => void; loading?: boolean };
}) {
  const [q, setQ] = useState(''); const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null); const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(cols.filter((c) => c.hideByDefault).map((c) => c.key))); const [menu, setMenu] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const val = (c: Col<T>, r: T) => (c.value ? c.value(r) : (r as Record<string, unknown>)[c.key]) as string | number | null | undefined;
  const visible = cols.filter((c) => !hidden.has(c.key));
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (server) return rows;
    let out = t ? rows.filter((r) => cols.some((c) => String(val(c, r) ?? '').toLowerCase().includes(t))) : rows;
    if (sort) { const c = cols.find((x) => x.key === sort.key); if (c) out = [...out].sort((a, b) => { const x = val(c, a) ?? '', y = val(c, b) ?? ''; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.dir; }); }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort]);
  const total = server ? server.total : filtered.length;
  const pages = Math.max(1, Math.ceil(total / pageSize)); const cur = server ? Math.min(server.page, pages - 1) : Math.min(page, pages - 1);
  const slice = server ? filtered : filtered.slice(cur * pageSize, cur * pageSize + pageSize);
  const goto = (n: number) => (server ? server.onPage(n) : setPage(n));
  const allOn = slice.length > 0 && slice.every((r) => sel.has(rowId(r)));
  const picked = rows.filter((r) => sel.has(rowId(r)));
  const toggleAll = () => setSel((s) => { const n = new Set(s); slice.forEach((r) => (allOn ? n.delete(rowId(r)) : n.add(rowId(r)))); return n; });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sortBy = (k: string) => setSort((s) => (s?.key === k ? (s.dir === 1 ? { key: k, dir: -1 } : null) : { key: k, dir: 1 }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {searchable && <label className="relative flex-1 sm:max-w-xs"><span className="sr-only">Search {label}</span><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--muted)]" aria-hidden /><input data-no-dirty className="field pl-9" value={server ? server.query : q} onChange={(e) => { if (server) server.onQuery(e.target.value); else { setQ(e.target.value); setPage(0); } }} placeholder={`Search ${label}`} /></label>}
        <div className="relative ml-auto" onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}>
          <button className="btn-ghost" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu(!menu)}><Columns3 className="h-4 w-4" aria-hidden /> Columns</button>
          {menu && <fieldset className="glass-strong absolute right-0 top-12 z-20 grid w-56 gap-1 rounded-xl p-3 shadow-glass-lg"><legend className="sr-only">Visible columns</legend>
            {cols.map((c) => <label key={c.key} className="flex min-h-[36px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={!hidden.has(c.key)} disabled={!hidden.has(c.key) && visible.length === 1} onChange={() => setHidden((h) => { const n = new Set(h); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n; })} /> {c.label}</label>)}</fieldset>}
        </div>
      </div>
      {bulk && picked.length > 0 && <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--bg-2)] px-3 py-2 text-sm"><strong>{picked.length} selected</strong>{bulk(picked, () => setSel(new Set()))}<button className="underline" onClick={() => setSel(new Set())}>Clear</button></div>}
      <div className="hidden overflow-x-auto rounded-xl border border-[var(--glass-border)] bg-[var(--card)] sm:block">
        <table className="t-table w-full text-left"><caption className="sr-only">{label}</caption>
          <thead className="sticky top-0 bg-[var(--bg-2)] text-[var(--heading)]"><tr>
            {bulk && <th scope="col" className="w-10 p-2"><input type="checkbox" aria-label="Select all on this page" className="h-4 w-4" checked={allOn} onChange={toggleAll} /></th>}
            {visible.map((c) => <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className="px-3 py-2.5 font-semibold">
              <button className="inline-flex min-h-[32px] items-center gap-1" onClick={() => sortBy(c.key)}>{c.label}{sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3.5 w-3.5" aria-hidden /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden />)}</button></th>)}
          </tr></thead>
          <tbody>{slice.length === 0 ? <tr><td colSpan={visible.length + (bulk ? 1 : 0)} className="p-6 text-center text-[var(--muted)]">Nothing matches.</td></tr> : slice.map((r) => (
            <tr key={rowId(r)} className="border-t border-[var(--glass-border)] hover:bg-[var(--bg-2)]/60">
              {bulk && <td className="p-2"><input type="checkbox" aria-label="Select row" className="h-4 w-4" checked={sel.has(rowId(r))} onChange={() => toggle(rowId(r))} /></td>}
              {visible.map((c) => <td key={c.key} className={cx('px-3 py-2.5 align-top', c.className)}>{c.render ? c.render(r) : String(val(c, r) ?? '—')}</td>)}</tr>))}</tbody></table>
      </div>
      <ul className="grid gap-2 sm:hidden">{slice.map((r) => (
        <li key={rowId(r)} className="glass-solid grid gap-1 rounded-xl p-3 text-sm">
          {bulk && <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={sel.has(rowId(r))} onChange={() => toggle(rowId(r))} /> Select</label>}
          {visible.map((c) => <div key={c.key} className="flex justify-between gap-3"><span className="text-[var(--muted)]">{c.label}</span><span className="text-right">{c.render ? c.render(r) : String(val(c, r) ?? '—')}</span></div>)}</li>))}
        {slice.length === 0 && <li className="p-4 text-center text-[var(--muted)]">Nothing matches.</li>}</ul>
      <div className="flex items-center justify-between text-sm text-[var(--muted)]" aria-live="polite">
        <span>{server?.loading ? 'Loading…' : `${total} ${total === 1 ? 'row' : 'rows'}`}</span>
        <div className="flex items-center gap-2"><button className="btn-ghost" disabled={cur === 0} onClick={() => goto(cur - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" aria-hidden /></button><span>Page {cur + 1} of {pages}</span><button className="btn-ghost" disabled={cur >= pages - 1} onClick={() => goto(cur + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" aria-hidden /></button></div>
      </div>
    </div>
  );
}
