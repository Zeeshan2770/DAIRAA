/** Shared labels and small helpers for the public programme, university and resource pages. Nothing here invents data. */
export const DISCIPLINES: Record<string, string> = {
  medical_health: 'Medical and health', computing: 'Computing and IT', engineering: 'Engineering', business: 'Business and management',
  social_sciences: 'Social sciences', natural_sciences: 'Natural sciences', architecture_design: 'Architecture and design', agriculture_veterinary: 'Agriculture and veterinary', other: 'Other',
};
export const RESOURCE_CATEGORIES: Record<string, string> = {
  admission_prep: 'Admission preparation', academic_learning: 'Academic learning', program_prep: 'Programme preparation', study_materials: 'Study materials', career_development: 'Career development', financial_guidance: 'Financial guidance',
};
export const RESOURCE_TYPES: Record<string, string> = {
  pdf: 'PDF', video: 'Video', course: 'Course', website: 'Website', article: 'Article', practice_test: 'Practice test', past_paper: 'Past paper', notes: 'Notes', book_reference: 'Book or reference', tool: 'Tool', downloadable_file: 'Downloadable file', external_collection: 'External collection', roadmap: 'Roadmap',
};
export const ACCESS_LABEL: Record<string, string> = { free: 'Free', free_signup: 'Free (sign-up may be required)', paid: 'Paid', unknown: 'Cost not confirmed' };
export const AVAILABILITY_LABEL: Record<string, string> = {
  available: 'Offered (per the source below)', not_published: 'Not published by the university', not_verified: 'Not yet verified', awaiting_confirmation: 'Awaiting confirmation', previous_cycle: 'Listed for a previous cycle',
};
export const LEVEL_LABEL = (v?: string | null) => (v ? v.replace(/_/g, ' ') : '');

export function sourceLabel(t?: string | null): string {
  return t === 'official' ? 'Official university source' : 'Secondary source — confirm with the university';
}
export function linkStatus(verification?: string | null, checked?: string | null): { text: string; tone: 'ok' | 'warn' | 'muted' } {
  if (verification === 'link_ok') return { text: checked ? `Link checked ${checked}` : 'Link checked', tone: 'ok' };
  if (verification === 'link_broken') return { text: 'Link reported broken', tone: 'warn' };
  if (verification === 'needs_review') return { text: 'Under review', tone: 'warn' };
  return { text: 'Link not yet checked', tone: 'muted' };
}
export function isHttpUrl(u?: string | null): u is string { return !!u && /^https?:\/\/[^\s]+$/i.test(u); }
/** Storage path (resources/...) to a public URL on the library-files bucket. Returns null when Supabase is not configured. */
export function libraryFileUrl(path: string | null | undefined, base: string | undefined = import.meta.env.VITE_SUPABASE_URL): string | null {
  if (!path || !base || !/^resources\/[a-z0-9][a-z0-9/_.-]+$/.test(path) || path.includes('..')) return null;
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/library-files/${path}`;
}
export function breadcrumbLd(base: string, items: Array<[string, string]>) {
  return { '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: base + path })) };
}
export function faqLd(faqs: Array<{ q: string; a: string }>) {
  return faqs.length ? { '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) } : null;
}
export function graphLd(...nodes: Array<Record<string, unknown> | null>) { return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) }; }
