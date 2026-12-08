import { PROVIDER_LABEL, type MeetingProvider } from '@/lib/meetingUrl';
import { cx } from '@/ui/primitives';

export type Session = {
  id: string; title: string; description: string | null; instructor_name: string | null; programme_id: string | null; cohort: string | null;
  provider: MeetingProvider; scheduled_at: string; duration_minutes: number; capacity: number | null; requires_registration: boolean;
  visibility: string; instructions: string | null; status: 'draft' | 'scheduled' | 'live' | 'completed' | 'cancelled';
  recording_url: string | null; recording_published: boolean; created_by: string; programmes?: { name: string } | null;
};

/** "Starting soon" is a display hint only. Live is never inferred from the clock; the host sets it. */
export function displayStatus(s: Pick<Session, 'status' | 'scheduled_at'>): { label: string; tone: string } {
  if (s.status === 'live') return { label: 'Live', tone: 'bg-[#B3303A] text-white' };
  if (s.status === 'cancelled') return { label: 'Cancelled', tone: 'bg-black/10 line-through' };
  if (s.status === 'completed') return { label: 'Completed', tone: 'bg-sage text-forest' };
  if (s.status === 'draft') return { label: 'Draft', tone: 'bg-black/10' };
  const mins = (new Date(s.scheduled_at).getTime() - Date.now()) / 60000;
  if (mins <= 30 && mins > -60) return { label: 'Starting soon', tone: 'bg-gold text-charcoal' };
  return { label: 'Scheduled', tone: 'bg-forest/10 text-forest' };
}

export function StatusPill({ s }: { s: Pick<Session, 'status' | 'scheduled_at'> }) {
  const d = displayStatus(s);
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', d.tone)}>{s.status === 'live' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />}{d.label}</span>;
}

export const providerLabel = (p: MeetingProvider) => PROVIDER_LABEL[p];
