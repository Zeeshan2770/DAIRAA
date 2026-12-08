// Runs after `vite build`. Writes real HTML for every public page (title, description, canonical, Open Graph, JSON-LD and the
// page text itself), plus sitemap.xml and robots.txt, so search engines do not depend on running JavaScript.
//
// Optional environment (read at build time):
//   VITE_SITE_URL          the live address, e.g. https://daira.example.org  (needed for sitemap, canonical and robots)
//   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY   to pull the SEO settings and page overrides an admin saved in the app
//   PRERENDER_STRICT=1     fail the build (exit 1) instead of shipping a site with missing pages. Always on for Netlify production deploys.
//                          A failed build never replaces the live site, so Google keeps seeing the last good version.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBlocks, blocksToHtml } from '../src/lib/mdlite.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const env = { ...process.env };
try { for (const l of readFileSync(join(root, '.env'), 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch { /* no .env */ }

const strict = env.PRERENDER_STRICT === '1' || (env.NETLIFY === 'true' && env.CONTEXT === 'production');
const problems = [];
const pages = JSON.parse(readFileSync(join(root, 'src/content/publicPages.json'), 'utf8'));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let settings = { site_name: 'DAIRA', site_url: null, default_description: null, default_og_image: null, logo_url: null, organization_name: null, twitter_handle: null, google_verification: null, bing_verification: null, facebook_url: null, instagram_url: null, github_url: null, whatsapp_url: null };
let overrides = [];
let posts = [];
let catalogue = { scholarships: [], programs: [], resources: [], universities: new Map(), uniPrograms: [], lastmod: new Map(), redirects: [] };

async function withRetry(fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { last = e; if (i < tries - 1) await new Promise((res) => setTimeout(res, 400 * (i + 1))); } }
  throw last;
}
const restOnce = async (table, q) => {
  const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${table}?${q}`, { headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
  return r.json();
};
const rest = (table, q) => withRetry(() => restOnce(table, q));
const rpcOnce = async (fn, args = {}) => {
  const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status}`);
  return r.json();
};
const rpc = (fn, args = {}) => withRetry(() => rpcOnce(fn, args));
// Runs fn over items a few at a time, so a few hundred detail pages do not take minutes.
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }
async function loadCatalogue() {
  // Only published rows come back: the public_* functions are the same ones visitors use.
  const progs = []; for (let o = 0; o < 600; o += 60) { const r = await rpc('public_programs', { p_limit: 60, p_offset: o }); progs.push(...r.items); if (r.items.length < 60) break; }
  const ress = []; for (let o = 0; o < 600; o += 60) { const r = await rpc('public_resources', { p_limit: 60, p_offset: o }); ress.push(...r.items); if (r.items.length < 60) break; }
  for (const full of await pool(progs, 6, (x) => rpc('public_program', { p_slug: x.slug }))) if (full) catalogue.programs.push(full);
  for (const full of await pool(ress, 6, (x) => rpc('public_resource', { p_slug: x.slug }))) if (full) catalogue.resources.push(full);
  for (let o = 0; o < 600; o += 60) { const r = await rpc('public_scholarships', { p_limit: 60, p_offset: o }); catalogue.scholarships.push(...r.items); if (r.items.length < 60) break; }
  // Every published university gets a page, not only those with reviewed offerings.
  const unis = new Set(); for (let o = 0; o < 1200; o += 60) { const r = await rpc('public_universities', { p_limit: 60, p_offset: o }); for (const x of r.items) unis.add(x.slug); if (r.items.length < 60) break; }
  for (const pr of catalogue.programs) for (const u of pr.universities ?? []) unis.add(u.slug);
  const slugs = [...unis];
  (await pool(slugs, 6, (slug) => rpc('public_university', { p_slug: slug }))).forEach((u, i) => { if (u) catalogue.universities.set(slugs[i], u); });
  // The real offering details (degree, duration, eligibility, fees as stated by the university). The page for a program at a university is only
  // worth indexing when this has content, so it is fetched here instead of writing a two-link stub.
  const pairs = catalogue.programs.flatMap((pr) => (pr.universities ?? []).map((u) => [u.slug, pr.slug]));
  (await pool(pairs, 6, ([u, p]) => rpc('public_university_program', { p_uni: u, p_prog: p }).catch(() => null))).forEach((d, i) => { if (d) catalogue.uniPrograms.push({ key: pairs[i].join('/'), d }); });
  try { for (const e of await rpc('public_sitemap_entries')) catalogue.lastmod.set(e.path, e.lastmod); } catch { /* lastmod is optional */ }
  try { catalogue.redirects = await rest('seo_redirects', 'select=from_path,to_path,status&is_enabled=eq.true&limit=1000'); } catch { /* redirects are optional */ }
}
if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
  try {
    const [s] = await rest('seo_settings', 'select=*&limit=1'); if (s) settings = { ...settings, ...s };
    overrides = await rest('seo_pages', 'select=*');
    posts = await rest('blog_posts', 'select=slug,title,excerpt,body,author_name,published_at,seo_title,seo_description,cover_url&status=eq.published&order=published_at.desc&limit=500');
    try { await loadCatalogue(); console.log(`prerender: loaded ${catalogue.programs.length} program(s), ${catalogue.resources.length} resource(s) and ${catalogue.universities.size} university page(s)`); }
    catch (e) { catalogue = { scholarships: [], programs: [], resources: [], universities: new Map(), uniPrograms: [], lastmod: new Map(), redirects: [] }; problems.push(`could not read the program/resource/university catalogue (${e.message})`); console.warn(`prerender: could not read the program/resource catalogue (${e.message}).`); }
    console.log(`prerender: loaded SEO settings, ${overrides.length} page override(s) and ${posts.length} published post(s) from Supabase`);
  } catch (e) { problems.push(`could not read SEO settings from Supabase (${e.message})`); console.warn(`prerender: could not read SEO settings from Supabase (${e.message}). Using the defaults in the repository.`); }
} else { problems.push('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set, so no university, program, resource, scholarship or blog page can be written'); console.log('prerender: no Supabase variables, using the defaults in the repository'); }

