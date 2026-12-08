import { useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import ImageUploader from '@/ui/ImageUploader';
import { Drawer } from '@/ui/enterprise';
import { Button, TextField } from '@/ui/primitives';
import { mediaUrl } from '@/lib/brand';

/** A picture setting (logo, social preview): shows what is saved, uploads a new one through the media library, or takes a pasted https link. */
export default function SeoImageField({ label, hint, kind, aspect = null, value, onChange }: { label: string; hint: string; kind: 'logo' | 'social'; aspect?: number | null; value: string; onChange: (url: string) => void }) {
  const [open, setOpen] = useState(false); const [fresh, setFresh] = useState(false);
  return (
    <div className="seo-image grid gap-2 rounded-xl border border-[var(--glass-border)] p-3 sm:col-span-1">
      <p className="text-sm font-medium">{label}</p>
      <div className={'seo-image-frame grid place-items-center overflow-hidden rounded-lg border border-[var(--glass-border)] bg-[repeating-conic-gradient(#e5edf8_0_25%,#fff_0_50%)] bg-[length:16px_16px] ' + (kind === 'social' ? 'aspect-[1200/630]' : 'h-28')}>
        {value ? <img key={value} src={value} alt={`Current ${label.toLowerCase()}`} className={'seo-image-in max-h-full max-w-full ' + (kind === 'social' ? 'h-full w-full object-cover' : 'object-contain p-3')} onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0.25'; }} />
          : <span className="px-3 text-center text-xs text-[var(--muted)]">Nothing uploaded yet</span>}
      </div>
      {fresh && <p role="status" className="seo-pop text-xs font-medium text-accent">Uploaded. Press “Save settings” to use it.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen(true)}><ImageUp className="h-4 w-4" aria-hidden /> {value ? 'Replace image' : 'Upload image'}</Button>
        {value && <Button type="button" variant="ghost" onClick={() => { onChange(''); setFresh(false); }}><Trash2 className="h-4 w-4" aria-hidden /> Remove</Button>}
      </div>
      <p className="text-xs text-[var(--muted)]">{hint}</p>
      <details className="text-sm"><summary className="cursor-pointer text-[var(--muted)]">Or paste an https link instead</summary><div className="mt-2"><TextField label="Image link" value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://" /></div></details>
      <Drawer open={open} onClose={() => setOpen(false)} title={`Upload ${label.toLowerCase()}`}>
        <ImageUploader area="media" kind={kind} defaultAspect={aspect} onCancel={() => setOpen(false)} onDone={(a) => { onChange(mediaUrl(a.path)); setFresh(true); setOpen(false); }} />
      </Drawer>
    </div>
  );
}
