// Pure helpers for the account-creator edge function (unit-tested from src/lib/vault.test.ts).
export const BATCH_LIMIT = 40; // accounts per call, so a call never runs long; the page calls again until nothing is pending
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72; // bcrypt only uses the first 72 bytes

export type Row = { email: string; full_name: string; role: string; password?: string };

export function validPassword(p: unknown): p is string {
  return typeof p === 'string' && p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; // 56 characters, no look-alikes (I O l 0 1)
/** A random password from the platform's secure generator (unbiased: bytes that would skew the choice are discarded). */
export function generatePassword(length = 14): string {
  for (;;) {
    let out = '';
    while (out.length < length) {
      for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) { if (b < 224 && out.length < length) out += ALPHABET[b % 56]; }
    }
    if (/[a-z]/.test(out) && /[A-Z]/.test(out) && /[0-9]/.test(out)) return out;
  }
}

export function parseCsv(text: string): { rows: Row[]; errors: string[] } {
  const rows: Row[] = []; const errors: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    const cells = splitLine(line);
    if (i === 0 && /email/i.test(cells[0] ?? '')) return; // header row
    if (cells.length < 3) { errors.push(`Line ${i + 1}: expected email, name, role (and optionally a password).`); return; }
    const row: Row = { email: cells[0].toLowerCase(), full_name: cells[1], role: cells[2].toLowerCase() };
    if (cells[3]) {
      if (!validPassword(cells[3])) { errors.push(`Line ${i + 1}: a password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters. Leave it out to have one made for you.`); return; }
      row.password = cells[3];
    }
    rows.push(row);
  });
  return { rows, errors };
}
function splitLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if ((ch === ',' || ch === ';' || ch === '\t') && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// A neutral, non-leaking message for each account-creation error.
export function createMessage(err: { message?: string; status?: number; code?: string } | null): { status: 'created' | 'exists' | 'failed'; text: string } {
  if (!err) return { status: 'created', text: '' };
  const m = (err.message ?? '').toLowerCase();
  if (err.code === 'email_exists' || (m.includes('already') && (m.includes('registered') || m.includes('exists')))) return { status: 'exists', text: 'An account with this email already exists. Nothing was changed.' };
  if (err.code === 'weak_password' || m.includes('password')) return { status: 'failed', text: 'The password was not accepted. Use a longer, less common one.' };
  if (err.status === 429 || m.includes('rate')) return { status: 'failed', text: 'The service is limiting requests. Try again in a few minutes.' };
  return { status: 'failed', text: 'The account could not be created.' };
}
