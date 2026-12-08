import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('say "hi"')).toBe('"say ""hi"""'); expect(csvCell('l1\nl2')).toBe('"l1\nl2"');
  });
  it('neutralises spreadsheet formulas', () => {
    for (const f of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=x']) expect(csvCell(f).startsWith("'") || csvCell(f).startsWith('"\'')).toBe(true);
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
  });
  it('handles null, numbers, booleans and objects', () => {
    expect(csvCell(null)).toBe(''); expect(csvCell(0)).toBe('0'); expect(csvCell(false)).toBe('false'); expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });
  it('builds rows with CRLF and a trailing newline', () => {
    expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});

import { parseCsv } from './csv';
describe('parseCsv', () => {
  it('reads quoted cells, escaped quotes and embedded newlines', () => {
    const r = parseCsv('Title,URL\r\n"A, B","https://x.org/a"\r\n"Say ""hi""","https://x.org/b\nc"\r\n');
    expect(r.headers).toEqual(['title', 'url']);
    expect(r.rows[0]).toEqual({ title: 'A, B', url: 'https://x.org/a' });
    expect(r.rows[1].title).toBe('Say "hi"');
  });
  it('skips blank lines, strips a BOM and caps the row count', () => {
    const r = parseCsv('﻿title\n\na\n\nb\nc', 2);
    expect(r.rows.map((x) => x.title)).toEqual(['a', 'b']);
    expect(r.truncated).toBe(true);
  });
  it('does not treat formulas specially (it only reads text)', () => {
    expect(parseCsv('title\n=1+1').rows[0].title).toBe('=1+1');
  });
});
