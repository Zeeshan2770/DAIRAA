import { describe, expect, it } from 'vitest';
import { checkTeamPhoto, TEAM_PHOTO_MAX_BYTES } from './teamPhoto';

describe('checkTeamPhoto', () => {
  it('accepts a large enough PNG, JPEG or WebP up to 5 MB', () => {
    for (const mime of ['image/png', 'image/jpeg', 'image/webp']) expect(checkTeamPhoto({ mime, size: 1_000_000, width: 512, height: 512 })).toBeNull();
    expect(checkTeamPhoto({ mime: 'image/jpeg', size: TEAM_PHOTO_MAX_BYTES, width: 4000, height: 3000 })).toBeNull();
  });
  it('treats 512 x 512 as a minimum, not an exact size', () => { expect(checkTeamPhoto({ mime: 'image/png', size: 10, width: 1600, height: 1200 })).toBeNull(); });
  it('rejects anything over 5 MB', () => { expect(checkTeamPhoto({ mime: 'image/png', size: TEAM_PHOTO_MAX_BYTES + 1 })).toMatch(/5 MB/); });
  it('rejects photos below 512 pixels on either side', () => {
    expect(checkTeamPhoto({ mime: 'image/png', size: 10, width: 511, height: 2000 })).toMatch(/512/);
    expect(checkTeamPhoto({ mime: 'image/png', size: 10, width: 2000, height: 400 })).toMatch(/400/);
  });
  it('rejects other formats', () => { for (const m of ['image/gif', 'image/svg+xml', 'application/pdf', null]) expect(checkTeamPhoto({ mime: m, size: 10, width: 2000, height: 2000 })).toMatch(/PNG, JPEG or WebP/); });
});
