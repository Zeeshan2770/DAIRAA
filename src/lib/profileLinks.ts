/** Social links on a profile. The database enforces the same rules; this gives people a clear message before they save. */
export type LinkPlatform = 'linkedin' | 'github' | 'x' | 'instagram' | 'facebook' | 'youtube' | 'tiktok' | 'behance' | 'medium' | 'website';

export const LINK_PLATFORMS: { value: LinkPlatform; label: string; example: string }[] = [
  { value: 'linkedin', label: 'LinkedIn', example: 'https://www.linkedin.com/in/your-name' },
  { value: 'github', label: 'GitHub', example: 'https://github.com/your-name' },
  { value: 'x', label: 'X (Twitter)', example: 'https://x.com/your-name' },
  { value: 'instagram', label: 'Instagram', example: 'https://www.instagram.com/your-name' },
  { value: 'facebook', label: 'Facebook', example: 'https://www.facebook.com/your-name' },
  { value: 'youtube', label: 'YouTube', example: 'https://www.youtube.com/@your-name' },
  { value: 'tiktok', label: 'TikTok', example: 'https://www.tiktok.com/@your-name' },
  { value: 'behance', label: 'Behance', example: 'https://www.behance.net/your-name' },
  { value: 'medium', label: 'Medium', example: 'https://medium.com/@your-name' },
  { value: 'website', label: 'Website or portfolio', example: 'https://your-site.example' },
];
export const MAX_LINKS = 8;

const HOSTS: Record<Exclude<LinkPlatform, 'website'>, RegExp> = {
  linkedin: /^([a-z0-9-]+\.)?linkedin\.com$/,
  github: /^(www\.)?github\.com$/,
  x: /^(www\.|mobile\.)?(x|twitter)\.com$/,
  instagram: /^(www\.)?instagram\.com$/,
  facebook: /^(www\.|m\.|web\.)?(facebook\.com|fb\.com)$/,
  youtube: /^(www\.|m\.)?(youtube\.com|youtu\.be)$/,
  tiktok: /^(www\.|m\.)?tiktok\.com$/,
  behance: /^(www\.)?behance\.net$/,
  medium: /^([a-z0-9-]+\.)?medium\.com$/,
};

/** Returns the cleaned address, or an error message in plain words. A bare address such as "github.com/me" gets https:// added. */
export function checkLink(platform: LinkPlatform, raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let s = raw.trim();
  if (!s) return { ok: false, error: 'Paste the address of your profile.' };
  if (/^http:\/\//i.test(s)) return { ok: false, error: 'Use a secure address that starts with https://.' };
  if (!/^https:\/\//i.test(s)) { if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return { ok: false, error: 'Use a normal web address that starts with https://.' }; s = `https://${s}`; }
  if (s.length > 300 || /\s/.test(s)) return { ok: false, error: 'That address is too long or contains spaces.' };
  let u: URL;
  try { u = new URL(s); } catch { return { ok: false, error: 'That is not a valid web address.' }; }
  if (u.username || u.password) return { ok: false, error: 'Remove the user name or password from the address.' };
  const host = u.hostname.toLowerCase();
  if (platform === 'website') {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^[0-9.]+$/.test(host)) return { ok: false, error: 'Enter a website address such as https://your-site.example.' };
  } else if (!HOSTS[platform].test(host)) {
    const label = LINK_PLATFORMS.find((p) => p.value === platform)!.label;
    return { ok: false, error: `That does not look like a ${label} address. It should look like ${LINK_PLATFORMS.find((p) => p.value === platform)!.example}.` };
  }
  return { ok: true, url: u.toString() };
}

export function platformLabel(p: string) { return LINK_PLATFORMS.find((x) => x.value === p)?.label ?? 'Link'; }

/** An honest completeness measure: each item is something the person can actually do on this page. */
export function profileCompleteness(p: { full_name: string; photo: boolean; headline: string; bio: string; city: string; country: string; institution: string; skills: number; links: number; isMinor: boolean }) {
  const items: { label: string; done: boolean }[] = [
    { label: 'Add your name', done: p.full_name.trim().length >= 2 },
    { label: 'Upload a photo', done: p.photo },
    { label: 'Write a headline', done: p.headline.trim().length > 0 },
    { label: 'Write a short bio', done: p.bio.trim().length >= 20 },
    { label: 'Add your country', done: !!p.country },
    { label: 'Add your school or organisation', done: !!p.institution.trim() },
    { label: 'Add a few skills', done: p.skills >= 3 },
    ...(p.isMinor ? [] : [{ label: 'Add a social link', done: p.links > 0 }]),
  ];
  const done = items.filter((i) => i.done).length;
  return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
}