// On Netlify the build always knows the site's own address (URL), so canonical links, the sitemap and robots.txt do not depend on a hand-set variable.
const site = (env.VITE_SITE_URL || settings.site_url || (env.NETLIFY === 'true' ? env.URL : '') || '').replace(/\/$/, '') || null;
if (!site) problems.push('no site address (VITE_SITE_URL, SEO settings or Netlify URL)');
if (!site) console.warn('prerender: no site address (VITE_SITE_URL or SEO settings). Canonical links, sitemap.xml and the robots.txt sitemap line are skipped.');

// dist/app-shell.html is the neutral app shell (empty #root) served for sign-in, dashboards and event screens. The prerendered home page becomes
// dist/index.html, so "/" is a plain file. (A "/ → /_home.html 200" rewrite does NOT work on Netlify: a rewrite never shadows an existing file,
// and "/" always has index.html, so visitors and Googlebot received the empty shell with the generic title instead of the home page.)
const shellFile = join(dist, 'app-shell.html');
if (!existsSync(shellFile)) writeFileSync(shellFile, readFileSync(join(dist, 'index.html'), 'utf8'));
const template = readFileSync(shellFile, 'utf8');
const index = [];
// Blog: a listing page and one page per published post (text only, never HTML).
const blocks = (t) => blocksToHtml(parseBlocks(t));
const all = { ...pages, '/blog': { title: 'Blog — DAIRA', description: 'News, guidance and stories from the DAIRA community.', h1: 'Blog', lead: 'News, guidance and stories from the DAIRA community.', sections: [], noindex: posts.length === 0, extra: posts.map((x) => `<h2><a href="/blog/${esc(x.slug)}">${esc(x.title)}</a></h2>${x.excerpt ? `<p>${esc(x.excerpt)}</p>` : ''}`).join('') } };
for (const x of posts) all[`/blog/${x.slug}`] = { title: x.seo_title || `${x.title} — DAIRA`, description: x.seo_description || x.excerpt || '', h1: x.title, lead: `${x.author_name}${x.published_at ? ' · ' + x.published_at.slice(0, 10) : ''}`, sections: [], extra: blocks(x.body), article: x };
const ul = (a) => (a && a.length ? `<ul>${a.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const sec = (h, a) => (a && a.length ? `<h2>${esc(h)}</h2>${ul(a)}` : '');
const para = (h, t) => (t ? `<h2>${esc(h)}</h2><p>${esc(t)}</p>` : '');
const http = (u) => (typeof u === 'string' && /^https?:\/\/[^\s]+$/i.test(u) ? u : null);
if (catalogue.programs.length) {
  all['/programs'] = { title: 'University programs in Pakistan — DAIRA', description: 'Plain-language guides to common university programs.', h1: 'University programs', lead: 'General guidance on fields of study. Confirm fees, deadlines and requirements on each university\'s own page.', sections: [], extra: `<ul>${catalogue.programs.map((x) => `<li><a href="/programs/${esc(x.slug)}">${esc(x.name)}</a> — ${esc(x.short_description)}</li>`).join('')}</ul>` };
  for (const x of catalogue.programs) {
    all[`/programs/${x.slug}`] = { title: x.seo_title || `${x.name} in Pakistan: what it is and where to study — DAIRA`, description: x.seo_description || x.short_description, h1: x.name, lead: x.short_description,
      sections: [], extra: para('Overview', x.overview) + para('Who can usually apply', x.eligibility_guidance) + sec('Career paths', x.career_paths) + sec('Typical subjects', x.core_subjects) +
        (x.universities?.length ? `<h2>Where it is listed</h2><ul>${x.universities.map((u) => `<li><a href="/universities/${esc(u.slug)}/programs/${esc(x.slug)}">${esc(u.name)}</a></li>`).join('')}</ul>` : '') +
        (x.faqs?.length ? `<h2>Common questions</h2>${x.faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}` : ''),
      ld: site ? { '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ['Programs', '/programs'], [x.name, `/programs/${x.slug}`]].map(([n, pa], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: site + pa })) }, { '@type': 'WebPage', name: x.name, description: x.short_description, url: site + `/programs/${x.slug}` }, ...(x.faqs?.length ? [{ '@type': 'FAQPage', mainEntity: x.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : [])] } : null };
  }
  // A program at a university: the real offering details from the database. When a pairing has no public offering rows the page is
  // written as noindex and left out of the sitemap, because a page that only links elsewhere is thin content, not a page worth indexing.
  const upMap = new Map(catalogue.uniPrograms.map((e) => [e.key, e.d]));
  const OFFER = [['Degree', 'degree'], ['Level', 'level'], ['Duration', 'duration'], ['Study mode', 'study_mode'], ['Admission session', 'admission_session'], ['Eligibility', 'eligibility_note'], ['Eligibility detail', 'eligibility_detail'], ['Required subjects', 'required_subjects'], ['Minimum marks', 'minimum_marks'], ['Admission test', 'admission_test'], ['Accepted alternatives', 'accepted_alternatives'], ['Fees (as stated by the university)', 'fee_note'], ['Financial aid', 'aid_note'], ['Recognition', 'recognition_note']];
  const val = (v) => (Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : String(v));
  for (const x of catalogue.programs) for (const u of x.universities ?? []) {
    const d = upMap.get(`${u.slug}/${x.slug}`);
    const offers = d?.offerings ?? [];
    const rows = (o) => OFFER.filter(([, k]) => val(o[k]).trim()).map(([l, k]) => `<dt>${esc(l)}</dt><dd>${esc(val(o[k]))}</dd>`).join('');
    const body = offers.map((o) => `<h2>${esc(val(o.official_title) || val(o.name))}${o.campus ? ' — ' + esc(val(o.campus)) : ''}</h2><dl>${rows(o)}</dl>` +
      `<p>${o.last_verified_on ? 'Verified ' + esc(val(o.last_verified_on)) : 'Not yet verified'}.${http(o.program_url) ? ` <a href=\"${esc(o.program_url)}\" rel=\"noopener noreferrer\">Program page</a>` : ''}${http(o.admission_url) ? ` <a href=\"${esc(o.admission_url)}\" rel=\"noopener noreferrer\">Admission page</a>` : ''}</p>`).join('');
    const hasFacts = offers.some((o) => OFFER.some(([, k]) => val(o[k]).trim()));
    all[`/universities/${u.slug}/programs/${x.slug}`] = { title: `${x.name} at ${u.name} — DAIRA`, description: `What is listed for ${x.name} at ${u.name}, with sources and verification dates. Confirm details on the official page.`, h1: `${x.name} at ${u.name}`, lead: 'Confirm details on the official page: fees, seats, deadlines and requirements change each intake.', sections: [], noindex: !hasFacts,
      extra: body + `<p><a href=\"/programs/${esc(x.slug)}\">About ${esc(x.name)}</a> · <a href=\"/universities/${esc(u.slug)}\">All programs at ${esc(u.name)}</a></p>` };
  }
}
if (catalogue.universities.size) {
  const SECTOR = { public: 'Public', private: 'Private' };
  const place = (u) => [u.city, u.province, SECTOR[u.sector]].filter(Boolean).join(' · ');
  const list = [...catalogue.universities.values()].sort((x, y) => x.name.localeCompare(y.name));
  all['/universities'] = { title: 'Universities in Pakistan: directory with admission links — DAIRA', description: `Browse ${list.length} universities in Pakistan with official admission, programme and scholarship links, entry tests and deadline status.`, h1: 'Universities in Pakistan', lead: 'Official admission links, programmes, scholarships and deadline status for each university. Details change every intake: confirm on the university\'s own site.', sections: [], extra: `<ul>${list.map((u) => `<li><a href="/universities/${esc(u.slug)}">${esc(u.name)}</a>${place(u) ? ' — ' + esc(place(u)) : ''}</li>`).join('')}</ul>` };
  const DL = { open_now: 'Admissions open now', announced_upcoming: 'Upcoming intake announced', expected_window: 'Expected window (not announced)', not_announced: 'No intake announced', closed: 'Applications closed', reported: 'Reported by secondary sources' };
  for (const u of list) {
    const links = [['Official website', u.website], ['Admissions', u.admissions_url], ['Programmes', u.programs_url], ['Fees', u.fees_url], ['Scholarships', u.scholarships_url]].filter(([, h]) => http(h));
    const dl = (u.deadlines ?? [])[0];
    const desc = `${u.name}${u.city ? ' in ' + u.city : ''}: official admission links${u.entry_test ? ', entry test' : ''}${u.scholarships?.length ? ', scholarships' : ''} and deadline status. Always confirm on the university's own site.`;
    all[`/universities/${u.slug}`] = { title: `${u.name}: admissions, programmes and scholarships — DAIRA`, description: desc.slice(0, 300), h1: u.name, lead: place(u),
      sections: [], extra: (links.length ? `<h2>Official links</h2><ul>${links.map(([n, h]) => `<li><a href="${esc(h)}" rel="noopener noreferrer">${esc(n)}</a></li>`).join('')}</ul>` : '') +
        para('Entry test', u.entry_test) +
        (dl ? `<h2>Admission deadlines</h2><p>${esc(DL[dl.status] ?? dl.status)}${dl.intake ? ' — ' + esc(dl.intake) : ''}${dl.key_dates ? '. ' + esc(dl.key_dates) : ''}${dl.checked_on ? ` (checked ${esc(String(dl.checked_on))})` : ''}</p>` : '') +
        ((u.programs ?? []).length ? `<h2>Programmes listed</h2><ul>${u.programs.map((q) => `<li>${q.family_slug ? `<a href="/universities/${esc(u.slug)}/programs/${esc(q.family_slug)}">${esc(q.name)}</a>` : esc(q.name)}${q.campus ? ' — ' + esc(q.campus) : ''}</li>`).join('')}</ul>` : '') +
        ((u.scholarships ?? []).length ? `<h2>Scholarships and financial aid</h2><ul>${u.scholarships.map((q) => `<li>${esc(q.name)}</li>`).join('')}</ul>` : '') +
        '<p>DAIRA collects this information from the sources linked on the page and does not guarantee it. Confirm fees, dates and requirements with the university.</p>',
      ld: site ? { '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ['Universities', '/universities'], [u.name, `/universities/${u.slug}`]].map(([n, pa], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: site + pa })) }, { '@type': 'CollegeOrUniversity', name: u.name, url: http(u.website) ?? undefined, address: { '@type': 'PostalAddress', addressLocality: u.city ?? undefined, addressRegion: u.province ?? undefined, addressCountry: 'PK' } }] } : undefined };
  }
}
if (catalogue.scholarships.length) {
  all['/scholarships'] = { title: 'Scholarships at universities in Pakistan — DAIRA', description: `Browse ${catalogue.scholarships.length} scholarship records from universities in Pakistan, with the source and the status each one reports. Confirm eligibility and deadlines with the provider.`, h1: 'Scholarships', lead: 'Scholarship records collected from university sources. Each shows where it came from and what that source says about its status. Confirm details with the provider before you apply.', sections: [],
    extra: `<ul>${catalogue.scholarships.map((x) => `<li>${esc(x.name)} — <a href="/universities/${esc(x.university_slug)}">${esc(x.university_name)}</a></li>`).join('')}</ul>` };
}
if (catalogue.resources.length) {
  all['/resources'] = { title: 'Free learning resources for students — DAIRA', description: 'A curated library of admission-test preparation, study materials and career guidance.', h1: 'Learning resources', lead: 'Links and files that may help you prepare. Confirm availability and cost on the provider\'s site.', sections: [], extra: `<ul>${catalogue.resources.map((r) => `<li><a href="/resources/${esc(r.slug)}">${esc(r.title)}</a> — ${esc(r.short_description)}</li>`).join('')}</ul>` };
  for (const r of catalogue.resources) all[`/resources/${r.slug}`] = { title: r.seo_title || `${r.title} — DAIRA resources`, description: r.seo_description || r.short_description, h1: r.title, lead: r.short_description, sections: [], extra: para('About this resource', r.description) + (http(r.url) ? `<p><a href="${esc(r.url)}" rel="noopener noreferrer">Open the resource</a></p>` : '') };
}
// A listing the app has a route for must still answer 200 with real HTML, even when it is empty. Empty listings are noindex and stay out of the sitemap.
const stub = (path, title, h1) => { if (!all[path]) all[path] = { title, description: `${h1}: nothing is published here yet.`, h1, lead: 'Nothing is published here yet. Please check back soon.', sections: [], noindex: true }; };
stub('/programs', 'University programs in Pakistan — DAIRA', 'University programs'); stub('/universities', 'Universities in Pakistan — DAIRA', 'Universities in Pakistan');
stub('/scholarships', 'Scholarships at universities in Pakistan — DAIRA', 'Scholarships'); stub('/resources', 'Free learning resources for students — DAIRA', 'Learning resources');
if (env.VITE_SUPABASE_URL && !catalogue.universities.size) problems.push('no published universities were read from Supabase');
if (all['/']) all['/'].extra = (all['/'].extra ?? '') + `<h2>Frequently asked questions</h2>${JSON.parse(readFileSync(join(root, 'src/content/homeFaqs.json'), 'utf8')).map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}`;
const sameAs = [settings.twitter_handle ? `https://x.com/${String(settings.twitter_handle).replace(/^@/, '')}` : null, settings.facebook_url, settings.instagram_url, settings.github_url, settings.whatsapp_url].filter(Boolean);
if (site && all['/']) all['/'].ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: settings.organization_name || 'DAIRA', url: site + '/', slogan: 'Connecting Potential. Creating Possibilities.', ...(settings.logo_url ? { logo: settings.logo_url } : {}), ...(sameAs.length ? { sameAs } : {}) }, { '@type': 'WebSite', name: 'DAIRA', url: site + '/', potentialAction: { '@type': 'SearchAction', target: `${site}/universities?q={search_term_string}`, 'query-input': 'required name=search_term_string' } }, { '@type': 'FAQPage', mainEntity: JSON.parse(readFileSync(join(root, 'src/content/homeFaqs.json'), 'utf8')).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] };
for (const [path, p] of Object.entries(all)) {
  const o = overrides.find((x) => x.path === path) ?? {};
  const title = o.title || p.title, desc = o.description || p.description || settings.default_description || '';
  const noindex = !!o.noindex || !!p.noindex, img = o.og_image || settings.default_og_image;
  const canon = site && !noindex ? site + (o.canonical_path || path) : null;
  const ld = o.json_ld ?? p.ld ?? (p.article && site ? { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.article.title, datePublished: p.article.published_at, author: { '@type': 'Person', name: p.article.author_name }, mainEntityOfPage: site + path, ...(p.article.cover_url ? { image: p.article.cover_url } : {}) } : null) ?? (path === '/' && site ? { '@context': 'https://schema.org', '@type': 'Organization', name: settings.organization_name || settings.site_name, url: site, ...(settings.logo_url ? { logo: settings.logo_url } : {}) } : null);
  const head = [
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(desc)}" />`,
    noindex ? '<meta name="robots" content="noindex, nofollow" />' : '',
    canon ? `<link rel="canonical" href="${esc(canon)}" />` : '',
    `<meta property="og:title" content="${esc(title)}" />`, `<meta property="og:description" content="${esc(desc)}" />`, '<meta property="og:type" content="website" />', `<meta property="og:site_name" content="${esc(settings.site_name)}" />`,
    canon ? `<meta property="og:url" content="${esc(canon)}" />` : '', img ? `<meta property="og:image" content="${esc(img)}" />` : '',
    `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}" />`, settings.twitter_handle ? `<meta name="twitter:site" content="${esc(settings.twitter_handle)}" />` : '',
    settings.google_verification ? `<meta name="google-site-verification" content="${esc(settings.google_verification)}" />` : '', settings.bing_verification ? `<meta name="msvalidate.01" content="${esc(settings.bing_verification)}" />` : '',
    ld ? `<script type="application/ld+json" data-seo-ld>${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n    ');
  const body = `<div id="root"><main style="max-width:48rem;margin:0 auto;padding:2rem 1rem;font-family:var(--font-primary)"><h1>${esc(p.h1)}</h1><p>${esc(p.lead)}</p>` +
    (p.sections ?? []).map((s) => `<h2>${esc(s.h2)}</h2>${(s.body ?? []).map((t) => `<p>${esc(t)}</p>`).join('')}${s.bullets ? `<ul>${s.bullets.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`).join('') +
    (p.extra ?? '') + `<p><a href="/register">Join DAIRA free</a> · <a href="/login">Sign in</a></p></main></div>`;
  let html = template.replace(/<title>[\s\S]*?<\/title>\s*/, '').replace(/<meta name="description"[^>]*>\s*/, '').replace('</head>', `  ${head}\n  </head>`).replace('<div id="root"></div>', body);
  if (path === '/') writeFileSync(join(dist, 'index.html'), html);
  else { const dir = join(dist, path); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'index.html'), html); }
  if (!noindex) index.push(path);
}

