import { describe, expect, it } from 'vitest';
import { cropOutputSide } from './PhotoCropper';
describe('cropOutputSide', () => {
  it('never upscales and caps at 2000', () => { expect(cropOutputSide(1500)).toBe(1500); expect(cropOutputSide(4000)).toBe(2000); expect(cropOutputSide(0)).toBe(1); });
});
