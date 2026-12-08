/** Builds a CSV that is safe to open in a spreadsheet: quotes are escaped and cells that start with = + - @ (or a tab/CR)
 *  get a leading apostrophe so they cannot run as formulas. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

/** Parses CSV text (RFC 4180 quoting, CRLF or LF, optional BOM) into objects keyed by the lower-cased header row.
 *  Pure text handling: nothing is evaluated. Rows that are completely empty are skipped. */
export function parseCsv(text: string, maxRows = 500): { headers: string[]; rows: Array<Record<string, string>>; truncated: boolean } {
  const src = text.replace(/^﻿/, '');
  const recs: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); cell = ''; recs.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); recs.push(row); }
  const nonEmpty = recs.filter((r) => r.some((x) => x.trim() !== ''));
  const headers = (nonEmpty[0] ?? []).map((h) => h.trim().toLowerCase());
  const body = nonEmpty.slice(1);
  const rows = body.slice(0, maxRows).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]).filter(([h]) => h)));
  return { headers: headers.filter(Boolean), rows, truncated: body.length > maxRows };
}
