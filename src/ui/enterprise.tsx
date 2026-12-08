import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from './primitives';

/* ---------- Confirm dialog: replaces window.confirm everywhere ---------- */
export type ConfirmOptions = { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean };
type Pending = { message: string; opts: ConfirmOptions; resolve: (ok: boolean) => void };
let listener: ((p: Pending) => void) | null = null;

/** Await-able replacement for window.confirm. Resolves false if no host is mounted (fails safe: nothing destructive happens). */
export function confirmDialog(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => { if (!listener) { resolve(false); return; } listener({ message, opts, resolve }); });
}

export function ConfirmHost() {
  const [q, setQ] = useState<Pending[]>([]);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { listener = (p) => setQ((cur) => [...cur, p]); return () => { listener = null; }; }, []);
  const cur = q[0];
  useEffect(() => {
    if (!cur) return;
    const prev = document.activeElement as HTMLElement | null;
    (cur.opts.danger ? cancelRef.current : okRef.current)?.focus();
    return () => prev?.focus?.();
  }, [cur]);
  if (!cur) return null;
  const done = (ok: boolean) => { cur.resolve(ok); setQ((c) => c.slice(1)); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); done(false); }
    if (e.key === 'Tab') { // keep focus inside the dialog
      const els = [cancelRef.current, okRef.current].filter(Boolean) as HTMLElement[];
      const i = els.indexOf(document.activeElement as HTMLElement);
      e.preventDefault(); els[(i + (e.shiftKey ? els.length - 1 : 1)) % els.length]?.focus();
    }
  };
  return createPortal(
    <div data-confirm-open className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 sm:items-center" onKeyDown={onKey} onMouseDown={(e) => { if (e.target === e.currentTarget) done(false); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-t" aria-describedby="confirm-d" className="glass-solid w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <h2 id="confirm-t" className="font-display text-lg font-semibold">{cur.opts.title ?? (cur.opts.danger ? 'Please confirm' : 'Are you sure?')}</h2>
        <p id="confirm-d" className="mt-2 whitespace-pre-line text-sm text-[var(--muted)]">{cur.message}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={() => done(false)} className="min-h-[44px] rounded-xl border border-[var(--border)] px-4 text-sm font-medium">{cur.opts.cancelLabel ?? 'Cancel'}</button>
          <button ref={okRef} type="button" onClick={() => done(true)} className={cx('min-h-[44px] rounded-xl px-4 text-sm font-semibold', cur.opts.danger ? 'bg-[#B3303A] text-white' : 'bg-forest text-ivory')}>{cur.opts.confirmLabel ?? (cur.opts.danger ? 'Yes, continue' : 'Confirm')}</button>
        </div>
      </div>
    </div>, document.body);
}

/* ---------- Prompt dialog: replaces window.prompt ---------- */
export type PromptOptions = { title?: string; label?: string; required?: boolean; minLength?: number; maxLength?: number; confirmLabel?: string; multiline?: boolean };
type PendingPrompt = { message: string; opts: PromptOptions; resolve: (v: string | null) => void };
let promptListener: ((p: PendingPrompt) => void) | null = null;

/** Await-able replacement for window.prompt. Resolves with the trimmed text, or null if cancelled (or no host is mounted). */
export function promptDialog(message: string, opts: PromptOptions = {}): Promise<string | null> {
  return new Promise((resolve) => { if (!promptListener) { resolve(null); return; } promptListener({ message, opts, resolve }); });
}
export function validatePrompt(v: string, o: PromptOptions): string | null {
  const t = v.trim();
  if (o.required && !t) return 'Please write something.';
  if (o.minLength && t.length < o.minLength && (o.required || t.length > 0)) return `Please write at least ${o.minLength} characters.`;
  return null;
}

