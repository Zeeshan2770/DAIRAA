import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MAX_UPLOAD_BYTES, cropRect, fitWithin, formatBytes, makePath, rotatedSize, sniffMime, type ImageMime } from '@/lib/imageTools';
import { sanitizeSvg } from '@/lib/svgSanitize';
import { Banner, Button, TextField } from './primitives';

export type UploadedAsset = { id: string; path: string };
type Kind = 'logo' | 'icon' | 'favicon' | 'social' | 'hero' | 'photo' | 'other';
const ASPECTS: { label: string; value: number | null }[] = [{ label: 'Keep original', value: null }, { label: 'Square (1:1)', value: 1 }, { label: 'Wide (16:9)', value: 16 / 9 }, { label: 'Social preview (1.91:1)', value: 1200 / 630 }, { label: 'Banner (3:1)', value: 3 }];
const MAXES = [512, 1024, 1600, 2400];

/** Choose, check, adjust and upload one image to the site-media bucket, then register it in the media library. */
export default function ImageUploader({ area = 'media', kind = 'other', defaultAspect = null, onDone, onCancel }: { area?: 'brand' | 'media'; kind?: Kind; defaultAspect?: number | null; onDone: (a: UploadedAsset) => void; onCancel?: () => void }) {
  const [mime, setMime] = useState<ImageMime | null>(null);
  const [raw, setRaw] = useState<File | null>(null);
  const [svg, setSvg] = useState<{ text: string; removed: string[]; w: number; h: number } | null>(null);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [turns, setTurns] = useState(0); const [aspect, setAspect] = useState<number | null>(defaultAspect); const [zoom, setZoom] = useState(1); const [ox, setOx] = useState(0); const [oy, setOy] = useState(0); const [maxDim, setMaxDim] = useState(kind === 'favicon' || kind === 'icon' ? 512 : 1600);
  const [name, setName] = useState(''); const [alt, setAlt] = useState(''); const [deco, setDeco] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const noAlt = kind === 'favicon' || kind === 'icon';

  async function pick(file: File | undefined) {
    setErr(''); setMime(null); setSvg(null); setBmp(null); setRaw(null); setTurns(0); setZoom(1); setOx(0); setOy(0);
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) return setErr(`That file is ${formatBytes(file.size)}. The limit is 5 MB.`);
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const text = await file.slice(0, 600).text().catch(() => '');
    const m = sniffMime(head, text);
    if (!m) return setErr('That is not a PNG, JPG, WebP, SVG or ICO image. The file contents were checked, not just its name.');
    if ((kind === 'social') && (m === 'image/svg+xml' || m === 'image/x-icon')) return setErr('A social preview image must be PNG, JPG or WebP.');
    if (m === 'image/x-icon' && kind !== 'favicon') return setErr('ICO files can only be used as a favicon.');
    setName(file.name.replace(/\.[^.]+$/, '').slice(0, 80)); setRaw(file); setMime(m);
    if (m === 'image/svg+xml') {
      const r = sanitizeSvg(await file.text());
      if (!r.ok) { setMime(null); setRaw(null); return setErr(r.error); }
      const vb = /viewBox="([\d.\s-]+)"/.exec(r.svg)?.[1]?.trim().split(/\s+/).map(Number);
      setSvg({ text: r.svg, removed: r.removed, w: Math.round(vb?.[2] || 100), h: Math.round(vb?.[3] || 100) });
    } else if (m !== 'image/x-icon') {
      try { setBmp(await createImageBitmap(file)); } catch { setMime(null); setRaw(null); setErr('That image could not be read. It may be damaged.'); }
    }
  }

  const rot = bmp ? rotatedSize(bmp.width, bmp.height, turns) : null;
  const crop = rot ? cropRect(rot.w, rot.h, aspect, zoom, ox, oy) : null;
  const out = crop ? fitWithin(crop.sw, crop.sh, maxDim) : null;

  function paint(target: HTMLCanvasElement, w: number, h: number) {
    if (!bmp || !crop || !rot) return;
    // rotate the whole bitmap onto a scratch canvas, then copy the crop window out of it
    const tmp = document.createElement('canvas'); tmp.width = rot.w; tmp.height = rot.h;
    const t = tmp.getContext('2d')!; t.translate(rot.w / 2, rot.h / 2); t.rotate((turns * Math.PI) / 2); t.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    target.width = w; target.height = h; const c = target.getContext('2d')!; c.imageSmoothingQuality = 'high';
    c.drawImage(tmp, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  }
  useEffect(() => { if (canvas.current && out) { const f = fitWithin(out.w, out.h, 360); paint(canvas.current, f.w, f.h); } }); // eslint-disable-line react-hooks/exhaustive-deps
  const svgUrl = useMemo(() => (svg ? URL.createObjectURL(new Blob([svg.text], { type: 'image/svg+xml' })) : null), [svg]);
  useEffect(() => () => { if (svgUrl) URL.revokeObjectURL(svgUrl); }, [svgUrl]);
  const icoUrl = useMemo(() => (mime === 'image/x-icon' && raw ? URL.createObjectURL(raw) : null), [mime, raw]);

  async function upload() {
    if (!mime || !raw) return; setErr('');
    if (!deco && !noAlt && alt.trim().length < 3) return setErr('Describe the image in a few words for people who cannot see it, or mark it as decorative.');
    if (name.trim().length < 1) return setErr('Give the file a name.');
    setBusy(true);
    let path = ''; let uploaded = false;
    try {
      let blob: Blob; let w: number | null = null; let h: number | null = null;
      if (mime === 'image/svg+xml' && svg) { blob = new Blob([svg.text], { type: 'image/svg+xml' }); w = svg.w; h = svg.h; }
      else if (mime === 'image/x-icon') blob = raw;
      else {
        const cv = document.createElement('canvas'); paint(cv, out!.w, out!.h); w = out!.w; h = out!.h;
        blob = await new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('Could not encode the image.'))), mime, 0.9));
      }
      if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`The result is ${formatBytes(blob.size)}, over the 5 MB limit. Choose a smaller size.`);
      path = makePath(area, name, mime, crypto.randomUUID());
      const up = await supabase.storage.from('site-media').upload(path, blob, { contentType: mime, cacheControl: '31536000', upsert: false });
      if (up.error) throw up.error; uploaded = true;
      const { data, error } = await supabase.rpc('media_register', { p_path: path, p_name: name.trim(), p_kind: kind, p_mime: mime, p_size: blob.size, p_w: w, p_h: h, p_alt: deco ? '' : alt.trim(), p_decorative: deco });
      if (error) throw error;
      onDone({ id: data as string, path });
    } catch (e) {
      if (uploaded) await supabase.storage.from('site-media').remove([path]); // do not leave an unregistered file behind
      setErr((e as { message?: string })?.message ?? 'The upload failed.');
    } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-3" aria-label="Image uploader" role="group">
      <div>
        <label htmlFor="imgfile" className="mb-1 block text-sm font-medium">Choose an image <span className="font-normal text-[var(--muted)]">(PNG, JPG, WebP, SVG{kind === 'favicon' ? ' or ICO' : ''}; up to 5 MB)</span></label>
        <input id="imgfile" type="file" accept={`image/png,image/jpeg,image/webp,image/svg+xml${kind === 'favicon' ? ',.ico,image/x-icon' : ''}`} onChange={(e) => void pick(e.target.files?.[0])} className="field" />
      </div>
      {err && <Banner kind="error">{err}</Banner>}
      {svg && <>
        {svg.removed.length > 0 && <Banner kind="info">{svg.removed.length} unsafe or unsupported part{svg.removed.length === 1 ? ' was' : 's were'} removed from this SVG for safety. Check the preview still looks right.</Banner>}
        <img src={svgUrl!} alt="Preview of the cleaned SVG" className="max-h-48 rounded-lg border border-[var(--glass-border)] bg-white p-2" />
      </>}
      {icoUrl && <img src={icoUrl} alt="Preview of the icon" className="h-16 w-16 rounded border border-[var(--glass-border)] bg-white p-1" />}
      {bmp && out && <div className="grid gap-3 rounded-xl border border-[var(--glass-border)] p-3">
        <canvas ref={canvas} aria-label="Preview of the adjusted image" role="img" className="max-h-72 max-w-full rounded-lg border border-[var(--glass-border)] bg-[repeating-conic-gradient(#e5edf8_0_25%,#fff_0_50%)] bg-[length:16px_16px]" />
        <p className="text-xs text-[var(--muted)]">Result: {out.w} × {out.h} px</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="iu-asp" className="mb-1 block text-sm font-medium">Shape</label><select id="iu-asp" className="field" value={String(aspect)} onChange={(e) => { setAspect(e.target.value === 'null' ? null : Number(e.target.value)); setOx(0); setOy(0); }}>{ASPECTS.map((a) => <option key={a.label} value={String(a.value)}>{a.label}</option>)}</select></div>
          <div><label htmlFor="iu-max" className="mb-1 block text-sm font-medium">Longest side</label><select id="iu-max" className="field" value={maxDim} onChange={(e) => setMaxDim(Number(e.target.value))}>{MAXES.map((m) => <option key={m} value={m}>{m} px</option>)}</select></div>
          <div><label htmlFor="iu-zoom" className="mb-1 block text-sm font-medium">Zoom</label><input id="iu-zoom" type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full" /></div>
          <div className="flex items-end"><Button variant="ghost" onClick={() => { setTurns((turns + 1) % 4); setOx(0); setOy(0); }}><RotateCw className="h-4 w-4" aria-hidden /> Rotate 90°</Button></div>
          <div><label htmlFor="iu-x" className="mb-1 block text-sm font-medium">Move left / right</label><input id="iu-x" type="range" min={-1} max={1} step={0.02} value={ox} onChange={(e) => setOx(Number(e.target.value))} className="w-full" disabled={zoom === 1 && !aspect} /></div>
          <div><label htmlFor="iu-y" className="mb-1 block text-sm font-medium">Move up / down</label><input id="iu-y" type="range" min={-1} max={1} step={0.02} value={oy} onChange={(e) => setOy(Number(e.target.value))} className="w-full" disabled={zoom === 1 && !aspect} /></div>
        </div>
      </div>}
      {mime && <>
        <TextField label="File name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        {!noAlt && <>
          <TextField label="Alt text (describe the image)" value={alt} maxLength={200} disabled={deco} onChange={(e) => setAlt(e.target.value)} hint="For a logo, say what it is, for example: DAIRA logo." />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={deco} onChange={(e) => setDeco(e.target.checked)} /> This image is decorative (screen readers will skip it)</label>
        </>}
        <div className="flex gap-2"><Button onClick={upload} loading={busy}><Upload className="h-4 w-4" aria-hidden /> Upload</Button>{onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}</div>
      </>}
    </div>
  );
}
