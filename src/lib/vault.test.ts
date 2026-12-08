import { describe, expect, it } from 'vitest';
import { cleanSaveInput, decryptSecret, encryptSecret, parseKey } from '../../supabase/functions/vault/lib';
import { createMessage, generatePassword, parseCsv, validPassword } from '../../supabase/functions/account-creator/lib';

const rawKey = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));
const ID = '22000000-0000-0000-0000-000000000001';

describe('vault crypto', () => {
  it('round-trips a secret and never stores it readable', async () => {
    const key = parseKey(rawKey);
    const enc = await encryptSecret('correct horse battery', key, ID);
    expect(enc).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(enc).not.toContain('correct');
    expect(await decryptSecret(enc, key, ID)).toBe('correct horse battery');
  });
  it('uses a fresh IV every time', async () => {
    const key = parseKey(rawKey);
    expect(await encryptSecret('same', key, ID)).not.toBe(await encryptSecret('same', key, ID));
  });
  it('refuses to decrypt under another item id, key, or tampered text', async () => {
    const key = parseKey(rawKey);
    const enc = await encryptSecret('secret', key, ID);
    await expect(decryptSecret(enc, key, '22000000-0000-0000-0000-000000000002')).rejects.toThrow();
    await expect(decryptSecret(enc, parseKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9)))), ID)).rejects.toThrow();
    await expect(decryptSecret(enc.slice(0, -2) + 'AA', key, ID)).rejects.toThrow();
    await expect(decryptSecret('plaintext', key, ID)).rejects.toThrow();
  });
  it('rejects bad keys and empty or oversized secrets', async () => {
    expect(() => parseKey(undefined)).toThrow();
    expect(() => parseKey(btoa('short'))).toThrow();
    await expect(encryptSecret('', parseKey(rawKey), ID)).rejects.toThrow();
    await expect(encryptSecret('x'.repeat(4001), parseKey(rawKey), ID)).rejects.toThrow();
  });
});

describe('vault input', () => {
  const base = { id: ID, title: 'Zoom host', category: 'meeting', url: 'https://zoom.us/signin' };
  it('accepts a good item and trims', () => {
    const r = cleanSaveInput({ ...base, title: '  Zoom host ', secret: 'pw' });
    expect(r.ok && r.value.title).toBe('Zoom host');
  });
  it.each([
    [{ ...base, id: 'nope' }], [{ ...base, title: 'x' }], [{ ...base, category: 'banking' }],
    [{ ...base, url: 'http://zoom.us' }], [{ ...base, rotation_days: 3 }], [{ ...base, expires: 'tomorrow' }],
  ])('rejects %j', (b) => { expect(cleanSaveInput(b).ok).toBe(false); });
});

describe('account creator helpers', () => {
  it('parses CSV with a header, quotes and semicolons', () => {
    const { rows, errors } = parseCsv('email,name,role\nA@x.org,"Doe, Jane",Mentor\nb@x.org;Bob;student\nbroken');
    expect(rows).toEqual([{ email: 'a@x.org', full_name: 'Doe, Jane', role: 'mentor' }, { email: 'b@x.org', full_name: 'Bob', role: 'student' }]);
    expect(errors).toHaveLength(1);
  });
  it('reads an optional fourth column as the password and rejects a short one', () => {
    const { rows, errors } = parseCsv('a@x.org,Ann,mentor,CorrectHorse42\nb@x.org,Bob,student,short');
    expect(rows).toEqual([{ email: 'a@x.org', full_name: 'Ann', role: 'mentor', password: 'CorrectHorse42' }]);
    expect(errors).toHaveLength(1);
  });
  it('maps creation errors without leaking provider detail', () => {
    expect(createMessage(null).status).toBe('created');
    expect(createMessage({ message: 'A user with this email address has already been registered' }).status).toBe('exists');
    expect(createMessage({ code: 'email_exists', message: 'x' }).status).toBe('exists');
    const f = createMessage({ message: 'db host 10.0.0.1 refused', status: 500 });
    expect(f.status).toBe('failed'); expect(f.text).not.toContain('10.0.0.1');
  });
  it('generates strong, valid, distinct passwords', () => {
    const a = generatePassword(), b = generatePassword();
    expect(validPassword(a)).toBe(true); expect(a).not.toBe(b);
    expect(a).toMatch(/[a-z]/); expect(a).toMatch(/[A-Z]/); expect(a).toMatch(/[0-9]/); expect(a).not.toMatch(/[IOl01]/);
    expect(validPassword('short')).toBe(false); expect(validPassword('x'.repeat(73))).toBe(false);
  });
});
