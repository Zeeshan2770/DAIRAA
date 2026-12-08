export type MeetingProvider = 'teams' | 'zoom' | 'google_meet';

export const PROVIDER_LABEL: Record<MeetingProvider, string> = {
  teams: 'Microsoft Teams',
  zoom: 'Zoom',
  google_meet: 'Google Meet',
};

type Rule = { hosts: (h: string) => boolean; path?: RegExp };

// Strict allow-list. Anything not matching is rejected, never embedded or opened.
const RULES: Record<MeetingProvider, Rule> = {
  teams: {
    hosts: (h) => h === 'teams.microsoft.com' || h === 'teams.live.com' || h === 'teams.microsoft.us',
    path: /^\/(l\/meetup-join|meet|meetup-join)\//,
  },
  zoom: {
    hosts: (h) => h === 'zoom.us' || h.endsWith('.zoom.us') || h === 'zoomgov.com' || h.endsWith('.zoomgov.com'),
    path: /^\/(j|w|wc\/join|my)\//,
  },
  google_meet: {
    hosts: (h) => h === 'meet.google.com',
    path: /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$|^\/lookup\//i,
  },
};

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };

export function validateMeetingUrl(provider: MeetingProvider, raw: string): UrlCheck {
  const input = raw.trim();
  if (!input) return { ok: false, reason: 'Enter the meeting invitation link.' };
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return { ok: false, reason: 'That is not a valid URL.' };
  }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Meeting links must use https.' };
  if (u.username || u.password) return { ok: false, reason: 'Links containing credentials are not allowed.' };
  const host = u.hostname.toLowerCase();
  const rule = RULES[provider];
  if (!rule.hosts(host)) return { ok: false, reason: `This is not an official ${PROVIDER_LABEL[provider]} link.` };
  if (rule.path && !rule.path.test(u.pathname)) {
    return { ok: false, reason: `This does not look like a ${PROVIDER_LABEL[provider]} meeting invitation.` };
  }
  return { ok: true, url: u.toString() };
}

/** Detect provider from a pasted link so the form can auto-select it. */
export function detectProvider(raw: string): MeetingProvider | null {
  for (const p of Object.keys(RULES) as MeetingProvider[]) {
    if (validateMeetingUrl(p, raw).ok) return p;
  }
  return null;
}

/**
 * Embedding is off by default. Teams, Zoom and Google Meet send frame-blocking headers
 * for ordinary invitation URLs, so we always offer the external join action and only
 * enable embed when an admin has explicitly approved a provider adapter.
 */
export function embeddingSupported(_provider: MeetingProvider): boolean {
  return false;
}

/** Validate generic external profile links used by the credit box. */
export function validateExternalLink(raw: string): UrlCheck {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'Only http(s) links are allowed.' };
    if (u.username || u.password) return { ok: false, reason: 'Links containing credentials are not allowed.' };
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, reason: 'That is not a valid URL.' };
  }
}

/** A class can offer any number of links. Zoom, Meet and Teams are checked against the real provider; YouTube too; "other" is any https address. */
export type PlatformKind = MeetingProvider | 'youtube' | 'other';
export const PLATFORM_KINDS: PlatformKind[] = ['zoom', 'google_meet', 'teams', 'youtube', 'other'];
export const PLATFORM_LABEL: Record<PlatformKind, string> = { ...PROVIDER_LABEL, youtube: 'YouTube Live', other: 'Other / custom' };
export const PLATFORM_DEFAULT_NAME: Record<PlatformKind, string> = { ...PROVIDER_LABEL, youtube: 'YouTube Live', other: '' };

export function validatePlatformUrl(kind: PlatformKind, raw: string): UrlCheck {
  if (kind === 'zoom' || kind === 'teams' || kind === 'google_meet') return validateMeetingUrl(kind, raw);
  const input = raw.trim();
  if (!input) return { ok: false, reason: 'Enter the meeting link.' };
  let u: URL;
  try { u = new URL(input); } catch { return { ok: false, reason: 'That is not a valid URL.' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Meeting links must use https.' };
  if (u.username || u.password) return { ok: false, reason: 'Links containing credentials are not allowed.' };
  if (kind === 'youtube') {
    const h = u.hostname.toLowerCase();
    if (!/^(www\.|m\.)?(youtube\.com|youtu\.be)$/.test(h)) return { ok: false, reason: 'This is not a YouTube link.' };
  }
  return { ok: true, url: u.toString() };
}

/** Pick the platform kind a pasted link belongs to, so the form can fill it in. */
export function detectPlatform(raw: string): PlatformKind | null {
  const p = detectProvider(raw);
  if (p) return p;
  return validatePlatformUrl('youtube', raw).ok ? 'youtube' : null;
}

/** "Join via Zoom", "Watch on YouTube", "Join via <custom name>". */
export function joinVerb(kind: PlatformKind, name: string): string {
  return kind === 'youtube' ? `Watch on ${name || 'YouTube'}` : `Join via ${name}`;
}

/** The class keeps one of the three built-in providers for reminders and tips: the primary's if it is one, else the first that is one. */
export function classProvider<T extends { platform_kind: PlatformKind; is_primary?: boolean }>(links: T[], fallback: MeetingProvider): MeetingProvider {
  const isProv = (k: PlatformKind): k is MeetingProvider => k === 'zoom' || k === 'teams' || k === 'google_meet';
  const prim = links.find((l) => l.is_primary) ?? links[0];
  if (prim && isProv(prim.platform_kind)) return prim.platform_kind;
  const first = links.find((l) => isProv(l.platform_kind));
  return first ? (first.platform_kind as MeetingProvider) : fallback;
}
