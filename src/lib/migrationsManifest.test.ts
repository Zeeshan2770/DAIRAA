import { describe, expect, it } from 'vitest';
import manifest from '../content/migrations.json';

describe('migration manifest', () => {
  it('lists exactly the files in supabase/migrations (run scripts/migrations-manifest.sh if this fails)', () => {
    const files = Object.keys(import.meta.glob('../../supabase/migrations/*.sql', { query: '?url', import: 'default' })).map((k) => k.replace(/^.*\//, '').replace(/\.sql$/, '')).sort();
    expect(manifest.map((m) => m.name)).toEqual(files);
  });
  it('has unique, ordered four-digit versions', () => {
    const v = manifest.map((m) => m.version);
    expect(new Set(v).size).toBe(v.length); expect([...v].sort()).toEqual(v); v.forEach((x) => expect(x).toMatch(/^\d{4}$/));
  });
});
