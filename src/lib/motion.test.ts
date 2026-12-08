import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, countAt, easeOutCubic, parsePrefs, resolveMotion } from './motion';

describe('motion preferences', () => {
  it('falls back to defaults for junk', () => {
    for (const bad of [null, undefined, 5, '{nope', '"x"', [], { animations: 'yes', intensity: 'wild', speed: 9 }]) expect(parsePrefs(bad)).toEqual(DEFAULT_PREFS);
  });
  it('keeps valid values, one field at a time', () => {
    expect(parsePrefs('{"animations":false,"intensity":"lively","speed":"slow"}')).toEqual({ animations: false, intensity: 'lively', speed: 'slow' });
    expect(parsePrefs({ intensity: 'subtle' })).toEqual({ ...DEFAULT_PREFS, intensity: 'subtle' });
  });
  it('turns everything off when the device asks for reduced motion', () => {
    const r = resolveMotion({ animations: true, intensity: 'lively', speed: 'slow' }, true);
    expect(r).toEqual({ enabled: false, duration: 0, distance: 0, stagger: 0, scale: 0 });
  });
  it('turns everything off when the person disables animations', () => { expect(resolveMotion({ ...DEFAULT_PREFS, animations: false }, false).enabled).toBe(false); });
  it('scales distance with intensity and time with speed', () => {
    const sub = resolveMotion({ animations: true, intensity: 'subtle', speed: 'fast' }, false);
    const lively = resolveMotion({ animations: true, intensity: 'lively', speed: 'slow' }, false);
    expect(lively.distance).toBeGreaterThan(sub.distance); expect(lively.duration).toBeGreaterThan(sub.duration);
    expect(sub.duration).toBeLessThan(0.35); expect(lively.duration).toBeLessThan(0.6);
  });
});
describe('counter', () => {
  it('starts at 0, ends exactly on the target, never overshoots', () => {
    expect(countAt(240, 0)).toBe(0); expect(countAt(240, 1)).toBe(240); expect(countAt(240, 5)).toBe(240); expect(countAt(240, -1)).toBe(0);
    for (let t = 0; t <= 1; t += 0.1) expect(countAt(240, t)).toBeLessThanOrEqual(240);
  });
  it('is monotonic', () => { let prev = -1; for (let t = 0; t <= 1; t += 0.05) { const v = easeOutCubic(t); expect(v).toBeGreaterThanOrEqual(prev); prev = v; } });
});

describe('site motion defaults (Animation Center)', () => {
  it('falls back to safe defaults for junk', async () => {
    const { parseSite, DEFAULT_EFFECTS } = await import('./motion');
    for (const bad of [null, undefined, 5, 'x', [], { effects: 7 }]) { const s = parseSite(bad); expect(s.effects).toEqual(DEFAULT_EFFECTS); expect(s.prefs.animations).toBe(true); }
  });
  it('reads valid values and ignores invalid ones', async () => {
    const { parseSite } = await import('./motion');
    const s = parseSite({ animations: false, intensity: 'lively', speed: 'warp', effects: { ecosystem: false, tilt: 'no', extra: false } });
    expect(s.prefs.animations).toBe(false); expect(s.prefs.intensity).toBe('lively'); expect(s.prefs.speed).toBe('normal');
    expect(s.effects.ecosystem).toBe(false); expect(s.effects.tilt).toBe(true); expect(Object.keys(s.effects)).toHaveLength(5);
  });
});
