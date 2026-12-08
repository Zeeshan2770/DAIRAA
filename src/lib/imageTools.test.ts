import { describe, expect, it } from 'vitest';
import { cropRect, fitWithin, formatBytes, makePath, rotatedSize, slug, sniffMime } from './imageTools';

const bytes = (...n: number[]) => Uint8Array.from([...n, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
describe('sniffMime', () => {
  it('recognises real image headers', () => {
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffMime(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe('image/webp');
    expect(sniffMime(bytes(0, 0, 1, 0))).toBe('image/x-icon');
    expect(sniffMime(new Uint8Array(), '<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"/>')).toBe('image/svg+xml');
  });
  it('rejects anything else, whatever it is called', () => {
    expect(sniffMime(bytes(0x4d, 0x5a))).toBeNull();                       // Windows executable
    expect(sniffMime(new Uint8Array(), '<html><svg></svg></html>')).toBeNull();
    expect(sniffMime(new Uint8Array(), '#!/bin/sh')).toBeNull();
  });
});
describe('sizes', () => {
  it('never upscales and keeps the ratio', () => {
    expect(fitWithin(4000, 2000, 2000)).toEqual({ w: 2000, h: 1000 });
    expect(fitWithin(800, 600, 2000)).toEqual({ w: 800, h: 600 });
    expect(fitWithin(0, 5, 100)).toEqual({ w: 1, h: 1 });
  });
  it('swaps on quarter turns', () => { expect(rotatedSize(300, 100, 1)).toEqual({ w: 100, h: 300 }); expect(rotatedSize(300, 100, 2)).toEqual({ w: 300, h: 100 }); expect(rotatedSize(300, 100, -3)).toEqual({ w: 100, h: 300 }); });
});
describe('cropRect', () => {
  it('centres a square crop of a wide image', () => { expect(cropRect(400, 200, 1)).toEqual({ sx: 100, sy: 0, sw: 200, sh: 200 }); });
  it('returns the whole image with no aspect and no zoom', () => { expect(cropRect(400, 200, null)).toEqual({ sx: 0, sy: 0, sw: 400, sh: 200 }); });
  it('zooms and moves inside the image and never leaves it', () => {
    const r = cropRect(400, 200, 1, 2, 1, 1); expect(r).toEqual({ sx: 300, sy: 100, sw: 100, sh: 100 });
    const o = cropRect(400, 200, 1, 2, 99, -99); expect(o.sx + o.sw).toBeLessThanOrEqual(400); expect(o.sy).toBeGreaterThanOrEqual(0);
  });
  it('handles a tall image for a wide aspect', () => { expect(cropRect(200, 400, 2)).toEqual({ sx: 0, sy: 150, sw: 200, sh: 100 }); });
});
describe('names', () => {
  it('slugs safely', () => { expect(slug('My Logo (Final).PNG')).toBe('my-logo-final'); expect(slug('../../etc/passwd')).not.toMatch(/[/.]/); expect(slug('???')).toBe('file'); });
  it('builds a path that matches the database rule', () => {
    const p = makePath('brand', 'Logo Light.png', 'image/png', 'AB-12_cd34EF56');
    expect(p).toMatch(/^(brand|media)\/[a-z0-9][a-z0-9/_.-]{2,160}$/); expect(p).not.toContain('..'); expect(p.endsWith('.png')).toBe(true);
  });
  it('formats sizes', () => { expect(formatBytes(900)).toBe('900 B'); expect(formatBytes(2048)).toBe('2 KB'); expect(formatBytes(5242880)).toBe('5.0 MB'); });
});