if (site) {
  const urls = index.map((p) => { const lm = catalogue.lastmod.get(p); return `  <url><loc>${esc(site + (p === '/' ? '/' : p))}</loc>${lm ? `<lastmod>${esc(String(lm).slice(0, 10))}</lastmod>` : ''}</url>`; }).join('\n');
  writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
}
// Permanent redirects for Netlify / Cloudflare Pages (_redirects). The first matching rule wins, so the generated 301s go BEFORE the
// single-page-app rules already in public/_redirects, which are kept untouched. Re-running never duplicates the block.
const goodPath = (x) => typeof x === 'string' && /^\/[A-Za-z0-9/_.-]*$/.test(x);
const redirectRows = catalogue.redirects.filter((r) => goodPath(r.from_path) && goodPath(r.to_path) && r.from_path !== r.to_path);
if (redirectRows.length) {
  const file = join(dist, '_redirects');
  const existing = existsSync(file) ? readFileSync(file, 'utf8').replace(/# BEGIN generated redirects[\s\S]*?# END generated redirects\n?/, '') : '';
  const block = ['# BEGIN generated redirects (from the seo_redirects table at build time)', ...redirectRows.map((r) => `${r.from_path}  ${r.to_path}  ${r.status === 302 ? 302 : 301}`), '# END generated redirects', ''].join('\n');
  writeFileSync(file, block + existing);
  console.log(`prerender: added ${redirectRows.length} redirect(s) to _redirects, ahead of the app rules`);
}
const robots = ['User-agent: *', 'Allow: /', 'Disallow: /app', 'Disallow: /events/*/registration/', 'Disallow: /login', 'Disallow: /register', 'Disallow: /forgot-password', 'Disallow: /reset-password', 'Disallow: /verify', 'Disallow: /sign-out', 'Disallow: /session-expired', 'Disallow: /suspended', 'Disallow: /unauthorized', ...(site ? ['', `Sitemap: ${site}/sitemap.xml`] : [])].join('\n') + '\n';
writeFileSync(join(dist, 'robots.txt'), robots);
// 404.html: Netlify serves it with a real 404 status for any address that is neither a file nor a known app screen (see public/_redirects).
// It keeps the app bundle, so people still get the site and the in-app redirect lookup; search engines get the 404 status and noindex.
{
  const nfBody = '<div id="root"><main style="max-width:48rem;margin:0 auto;padding:2rem 1rem;font-family:var(--font-primary)"><h1>Page not found</h1><p>This page does not exist or has been removed.</p><p><a href="/">Home</a> · <a href="/universities">Universities</a> · <a href="/scholarships">Scholarships</a> · <a href="/programs">Programs</a> · <a href="/resources">Resources</a> · <a href="/mentors">Mentors</a></p></main></div>';
  const nf = template.replace(/<title>[\s\S]*?<\/title>\s*/, '').replace(/<meta name="description"[^>]*>\s*/, '').replace('</head>', '  <title>Page not found — DAIRA</title>\n    <meta name="robots" content="noindex, nofollow" />\n  </head>').replace('<div id="root"></div>', nfBody);
  writeFileSync(join(dist, '404.html'), nf);
}
console.log(`prerender: wrote ${Object.keys(all).length} page(s)${site ? ', sitemap.xml' : ''} and robots.txt`);
if (problems.length) {
  console.error(`\nprerender: ${problems.length} problem(s) that leave pages out of this build:`);
  for (const x of problems) console.error(`  - ${x}`);
  if (strict) { console.error('prerender: strict mode, failing the build so a broken site is never published over a working one. Set the missing values or fix the cause, then redeploy.'); process.exit(1); }
}
