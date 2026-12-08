import { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/hooks';
import { EFFECT_KEYS, resolveMotion, type EffectKey, type Effects, type Intensity, type Speed } from '@/lib/motion';
import { useMotion } from '@/ui/motion';
import { Banner, Button, GlassCard, cx } from '@/ui/primitives';

const EFFECTS: Record<EffectKey, { label: string; help: string }> = {
  ecosystem: { label: 'Home ecosystem', help: 'The animated DAIRA network in the home page hero.' },
  reveals: { label: 'Page reveals', help: 'Content fading and rising into place when a page opens.' },
  counters: { label: 'Number counters', help: 'Statistics counting up to their value.' },
  tilt: { label: 'Portrait tilt', help: 'The portrait leaning toward the mouse pointer.' },
  ambient: { label: 'Ambient motion', help: 'Slowly turning rings, floating chips and drifting shapes.' },
};
const err = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong.';

function Seg<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly T[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3"><span className="w-24 text-sm">{label}</span>
      <div className="glass-solid flex w-fit rounded-xl p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => <button type="button" key={o} role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={cx('min-h-[40px] rounded-lg px-4 text-sm font-medium capitalize', value === o && 'bg-forest text-ivory')}>{o}</button>)}
      </div>
    </div>
  );
}

/** Admin → Animation Center: site-wide animation defaults, per-effect switches and a live preview. */
export default function AnimationCenter() {
  const { site, reloadSite, systemReduced } = useMotion();
  const [animations, setAnimations] = useState(site.prefs.animations); const [intensity, setIntensity] = useState<Intensity>(site.prefs.intensity); const [speed, setSpeed] = useState<Speed>(site.prefs.speed);
  const [fx, setFx] = useState<Effects>(site.effects); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null); const [play, setPlay] = useState(0);
  useEffect(() => { setAnimations(site.prefs.animations); setIntensity(site.prefs.intensity); setSpeed(site.prefs.speed); setFx(site.effects); }, [site]);
  const dirty = animations !== site.prefs.animations || intensity !== site.prefs.intensity || speed !== site.prefs.speed || EFFECT_KEYS.some((k) => fx[k] !== site.effects[k]);
  const m = resolveMotion({ animations, intensity, speed }, false); // preview ignores the admin's own device setting so it can always be demonstrated

  async function save() {
    setBusy(true); setMsg(null);
    try { unwrap(await supabase.rpc('admin_set_motion_settings', { p_animations: animations, p_intensity: intensity, p_speed: speed, p_effects: fx })); await reloadSite(); setMsg({ kind: 'success', text: 'Saved. Visitors get the new defaults on their next page load; anyone who chose their own settings keeps them. The change is in the audit log.' }); }
    catch (e) { setMsg({ kind: 'error', text: err(e) }); } finally { setBusy(false); }
  }
  const reset = () => { setAnimations(true); setIntensity('normal'); setSpeed('normal'); setFx({ ecosystem: true, reveals: true, counters: true, tilt: true, ambient: true }); };

  return (
    <div className="mx-auto grid max-w-5xl gap-5 p-4 sm:p-6">
      <div><h1 className="t-admin-title text-[var(--heading)]">Animation Center</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">Choose how lively the whole site feels. These are the defaults for everyone; visitors can still change their own, and a device set to “reduce motion” always stays still.</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {systemReduced && <Banner kind="info">Your own device is set to reduce motion, so you will not see animations on the live site. The preview below still plays.</Banner>}
      <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard className="grid content-start gap-4 p-4">
          <h2 className="t-card">Site defaults</h2>
          <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#2058A5]" checked={animations} onChange={(e) => setAnimations(e.target.checked)} />Animations on</label>
          <Seg label="Intensity" value={intensity} onChange={setIntensity} options={['subtle', 'normal', 'lively'] as const} />
          <Seg label="Speed" value={speed} onChange={setSpeed} options={['fast', 'normal', 'slow'] as const} />
          <h3 className="mt-1 text-sm font-semibold">Individual effects</h3>
          <ul className="grid gap-2">
            {EFFECT_KEYS.map((k) => (
              <li key={k}><label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#2058A5]" checked={fx[k]} disabled={!animations} onChange={(e) => setFx({ ...fx, [k]: e.target.checked })} /><span><span className="font-medium">{EFFECTS[k].label}</span><br /><span className="text-xs text-[var(--muted)]">{EFFECTS[k].help}</span></span></label></li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2"><Button onClick={save} loading={busy} disabled={!dirty}><Save className="h-4 w-4" aria-hidden /> Save defaults</Button><Button variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden /> Reset to built-in</Button></div>
        </GlassCard>

        <GlassCard strong className="grid content-start gap-3 p-4" aria-label="Live preview">
          <div className="flex items-center justify-between"><h2 className="t-card">Live preview</h2><Button variant="ghost" onClick={() => setPlay((n) => n + 1)}>Replay</Button></div>
          <p className="text-xs text-[var(--muted)]">Shows your unsaved choices: cards rising in turn, a counter and a floating chip.</p>
          <div key={play} className="relative grid gap-2 overflow-hidden rounded-xl border border-[var(--glass-border)] p-3">
            {[1, 2, 3].map((i) => (
              fx.reveals && animations
                ? <motion.div key={i} initial={{ opacity: 0, y: m.distance }} animate={{ opacity: 1, y: 0 }} transition={{ duration: m.duration, delay: i * m.stagger * 3, ease: 'easeOut' }} className="glass-solid rounded-lg p-3 text-sm">Card {i}</motion.div>
                : <div key={i} className="glass-solid rounded-lg p-3 text-sm">Card {i}</div>
            ))}
            <PreviewCounter on={fx.counters && animations} seconds={Math.max(0.4, m.duration * 2)} />
            <motion.span aria-hidden className="absolute right-3 top-3 rounded-full bg-forest px-3 py-1 text-xs text-ivory" animate={fx.ambient && animations ? { y: [0, -8 * (m.distance / 16 || 0), 0] } : { y: 0 }} transition={{ duration: 3 * (m.scale || 1), repeat: Infinity, ease: 'easeInOut' }}>Floating chip</motion.span>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

function PreviewCounter({ on, seconds }: { on: boolean; seconds: number }) {
  const [n, setN] = useState(on ? 0 : 1250);
  useEffect(() => {
    if (!on) { setN(1250); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (now: number) => { const t = Math.min(1, (now - t0) / (seconds * 1000)); setN(Math.round(1250 * (1 - Math.pow(1 - t, 3)))); if (t < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [on, seconds]);
  return <p className="text-2xl font-bold text-[var(--heading)]">{n.toLocaleString()} <span className="text-sm font-normal text-[var(--muted)]">students helped (sample)</span></p>;
}
