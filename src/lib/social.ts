// Social profile links: turns what an administrator types (a handle, a number or a pasted link) into the one link we store.
// Pure functions, tested in social.test.ts. The database has matching CHECK constraints (migration 0030).
export type SocialKey = 'x' | 'facebook' | 'instagram' | 'github' | 'whatsapp';
export type SocialSettings = { twitter_handle?: string | null; facebook_url?: string | null; instagram_url?: string | null; github_url?: string | null; whatsapp_url?: string | null };
export const SOCIALS: { key: SocialKey; label: string; placeholder: string; hint: string }[] = [
  { key: 'x', label: 'X (Twitter)', placeholder: '@daira or https://x.com/daira', hint: 'A handle or a link to the profile.' },
  { key: 'facebook', label: 'Facebook profile or page', placeholder: 'https://facebook.com/yourpage', hint: 'Paste the link to the profile or page.' },
  { key: 'instagram', label: 'Instagram', placeholder: '@daira or https://instagram.com/daira', hint: 'A handle or a link to the profile.' },
  { key: 'github', label: 'GitHub', placeholder: 'daira or https://github.com/daira', hint: 'A user or organisation, or a repository link.' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: '+92 300 0000000, or a channel / group invite link', hint: 'A number makes a wa.me link and shows that number publicly. A channel or group invite link does not.' },
];
export type Parsed = { url: string | null; handle?: string | null; error?: string };
const clean = (s: string) => s.trim().replace(/^<|>$/g, '');
const stripHost = (v: string, hosts: RegExp) => { const m = new RegExp(`^(?:https?://)?(?:www\\.|m\\.)?(?:${hosts.source})/(.+)$`, 'i').exec(v); return m ? m[1] : null; };

export function parseSocial(key: SocialKey, raw: string): Parsed {
  const v = clean(raw); if (!v) return { url: null, handle: null };
  if (key === 'x') {
    const tail = stripHost(v, /x\.com|twitter\.com/) ?? v; const h = tail.split(/[/?#]/)[0].replace(/^@/, '');
    return /^[A-Za-z0-9_]{1,15}$/.test(h) ? { url: `https://x.com/${h}`, handle: `@${h}` } : { url: null, error: 'Use a handle of up to 15 letters, numbers or underscores, like @daira.' };
  }
  if (key === 'instagram') {
    const tail = stripHost(v, /instagram\.com/) ?? v; const h = tail.split(/[/?#]/)[0].replace(/^@/, '');
    return /^[A-Za-z0-9._]{1,30}$/.test(h) ? { url: `https://www.instagram.com/${h}`, handle: `@${h}` } : { url: null, error: 'Use an Instagram handle like @daira (letters, numbers, dots and underscores).' };
  }
  if (key === 'github') {
    const tail = stripHost(v, /github\.com/) ?? v; const parts = tail.split(/[?#]/)[0].split('/').filter(Boolean);
    const [user, repo] = parts;
    if (!user || !/^[A-Za-z0-9-]{1,39}$/.test(user) || parts.length > 2 || (repo && !/^[A-Za-z0-9._-]{1,100}$/.test(repo))) return { url: null, error: 'Use a GitHub user or organisation like daira, or a link like github.com/daira/site.' };
    return { url: `https://github.com/${user}${repo ? '/' + repo : ''}` };
  }
  if (key === 'facebook') {
    const tail = stripHost(v, /facebook\.com|fb\.com/) ?? (/^[A-Za-z0-9.]{5,50}$/.test(v) ? v : null);
    if (!tail) return { url: null, error: 'Paste the link to the Facebook profile or page, like https://facebook.com/yourpage.' };
    const path = tail.replace(/^\/+/, '').slice(0, 200);
    return /^[A-Za-z0-9._/?=&%-]{2,200}$/.test(path) ? { url: `https://facebook.com/${path}` } : { url: null, error: 'That Facebook link has characters that are not allowed.' };
  }
  // whatsapp: a phone number, a channel link or a group invite link
  const link = /^(?:https?:\/\/)?(?:www\.)?(chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}|whatsapp\.com\/channel\/[A-Za-z0-9]{10,60}|wa\.me\/[0-9]{7,15})\/?(?:[?#].*)?$/i.exec(v);
  if (link) return { url: `https://${link[1]}` };
  const digits = v.replace(/[\s()+-]/g, '');
  if (/^\d{7,15}$/.test(digits) && !/[A-Za-z]/.test(v)) return { url: `https://wa.me/${digits}` };
  return { url: null, error: 'Use a number with its country code (like +92 300 0000000) or a WhatsApp channel or group invite link.' };
}

/** What the form shows for a saved setting. */
export function socialValue(key: SocialKey, s: SocialSettings): string {
  switch (key) { case 'x': return s.twitter_handle ?? ''; case 'facebook': return s.facebook_url ?? ''; case 'instagram': return s.instagram_url ?? ''; case 'github': return s.github_url ?? ''; case 'whatsapp': return s.whatsapp_url ?? ''; }
}
/** The public links, in a fixed order, skipping anything not set. */
export function socialLinks(s: SocialSettings | null | undefined): { key: SocialKey; label: string; url: string }[] {
  if (!s) return [];
  const x = s.twitter_handle ? parseSocial('x', s.twitter_handle).url : null;
  const rows: [SocialKey, string | null | undefined][] = [['facebook', s.facebook_url], ['instagram', s.instagram_url], ['x', x], ['whatsapp', s.whatsapp_url], ['github', s.github_url]];
  return rows.filter((r): r is [SocialKey, string] => !!r[1] && /^https:\/\//.test(r[1])).map(([key, url]) => ({ key, label: SOCIALS.find((o) => o.key === key)!.label.split(' ')[0], url }));
}