export function PromptHost() {
  const [q, setQ] = useState<PendingPrompt[]>([]); const [val, setVal] = useState(''); const [err, setErr] = useState('');
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { promptListener = (p) => setQ((c) => [...c, p]); return () => { promptListener = null; }; }, []);
  const cur = q[0];
  useEffect(() => { if (!cur) return; setVal(''); setErr(''); const prev = document.activeElement as HTMLElement | null; setTimeout(() => field.current?.focus(), 0); return () => prev?.focus?.(); }, [cur]);
  if (!cur) return null;
  const finish = (v: string | null) => { cur.resolve(v); setQ((c) => c.slice(1)); };
  const submit = () => { const e = validatePrompt(val, cur.opts); if (e) { setErr(e); return; } finish(val.trim()); };
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 sm:items-center" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } }} onMouseDown={(e) => { if (e.target === e.currentTarget) finish(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="prompt-t" onSubmit={(e) => { e.preventDefault(); submit(); }} className="glass-solid w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <h2 id="prompt-t" className="font-display text-lg font-semibold">{cur.opts.title ?? cur.message}</h2>
        <label className="mt-3 block text-sm"><span className="mb-1 block text-[var(--muted)]">{cur.opts.title ? cur.message : (cur.opts.label ?? '')}{!cur.opts.required && ' (optional)'}</span>
          {cur.opts.multiline ? <textarea ref={field} rows={3} value={val} maxLength={cur.opts.maxLength ?? 500} onChange={(e) => setVal(e.target.value)} aria-invalid={!!err} className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-3" />
            : <input ref={field} value={val} maxLength={cur.opts.maxLength ?? 500} onChange={(e) => setVal(e.target.value)} aria-invalid={!!err} className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3" />}</label>
        {err && <p role="alert" className="mt-1 text-xs text-[#B3303A]">{err}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => finish(null)} className="min-h-[44px] rounded-xl border border-[var(--border)] px-4 text-sm font-medium">Cancel</button><button type="submit" className="min-h-[44px] rounded-xl bg-forest px-4 text-sm font-semibold text-ivory">{cur.opts.confirmLabel ?? 'Continue'}</button></div>
      </form>
    </div>, document.body);
}

/* ---------- Drawer: side panel for details/forms ---------- */
export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  // Unsaved-changes protection: any edit inside the panel marks it dirty. A user-initiated close
  // (Escape, backdrop, close button) then asks first. Closing from code after a save is unaffected.
  const requestClose = useRef(() => {});
  requestClose.current = () => {
    if (!dirty.current) { onClose(); return; }
    void confirmDialog('You have unsaved changes in this panel. Close it and discard them?', { title: 'Discard changes?', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true }).then((ok) => { if (ok) { dirty.current = false; onClose(); } });
  };
  useEffect(() => { dirty.current = false; }, [open]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-confirm-open]')) requestClose.current(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  const mark = (e: React.FormEvent) => { const t = e.target as HTMLInputElement; if (t.type === 'search' || t.dataset?.noDirty !== undefined) return; dirty.current = true; };
  return createPortal(
    <div className="fixed inset-0 z-[90] flex justify-end bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose.current(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="drawer-in flex h-full border-l border-[var(--glass-border)] bg-[var(--card)] w-full max-w-lg flex-col shadow-2xl outline-none">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] p-4"><h2 className="font-display text-lg font-semibold">{title}</h2><button type="button" aria-label="Close panel" onClick={() => requestClose.current()} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-black/5"><X className="h-5 w-5" aria-hidden /></button></div>
        <div className="flex-1 overflow-y-auto p-4" onInput={mark} onChange={mark} onSubmit={() => { dirty.current = false; }}>{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-4">{footer}</div>}
      </div>
    </div>, document.body);
}

/* ---------- PageHeader and StatusBadge ---------- */
export function PageHeader({ title, lead, actions }: { title: string; lead?: string; actions?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="t-admin-title text-[var(--heading)]">{title}</h1>{lead && <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{lead}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export type StatusKind = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
const KINDS: Record<StatusKind, string> = { success: 'bg-[#E3F4EA] text-[#13633A]', warning: 'bg-[#FFF1D6] text-[#7A4B00]', danger: 'bg-[#FDE4E6] text-[#8A2530]', info: 'bg-[#E3EEFD] text-[#183B63]', neutral: 'bg-[#EAEFF6] text-[#3D4F66]' };
/** Maps a free status word to a colour without relying on colour alone: the text is always shown. */
export function statusKind(s: string): StatusKind {
  const v = s.toLowerCase();
  if (/(active|approved|verified|paid|complete|completed|confirmed|published|open|success)/.test(v)) return 'success';
  if (/(pending|review|draft|waiting|scheduled|invited|submitted)/.test(v)) return 'warning';
  if (/(reject|fail|expired|cancel|suspend|blocked|revoked|closed|overdue|declin)/.test(v)) return 'danger';
  return 'neutral';
}
export function StatusBadge({ status, kind }: { status: string; kind?: StatusKind }) {
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize', KINDS[kind ?? statusKind(status)])}>{status.replace(/_/g, ' ')}</span>;
}
