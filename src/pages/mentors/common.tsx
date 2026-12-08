import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/hooks';
import { Banner, Button, Skeleton, cx } from '@/ui/primitives';

export const MENTOR_CATEGORIES = ['Academic', 'Admissions', 'Scholarships', 'Career', 'Technology', 'Personal development', 'Leadership', 'Entrepreneurship'];
export const FORMATS: Record<string, string> = { video: 'Video call', audio: 'Audio call', chat: 'Chat', in_person: 'In person' };

export const money = (cents: number, cur: string) => (cents === 0 ? 'Free' : `${cur} ${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);

export type BookingStatus = 'pending' | 'awaiting_payment' | 'payment_verification' | 'confirmed' | 'cancelled' | 'completed' | 'no_show' | 'refunded';
export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Waiting for mentor', awaiting_payment: 'Awaiting payment', payment_verification: 'Payment being verified', confirmed: 'Confirmed',
  cancelled: 'Cancelled', completed: 'Completed', no_show: 'No show', refunded: 'Refunded',
};
export const statusTone = (s: BookingStatus) => s === 'confirmed' || s === 'completed' ? 'bg-forest/15 text-forest' : s === 'cancelled' || s === 'no_show' || s === 'refunded' ? 'bg-black/10' : 'bg-gold/25';

export const fmtLong = (iso: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA').format(new Date(iso));
const dayLabel = (iso: string) => new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
const hm = (iso: string) => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA').format(d);

/** Open slots are computed by the database (working hours, notice, buffers, existing bookings). The browser only displays them. */
export function SlotPicker({ mentorId, serviceId, mentorTz, value, onChange }: { mentorId: string; serviceId: string; mentorTz?: string; value: string; onChange: (iso: string) => void }) {
  const [offset, setOffset] = useState(0);
  const slots = useAsync(async () => {
    if (!serviceId) return [] as string[];
    const from = new Date(); from.setDate(from.getDate() + offset * 14);
    const to = new Date(from); to.setDate(to.getDate() + 13);
    const { data, error } = await supabase.rpc('mentor_open_slots', { m: mentorId, svc: serviceId, d1: ymd(from), d2: ymd(to) });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as string[];
  }, [mentorId, serviceId, offset]);

  const groups = new Map<string, string[]>();
  (slots.data ?? []).forEach((s) => { const k = dayKey(s); groups.set(k, [...(groups.get(k) ?? []), s]); });

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium"><CalendarClock className="h-4 w-4" aria-hidden />Available times <span className="font-normal text-[var(--muted)]">(your local time{mentorTz ? `; mentor is in ${mentorTz}` : ''})</span></p>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))}>Earlier</Button>
          <Button type="button" variant="ghost" disabled={offset >= 5} onClick={() => setOffset((o) => o + 1)}>Later</Button>
        </div>
      </div>
      {slots.error && <Banner kind="error">{slots.error}</Banner>}
      {slots.loading && !slots.data ? <Skeleton className="h-24" />
        : groups.size === 0 ? <p className="rounded-xl border border-dashed border-[var(--glass-border)] p-4 text-sm text-[var(--muted)]">No open times in these two weeks. Try later dates.</p>
        : <div className="grid max-h-72 gap-3 overflow-y-auto pr-1">{[...groups.entries()].map(([k, list]) => (
          <div key={k}><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{dayLabel(list[0])}</p>
            <div className="flex flex-wrap gap-1.5">{list.map((s) => <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)} className={cx('min-h-[40px] rounded-lg border px-3 text-sm', value === s ? 'border-forest bg-forest text-ivory' : 'glass-solid hover:border-gold')}>{hm(s)}</button>)}</div></div>))}</div>}
    </div>
  );
}
