import { describe, expect, it } from 'vitest';
import { blocksToHtml, parseBlocks, parseInline, readingMinutes, tocOf } from './mdlite.mjs';

describe('mdlite', () => {
  it('parses headings, lists, quotes, rules and tables', () => {
    const b = parseBlocks('# T\n\n## A\n\nPara one\nstill one\n\n- x\n- y\n\n1. a\n2. b\n\n> q\n\n---\n\n| H1 | H2 |\n|---|---|\n| a | b |\n');
    expect(b.map((x) => x.k)).toEqual(['h', 'h', 'p', 'ul', 'ol', 'quote', 'hr', 'table']);
    expect((b[0] as { level: number }).level).toBe(2); // an h1 inside a body never competes with the page title
    expect(b[2]).toMatchObject({ text: 'Para one\nstill one' });
    expect(b[7]).toMatchObject({ head: ['H1', 'H2'], rows: [['a', 'b']] });
  });
  it('splits a bold label followed directly by a list', () => {
    expect(parseBlocks('**Income documents**\n- Salary slips.\n- Pension.').map((x) => x.k)).toEqual(['p', 'ul']);
  });
  it('turns only http(s) links into anchors', () => {
    expect(parseInline('[ok](https://a.example/x) and https://hec.gov.pk/.').filter((x) => x.t === 'a').map((x) => x.href)).toEqual(['https://a.example/x', 'https://hec.gov.pk/']);
    const bad = parseInline('[x](javascript:alert(1)) [y](data:text/html,hi)');
    expect(bad.some((x) => x.t === 'a')).toBe(false);
  });
  it('escapes every character of the source in HTML output', () => {
    const html = blocksToHtml(parseBlocks('## <script>alert(1)</script>\n\n<img src=x onerror=alert(1)> **b** & "q"\n\n| <b> |\n|---|\n| <i>x</i> |'));
    expect(html).not.toMatch(/<script|<img|<b>|<i>/);
    expect(html).toContain('&lt;script&gt;'); expect(html).toContain('<strong>b</strong>');
  });
  it('builds a table of contents with unique ids and counts reading time', () => {
    const b = parseBlocks('## Same\n\n## Same\n\n### Sub\n\n## Other');
    expect(tocOf(b).map((x) => x.id)).toEqual(['same', 'same-2', 'other']);
    expect(blocksToHtml(b)).toContain('id="same-2"');
    expect(readingMinutes('word '.repeat(450))).toBe(2); expect(readingMinutes('')).toBe(1);
  });
  it('renders what AI assistants write: # to ###### headings, __bold__, `code`, * bullets, ``` blocks and escapes', () => {
    const b = parseBlocks('# Title\n\n### Sub ###\n\n###### Tiny\n\n* one\n* two\n+ three\n\n```\nconst a = 1;\n```');
    expect(b.map((x) => x.k)).toEqual(['h', 'h', 'h', 'ul', 'code']);
    expect(b.filter((x) => x.k === 'h').map((x) => (x as { level: number }).level)).toEqual([2, 3, 4]);
    expect(b[1]).toMatchObject({ text: 'Sub' });
    expect((b[3] as { items: string[] }).items).toEqual(['one', 'two', 'three']);
    expect(b[4]).toMatchObject({ text: 'const a = 1;' });
    expect(parseInline('__bold__ and ***both*** and `x < y` and \\*literal\\*').map((t) => [t.t, t.v])).toEqual([['b', 'bold'], ['text', ' and '], ['b', 'both'], ['text', ' and '], ['code', 'x < y'], ['text', ' and *literal*']]);
  });
  it('does not treat snake_case or file_names as italics', () => {
    expect(parseInline('use my_var_name here').every((t) => t.t === 'text')).toBe(true);
  });
  it('escapes code blocks in HTML output too', () => {
    expect(blocksToHtml(parseBlocks('```\n<script>x</script>\n```'))).toBe('<pre><code>&lt;script&gt;x&lt;/script&gt;</code></pre>');
  });
});
