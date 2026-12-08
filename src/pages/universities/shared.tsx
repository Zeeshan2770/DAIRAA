import { ExternalLink, Lock, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cx } from '@/ui/primitives';

export type Uni = {
  id: string; slug: string; name: string; city: string | null; province: string | null; sector: 'public' | 'private' | 'unknown'; category: string | null;
  established_year: number | null; website: string | null; admissions_url: string | null; programs_url: string | null; fees_url: string | null; scholarships_url: string | null;
  entry_test: string | null; contact: { purpose?: string | null; email?: string | null; phone?: string | null; address?: string | null; source?: string | null }[];
  campuses: { name: string; city: string | null; provisional?: boolean }[]; hec_status: string; verification: string; notes: string | null;
  sources: { url: string; type: string }[]; data_as_of: string | null;
};
export type Program = { id: string; name: string; degree: string | null; level: string | null; duration: string | null; campus: string | null; eligibility_note: string | null; listing_status: string | null; source_url: string | null; source_type: string };
export type Fee = { id: string; cycle: string | null; category: string | null; amount: number; currency: string; basis: string | null; note: string | null; source_url: string | null; source_type: string };
export type Scholarship = { id: string; name: string; kind: string | null; open_status: string; source_url: string | null; source_type: string; detail?: string | null; eligibility?: string | null; amount_text?: string | null; deadline_text?: string | null };
export type Deadline = { id: string; status: string; intake: string | null; key_dates?: string | null; source_url: string | null; source_type: string; checked_on: string | null };
export type Profile = { university: Uni; programs: Program[]; fees: Fee[]; fee_count: number; deadlines: Deadline[]; scholarships: Scholarship[]; detail_unlocked: boolean; scholarship_detail_unlocked: boolean };

export const CATEGORY: Record<string, string> = {
  engineering_tech: 'Engineering & technology', general_business_social: 'General, business & social sciences',
  medical_health: 'Medical & health', agriculture_veterinary_specialised: 'Agriculture, veterinary & specialised',
};
export const SECTOR: Record<string, string> = { public: 'Public', private: 'Private', unknown: 'Sector not confirmed' };
export const SOURCE: Record<string, string> = { official: 'Official source', secondary: 'Secondary source: confirm on the official site', unknown: 'Source not recorded' };
export const DEADLINE: Record<string, string> = { open_now: 'Reported open', announced_upcoming: 'Announced', expected_window: 'Expected window', not_announced: 'Nothing announced', closed: 'Closed', reported: 'Notice on file' };
export const OPEN: Record<string, string> = { open: 'Reported open', not_confirmed: 'Open status not confirmed', unknown: 'Status unknown' };
export const APP_STATUS: Record<string, string> = { planning: 'Planning', preparing: 'Preparing', applied: 'Applied', test_scheduled: 'Test scheduled', offer: 'Offer received', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' };
export const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad Capital Territory'];

export const errText = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong. Please try again.';
export const money = (n: number, cur = 'PKR') => `${cur} ${new Intl.NumberFormat('en-PK').format(n)}`;

export function Pill({ children, tone = 'plain' }: { children: React.ReactNode; tone?: 'plain' | 'good' | 'warn' }) {
  return <span className={cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', tone === 'good' && 'border-[#16A36A]/40 bg-[#16A36A]/10 text-[#0f7a4f]', tone === 'warn' && 'border-[#D99A25]/50 bg-[#D99A25]/10 text-[#8a5f0a]', tone === 'plain' && 'border-[var(--glass-border)] bg-[var(--card)]')}>{children}</span>;
}

export function SourceNote({ type, url }: { type: string; url?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]">
      {type === 'secondary' && <ShieldAlert className="h-3.5 w-3.5" aria-hidden />}{SOURCE[type] ?? SOURCE.unknown}
      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline">open <ExternalLink className="h-3 w-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>}
    </span>
  );
}

export function Locked({ what }: { what: string }) {
  return <p className="flex items-start gap-2 rounded-xl border border-dashed border-[var(--glass-border)] p-3 text-sm text-[var(--muted)]"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{what} is included in higher plans. <Link to="/app/membership" className="underline">See membership options</Link>.</span></p>;
}

export const Honesty = () => (
  <p className="rounded-xl border border-[var(--glass-border)] p-3 text-xs text-[var(--muted)]">
    This information comes from DAIRA research and is only partly verified. Fees, dates and programmes change. HEC recognition has not been confirmed for most institutions. Always check the university&rsquo;s official website before you apply or pay anything.
  </p>
);
