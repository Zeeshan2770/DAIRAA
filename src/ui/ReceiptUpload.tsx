import { useRef, useState } from 'react';
import { ExternalLink, FileText, Paperclip, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { RECEIPT_BUCKET, RECEIPT_MAX_BYTES, receiptPath, sniffReceipt, type ReceiptMime } from '@/lib/receipts';
import { fitWithin, formatBytes } from '@/lib/imageTools';
import { Banner, Button } from './primitives';

/** Phone photos of a receipt are often 4-8 MB. Shrink big images before upload (long side 1800 px, JPEG) so they send quickly on mobile data. */
async function shrink(file: File, mime: ReceiptMime): Promise<{ blob: Blob; mime: ReceiptMime }> {
  if (mime === 'application/pdf' || file.size <= 1.5 * 1024 * 1024) return { blob: file, mime };
  try {
    const bmp = await createImageBitmap(file); const { w, h } = fitWithin(bmp.width, bmp.height, 1800);
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(bmp, 0, 0, w, h); bmp.close?.();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    if (blob && blob.size < file.size) return { blob, mime: 'image/jpeg' };
  } catch { /* keep the original */ }
  return { blob: file, mime };
}

/**
 * Optional "attach your transfer receipt" field. Uploads to the private payment-receipts bucket as soon as a file is chosen
 * and hands the stored path to the parent through onChange (null when removed). `folder` is the signed-in user's id, or "donations" for visitors.
 */
export default function ReceiptUpload({ folder, value, onChange, label = 'Receipt or screenshot of your transfer (optional)', disabled }: { folder: string; value: string | null; onChange: (path: string | null) => void; label?: string; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [name, setName] = useState('');

  async function pick(file: File | undefined) {
    setErr(''); if (!file) return;
    if (file.size > RECEIPT_MAX_BYTES * 3) return setErr(`That file is ${formatBytes(file.size)}. Please choose a photo, screenshot or PDF under 5 MB.`);
    const mime = sniffReceipt(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (!mime) return setErr('Please choose a PNG, JPG or WebP picture, or a PDF. The file contents were checked, not just its name.');
    setBusy(true);
    try {
      const out = await shrink(file, mime);
      if (out.blob.size > RECEIPT_MAX_BYTES) { setErr(`That file is ${formatBytes(out.blob.size)}. The limit is 5 MB.`); return; }
      const path = receiptPath(folder, out.mime, crypto.randomUUID());
      const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, out.blob, { contentType: out.mime, upsert: false });
      if (error) { setErr('The receipt could not be uploaded. Please try again, or send your transaction number without it.'); return; }
      setName(file.name.slice(0, 60)); onChange(path);
    } finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {value ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--card)] px-3 py-2 text-sm">
          <FileText className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1 truncate">{name || 'Receipt attached'}</span>
          <button type="button" className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 underline" onClick={() => { onChange(null); setName(''); }} disabled={disabled}><X className="h-4 w-4" aria-hidden />Remove</button>
        </div>
      ) : (
        <div><input ref={input} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" id={`rcpt-${folder}`} disabled={disabled || busy} onChange={(e) => void pick(e.target.files?.[0])} />
          <Button type="button" variant="ghost" loading={busy} disabled={disabled} onClick={() => input.current?.click()}><Paperclip className="h-4 w-4" aria-hidden />{busy ? 'Uploading…' : 'Attach receipt'}</Button>
          <p className="mt-1 text-xs text-[var(--muted)]">A screenshot, photo or PDF, up to 5 MB. It is private and only the DAIRA team can see it.</p></div>
      )}
      {err && <Banner kind="error">{err}</Banner>}
    </div>
  );
}

/** For the DAIRA team: opens a receipt through a short-lived private link (5 minutes). */
export function ReceiptLink({ path, label = 'View receipt' }: { path: string | null | undefined; label?: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  if (!path) return null;
  async function open() {
    setBusy(true); setErr('');
    const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path!, 300);
    setBusy(false);
    if (error || !data?.signedUrl) return setErr('The receipt could not be opened.');
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }
  return <span className="inline-flex flex-wrap items-center gap-2"><Button type="button" variant="ghost" loading={busy} onClick={() => void open()}><ExternalLink className="h-4 w-4" aria-hidden />{label}</Button>{err && <span role="alert" className="text-sm text-[#8A2530]">{err}</span>}</span>;
}
