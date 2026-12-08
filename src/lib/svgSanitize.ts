// Rebuilds an SVG from an allow-list instead of trying to strip bad parts out of it.
// Anything not explicitly allowed (scripts, style, foreignObject, event handlers, external links, data: URIs, entities) is dropped.
// No DOM is needed, so it runs the same in the browser and in tests.

const ELEMENTS = ['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'title', 'desc', 'symbol', 'use', 'text', 'tspan'];
const CANON: Record<string, string> = { lineargradient: 'linearGradient', radialgradient: 'radialGradient', clippath: 'clipPath' };
const TEXT_ELEMENTS = new Set(['title', 'desc', 'text', 'tspan']);
const ATTRS = new Set(['xmlns', 'viewbox', 'width', 'height', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'd', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'fill-opacity', 'fill-rule', 'clip-rule', 'opacity', 'transform', 'id', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'clip-path', 'mask', 'preserveaspectratio', 'role', 'aria-label', 'aria-hidden', 'version', 'href', 'xlink:href', 'font-size', 'font-family', 'font-weight', 'text-anchor', 'fx', 'fy', 'spreadmethod', 'clippathunits', 'maskunits']);
const CANON_ATTR: Record<string, string> = { viewbox: 'viewBox', gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform', preserveaspectratio: 'preserveAspectRatio', spreadmethod: 'spreadMethod', clippathunits: 'clipPathUnits', maskunits: 'maskUnits' };
const DROP_WITH_CONTENT = /^(script|style|foreignobject|iframe|object|embed|animate|animatetransform|animatemotion|set|image|a|audio|video|link|meta|html|body|head|switch|handler|listener)$/;

export const SVG_MAX_BYTES = 200_000;
export type SvgResult = { ok: true; svg: string; removed: string[] } | { ok: false; error: string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const decode = (s: string) => s.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function valueOk(name: string, raw: string): boolean {
  const v = decode(raw).replace(/[\u0000- \u007f-\u009f]+/g, '').toLowerCase();
  if (v.includes('javascript:') || v.includes('data:') || v.includes('vbscript:') || v.includes('expression(') || v.includes('<') || v.includes('@import')) return false;
  if (name === 'href' || name === 'xlink:href') return decode(raw).trim().startsWith('#');
  const urls = v.match(/url\(/g);
  if (urls && (v.match(/url\(#/g) ?? []).length !== urls.length) return false;
  return true;
}

export function sanitizeSvg(input: string): SvgResult {
  if (!input || typeof input !== 'string') return { ok: false, error: 'The file is empty.' };
  if (input.length > SVG_MAX_BYTES) return { ok: false, error: 'The SVG is larger than 200 KB. Simplify it or use PNG.' };
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) return { ok: false, error: 'SVG files with a DOCTYPE or entities are not accepted.' };
  const removed: string[] = [];
  const out: string[] = [];
  const stack: string[] = [];
  let skip = 0; let seenRoot = false; let rootClosed = false; let hasSvg = false;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|[^<]+|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    const tok = m[0];
    if (tok.startsWith('<!--') || tok.startsWith('<![CDATA[') || tok.startsWith('<?')) continue;
    if (m[2] === undefined) { // text (or a stray "<")
      if (tok === '<') return { ok: false, error: 'The SVG is not well formed.' };
      if (skip === 0 && stack.length && TEXT_ELEMENTS.has(stack[stack.length - 1])) out.push(esc(decode(tok)));
      continue;
    }
    const closing = m[1] === '/'; const lname = m[2].toLowerCase(); const self = m[4] === '/';
    if (lname.includes(':') && lname !== 'svg') { if (!closing && !self) skip++; else if (closing && skip) skip--; removed.push(`<${lname}>`); continue; }
    if (skip > 0) { if (closing) skip--; else if (!self) skip++; continue; }
    if (closing) { const top = stack.pop(); if (top) out.push(`</${CANON[top] ?? top}>`); if (top === 'svg' && !stack.length) rootClosed = true; continue; }
    const allowed = ELEMENTS.includes(lname);
    if (!allowed || (rootClosed) || (!seenRoot && lname !== 'svg')) {
      if (!seenRoot) return { ok: false, error: 'The file does not start with an <svg> element.' };
      removed.push(`<${lname}>`);
      if (!self) { if (DROP_WITH_CONTENT.test(lname) || !allowed) skip++; }
      continue;
    }
    if (lname === 'svg') { hasSvg = true; }
    seenRoot = true;
    const attrs: string[] = [];
    const ar = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let a: RegExpExecArray | null;
    let sawXmlns = false;
    while ((a = ar.exec(m[3]))) {
      const an = a[1].toLowerCase(); const av = a[2] ?? a[3] ?? a[4] ?? '';
      if (!ATTRS.has(an) || an.startsWith('on') || !valueOk(an, av)) { removed.push(`${lname}@${an}`); continue; }
      if (an === 'xmlns') { if (decode(av) !== 'http://www.w3.org/2000/svg') { removed.push('xmlns'); continue; } sawXmlns = true; }
      attrs.push(`${CANON_ATTR[an] ?? an}="${esc(decode(av))}"`);
    }
    if (lname === 'svg' && !sawXmlns && stack.length === 0) attrs.unshift('xmlns="http://www.w3.org/2000/svg"');
    out.push(`<${CANON[lname] ?? lname}${attrs.length ? ' ' + attrs.join(' ') : ''}${self ? '/' : ''}>`);
    if (!self) stack.push(lname);
    else if (lname === 'svg' && !stack.length) rootClosed = true;
  }
  if (!hasSvg) return { ok: false, error: 'No <svg> element was found.' };
  if (stack.length || skip) return { ok: false, error: 'The SVG is not well formed (an element is not closed).' };
  const svg = out.join('');
  if (svg.length < 20) return { ok: false, error: 'Nothing usable was left in this SVG.' };
  return { ok: true, svg, removed };
}
