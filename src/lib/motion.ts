// Central animation settings. Pure functions (tested in motion.test.ts); the React side is in src/ui/motion.tsx.
export type Intensity = 'subtle' | 'normal' | 'lively';
export type Speed = 'fast' | 'normal' | 'slow';
export type MotionPrefs = { animations: boolean; intensity: Intensity; speed: Speed };
export const DEFAULT_PREFS: MotionPrefs = { animations: true, intensity: 'normal', speed: 'normal' };
export const MOTION_KEY = 'daira.motion';

const INTENSITY: Record<Intensity, { distance: number; stagger: number }> = { subtle: { distance: 0.5, stagger: 0.04 }, normal: { distance: 1, stagger: 0.06 }, lively: { distance: 1.6, stagger: 0.09 } };
const SPEED: Record<Speed, number> = { fast: 0.7, normal: 1, slow: 1.5 };
const BASE_DURATION = 0.35; // seconds
const BASE_DISTANCE = 16; // pixels

/** Accepts anything (corrupt storage, an old version) and returns valid preferences. */
export function parsePrefs(raw: unknown): MotionPrefs {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return { ...DEFAULT_PREFS }; } }
  if (!v || typeof v !== 'object') return { ...DEFAULT_PREFS };
  const o = v as Record<string, unknown>;
  return {
    animations: typeof o.animations === 'boolean' ? o.animations : DEFAULT_PREFS.animations,
    intensity: o.intensity === 'subtle' || o.intensity === 'normal' || o.intensity === 'lively' ? o.intensity : DEFAULT_PREFS.intensity,
    speed: o.speed === 'fast' || o.speed === 'normal' || o.speed === 'slow' ? o.speed : DEFAULT_PREFS.speed,
  };
}

export type ResolvedMotion = { enabled: boolean; duration: number; distance: number; stagger: number; scale: number };
/** The device's "reduce motion" setting always wins: nobody is animated against their system preference. */
export function resolveMotion(p: MotionPrefs, systemReduced: boolean): ResolvedMotion {
  const enabled = p.animations && !systemReduced;
  const i = INTENSITY[p.intensity]; const s = SPEED[p.speed];
  return { enabled, duration: enabled ? BASE_DURATION * s : 0, distance: enabled ? BASE_DISTANCE * i.distance : 0, stagger: enabled ? i.stagger * s : 0, scale: enabled ? s : 0 };
}

/** Counter easing: 0 at t=0, 1 at t=1, fast then gentle. */
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
export const countAt = (target: number, t: number) => Math.round(target * easeOutCubic(t));

/** Per-effect switches an administrator can set for the whole site (Animation Center). */
export const EFFECT_KEYS = ['ecosystem', 'reveals', 'counters', 'tilt', 'ambient'] as const;
export type EffectKey = (typeof EFFECT_KEYS)[number];
export type Effects = Record<EffectKey, boolean>;
export const DEFAULT_EFFECTS: Effects = { ecosystem: true, reveals: true, counters: true, tilt: true, ambient: true };
export type SiteMotion = { prefs: MotionPrefs; effects: Effects };
export const DEFAULT_SITE: SiteMotion = { prefs: { ...DEFAULT_PREFS }, effects: { ...DEFAULT_EFFECTS } };

/** Accepts anything (the database, a stale cache) and returns valid site defaults. */
export function parseSite(raw: unknown): SiteMotion {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { prefs: { ...DEFAULT_PREFS }, effects: { ...DEFAULT_EFFECTS } };
  const o = raw as Record<string, unknown>; const e = (o.effects && typeof o.effects === 'object' ? o.effects : {}) as Record<string, unknown>;
  const effects = { ...DEFAULT_EFFECTS }; for (const k of EFFECT_KEYS) if (typeof e[k] === 'boolean') effects[k] = e[k] as boolean;
  return { prefs: parsePrefs({ animations: o.animations, intensity: o.intensity, speed: o.speed }), effects };
}
