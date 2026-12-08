import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { useMotion } from './motion';
import { cx } from './primitives';

/** Small public "Animations" control: any visitor can calm or liven the site. Hidden inside the signed-in app (Profile has the same settings). */
export default function MotionToggle() {
  const { prefs, setPrefs, systemReduced, userChose, resetToSite } = useMotion();
  const { pathname } = useLocation(); const [open, setOpen] = useState(false);
  if (pathname.startsWith('/app')) return null;
  const seg = <T extends string>(label: string, key: 'intensity' | 'speed', opts: readonly T[]) => (
    <div className="grid gap-1"><span className="text-xs font-medium text-[var(--muted)]">{label}</span>
      <div className="glass-solid flex rounded-xl p-1" role="radiogroup" aria-label={label}>{opts.map((o) => <button type="button" key={o} role="radio" aria-checked={prefs[key] === o} onClick={() => setPrefs({ [key]: o })} className={cx('min-h-[36px] flex-1 rounded-lg px-2 text-xs font-medium capitalize', prefs[key] === o && 'bg-forest text-ivory')}>{o}</button>)}</div></div>
  );
  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end">
      {open && (
        <div role="dialog" aria-label="Animation settings" className="glass-solid mb-2 grid w-64 gap-3 rounded-2xl border border-[var(--glass-border)] p-3 shadow-xl">
          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Animations</h2><button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 hover:bg-black/5"><X className="h-4 w-4" /></button></div>
          {systemReduced ? <p className="text-xs text-[var(--muted)]">Your device is set to reduce motion, so animations stay off.</p> : (
            <>
              <label className="flex min-h-[40px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={prefs.animations} onChange={(e) => setPrefs({ animations: e.target.checked })} />Use animations</label>
              {prefs.animations && <>{seg('Intensity', 'intensity', ['subtle', 'normal', 'lively'] as const)}{seg('Speed', 'speed', ['fast', 'normal', 'slow'] as const)}</>}
              {userChose && <button type="button" onClick={resetToSite} className="w-fit text-xs underline">Use the site's default</button>}
            </>
          )}
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Animation settings" className="glass-strong grid h-11 w-11 place-items-center rounded-full shadow-lg hover:scale-105"><Sparkles className="h-5 w-5 text-forest" aria-hidden /></button>
    </div>
  );
}
