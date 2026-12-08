export type ReportRow = { email: string; minutes: number | null };

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** Splits one CSV/TSV line, honouring double quotes. */
function splitLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  const delim = line.includes('\t') ? '\t' : line.split(';').length > line.split(',').length ? ';' : ',';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === delim && !q) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** "50", "50 min", "1h 5m", "1 hr 5 min 30 sec", "00:50:12" -> whole minutes. */
export function parseDuration(v: string): number | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  const hms = t.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (hms) return parseInt(hms[1], 10) * 60 + parseInt(hms[2], 10);
  const h = t.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/);
  const m = t.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  if (h || m) return (h ? parseInt(h[1], 10) * 60 : 0) + (m ? parseInt(m[1], 10) : 0);
  if (/^\d{1,4}$/.test(t)) return parseInt(t, 10);
  return null;
}

/**
 * Reads a participant report exported from Zoom, Microsoft Teams or Google Meet (or a simple "email,minutes" list).
 * Rows without an email are skipped. If a participant appears several times (rejoined), minutes are summed.
 */
export function parseAttendanceReport(text: string): { rows: ReportRow[]; skipped: number } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let durationCol = -1;
  const byEmail = new Map<string, number | null>();
  let skipped = 0;
  for (const line of lines) {
    const cells = splitLine(line);
    if (!EMAIL.test(line)) {
      const idx = cells.findIndex((c) => /duration|minutes|time in meeting|time \(min/i.test(c));
      if (idx >= 0) durationCol = idx; else skipped++;
      continue;
    }
    const email = (cells.find((c) => EMAIL.test(c))?.match(EMAIL)?.[0] ?? '').toLowerCase();
    let mins: number | null = null;
    if (durationCol >= 0 && cells[durationCol] !== undefined) mins = parseDuration(cells[durationCol]);
    else for (let i = cells.length - 1; i >= 0 && mins === null; i--) if (!EMAIL.test(cells[i])) mins = parseDuration(cells[i]);
    const prev = byEmail.get(email);
    byEmail.set(email, mins === null ? prev ?? null : (prev ?? 0) + mins);
  }
  return { rows: [...byEmail].map(([email, minutes]) => ({ email, minutes })), skipped };
}
