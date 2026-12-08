import { describe, expect, it } from 'vitest';
import data from '../../data/universities/universities.json';

const ids = new Set(data.universities.map((u) => u.id));

describe('university seed data', () => {
  it('has unique ids and slugs', () => {
    expect(ids.size).toBe(data.universities.length);
    expect(new Set(data.universities.map((u) => u.slug)).size).toBe(data.universities.length);
  });
  it('has no orphaned child records', () => {
    for (const k of ['programs', 'fees', 'deadlines'] as const) for (const r of data[k]) expect(ids.has(r.university_id)).toBe(true);
    for (const s of data.scholarships) if (s.university_id) expect(ids.has(s.university_id)).toBe(true);
  });
  it('labels every university as partly verified at most', () => {
    for (const u of data.universities) expect(['unverified', 'partially_verified']).toContain(u.verification);
  });
  it('never invents a fee: every amount is a positive number with a currency', () => {
    for (const f of data.fees) { expect(f.amount).toBeGreaterThan(0); expect(f.currency).toBeTruthy(); }
  });
  it('uses only the allowed enumerations', () => {
    for (const u of data.universities) expect(['public', 'private', 'unknown']).toContain(u.sector);
    for (const s of data.scholarships) expect(['open', 'not_confirmed', 'unknown']).toContain(s.open_status);
    for (const p of data.programs) expect(['official', 'secondary', 'unknown']).toContain(p.source_type);
  });
});
