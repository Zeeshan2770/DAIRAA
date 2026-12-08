import { useEffect, useRef, useState } from 'react';
import { cropRect } from '@/lib/imageTools';
import { Button } from '@/ui/primitives';

const PREVIEW = 280;

/** Output side for a crop: never upscale beyond what the picture really has, and never above `max`. */
export function cropOutputSide(sw: number, max = 2000): number { return Math.max(1, Math.min(Math.round(sw), max)); }

/**
 * Drag, zoom and keyboard-adjust a square crop of a picture, then hand back a re-encoded file (which also drops EXIF).
 * `minSide`: smallest allowed size, in real pixels, of the cropped area (team photos need 512).
 */
export function PhotoCropper({ file, minSide = 0, maxBytes = 5 * 1024 * 1024, onDone, onCancel }: { file: File; minSide?: number; maxBytes?: number; onDone: (f: File) => void; onCancel: () => void }) {
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1); const [ox, setOx] = useState(0); const [oy, setOy] = useState(0);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    let alive = true; let b: ImageBitmap | null = null;
    createImageBitmap(file, { imageOrientation: 'from-image' }).then((x) => { b = x; if (alive) setBmp(x); }).catch(() => alive && setError('That picture could not be read.'));
    return () => { alive = false; b?.close?.(); };
  }, [file]);

  const rect = bmp ? cropRect(bmp.width, bmp.height, 1, zoom, ox, oy) : null;
  useEffect(() => {
    const c = canvas.current; if (!c || !bmp || !rect) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.imageSmoothingQuality = 'high'; ctx.clearRect(0, 0, PREVIEW, PREVIEW);
    ctx.drawImage(bmp, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, PREVIEW, PREVIEW);
  }, [bmp, rect?.sx, rect?.sy, rect?.sw]); // eslint-disable-line react-hooks/exhaustive-deps

  const tooSmall = !!rect && minSide > 0 && rect.sw < minSide;
  function onPointerDown(e: React.PointerEvent) { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox, oy }; }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current; if (!d || !bmp) return;
    const sw = rect ? rect.sw : 1;
    const freeX = Math.max(1, bmp.width - sw), freeY = Math.max(1, bmp.height - sw);
    // pixels moved on screen -> pixels moved in the picture -> fraction of the free half-range
    const px = (e.clientX - d.x) * (sw / PREVIEW), py = (e.clientY - d.y) * (sw / PREVIEW);
    setOx(Math.max(-1, Math.min(1, d.ox - px / (freeX / 2)))); setOy(Math.max(-1, Math.min(1, d.oy - py / (freeY / 2))));
  }
  function onKey(e: React.KeyboardEvent) {
    const step = 0.08; const m: Record<string, () => void> = { ArrowLeft: () => setOx((v) => Math.max(-1, v - step)), ArrowRight: () => setOx((v) => Math.min(1, v + step)), ArrowUp: () => setOy((v) => Math.max(-1, v - step)), ArrowDown: () => setOy((v) => Math.min(1, v + step)), '+': () => setZoom((v) => Math.min(4, v + 0.1)), '-': () => setZoom((v) => Math.max(1, v - 0.1)) };
    if (m[e.key]) { e.preventDefault(); m[e.key](); }
  }

  async function confirm() {
    if (!bmp || !rect || tooSmall) return;
    setBusy(true); setError('');
    const side = cropOutputSide(rect.sw);
    const out = document.createElement('canvas'); out.width = side; out.height = side;
    const ctx = out.getContext('2d'); if (!ctx) { setBusy(false); return setError('Your browser cannot prepare pictures.'); }
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, side, side);
    for (const [type, ext] of [['image/webp', 'webp'], ['image/jpeg', 'jpg']] as const) {
      for (const q of [0.92, 0.82, 0.72]) {
        const blob: Blob | null = await new Promise((r) => out.toBlob(r, type, q));
        if (blob && blob.type === type && blob.size <= maxBytes) { setBusy(false); return onDone(new File([blob], `photo.${ext}`, { type })); }
        if (!blob || blob.type !== type) break;
      }
    }
    setBusy(false); setError('The picture is still too large after preparing it. Choose a smaller one.');
  }

  return (
    <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3" role="group" aria-label="Adjust your photo">
      {!bmp && !error ? <p role="status" className="text-sm text-[var(--muted)]">Loading picture…</p> : (
        <div className="flex flex-wrap items-start gap-4">
          <div>
            <canvas ref={canvas} width={PREVIEW} height={PREVIEW} tabIndex={0} role="img" aria-label="Photo preview. Drag to move it, or use the arrow keys. Plus and minus change the zoom."
              className="max-w-full cursor-grab touch-none rounded-xl bg-[var(--bg-2)] outline-offset-2 focus-visible:outline focus-visible:outline-2 active:cursor-grabbing"
              style={{ width: PREVIEW, height: PREVIEW }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} onKeyDown={onKey} />
          </div>
          <div className="grid min-w-[200px] flex-1 gap-3">
            <label className="grid gap-1 text-sm font-medium">Zoom<input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-valuetext={`${Math.round(zoom * 100)} percent`} /></label>
            <p className="text-xs text-[var(--muted)]">Drag the picture, or focus it and use the arrow keys. The square you see is the photo that will be saved.</p>
            {tooSmall && <p role="alert" className="text-sm text-[#8A1F2B]">Zoomed in too far: that area is only {rect!.sw} pixels wide, and {minSide} are needed for a sharp photo. Zoom out a little.</p>}
          </div>
        </div>)}
      {error && <p role="alert" className="text-sm text-[#8A1F2B]">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => void confirm()} loading={busy} disabled={!bmp || tooSmall}>Use this photo</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}
