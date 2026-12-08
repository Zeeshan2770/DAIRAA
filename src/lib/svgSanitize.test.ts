import { describe, expect, it } from 'vitest';
import { sanitizeSvg } from './svgSanitize';

const ok = (s: string) => { const r = sanitizeSvg(s); if (!r.ok) throw new Error(r.error); return r; };

describe('sanitizeSvg', () => {
  it('keeps a normal logo and adds the namespace', () => {
    const r = ok('<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="none" stroke="#2058A5" stroke-width="2.5"/><path d="M1 1h4"/></svg>');
    expect(r.svg).toContain('xmlns="http://www.w3.org/2000/svg"'); expect(r.svg).toContain('viewBox="0 0 32 32"'); expect(r.svg).toContain('<circle'); expect(r.removed).toEqual([]);
  });
  it('removes script elements and their contents', () => {
    const r = ok('<svg viewBox="0 0 1 1"><script>alert(1)</script><rect width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/script|alert/i); expect(r.svg).toContain('<rect');
  });
  it('removes event handlers, in any case', () => {
    const r = ok('<svg viewBox="0 0 1 1" onload="x()"><rect onClick="x()" ONMOUSEOVER=x width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/on\w+=/i);
  });
  it('removes foreignObject with its HTML and style blocks', () => {
    const r = ok('<svg viewBox="0 0 1 1"><foreignObject><div onclick="x()">hi</div></foreignObject><style>*{background:url(http://evil)}</style><rect width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/foreign|div|style|evil/i);
  });
  it('drops javascript:, data: and external references', () => {
    const r = ok('<svg viewBox="0 0 1 1"><use href="https://evil/x.svg#a"/><use xlink:href="javascript:alert(1)"/><use href="#ok"/><rect fill="url(http://evil/x)" width="1" height="1"/><rect fill="url(#g)" width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/evil|javascript/); expect(r.svg).toContain('href="#ok"'); expect(r.svg).toContain('url(#g)');
  });
  it('catches obfuscated schemes (entities and whitespace)', () => {
    const r = ok('<svg viewBox="0 0 1 1"><use href="&#106;avascript:alert(1)"/><use href="  &#x6A;ava&#x73;cript:1"/></svg>');
    expect(r.svg).not.toMatch(/javascript|&#/i);
  });
  it('removes <image>, <a> and animation elements', () => {
    const r = ok('<svg viewBox="0 0 1 1"><image href="https://x/y.png"/><a href="https://x"><rect width="1" height="1"/></a><animate attributeName="x"/><set attributeName="href" to="javascript:1"/></svg>');
    expect(r.svg).not.toMatch(/image|<a|animate|<set|https/);
  });
  it('refuses DOCTYPE/entities, non-svg files and broken markup', () => {
    expect(sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>').ok).toBe(false);
    expect(sanitizeSvg('<html><body>hi</body></html>').ok).toBe(false);
    expect(sanitizeSvg('<svg viewBox="0 0 1 1"><g>').ok).toBe(false);
    expect(sanitizeSvg('').ok).toBe(false);
  });
  it('refuses files over 200 KB', () => { expect(sanitizeSvg('<svg>' + ' '.repeat(210000) + '</svg>').ok).toBe(false); });
  it('ignores comments and CDATA and never emits raw text outside text elements', () => {
    const r = ok('<svg viewBox="0 0 1 1"><!-- <script> --><![CDATA[<script>x</script>]]>loose<rect width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/script|loose/);
  });
  it('escapes text in <title> and <text>', () => {
    const r = ok('<svg viewBox="0 0 1 1"><title>A &lt;b&gt; &amp; c</title></svg>');
    expect(r.svg).toContain('<title>A &lt;b&gt; &amp; c</title>');
  });
  it('drops content after the root closes', () => {
    const r = ok('<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg><svg onload="x()"><script/></svg>');
    expect(r.svg).not.toMatch(/onload|script/); expect(r.svg.match(/<svg/g)?.length).toBe(1);
  });
});
