import { supabase } from './supabase';
import type { FormKey } from './eventForms';

export type Person = { role: string; name: string };
export type EventDetails = {
  kicker?: string; headline?: string; tagline?: string; purpose?: string; format_label?: string; duration_label?: string; platform_label?: string; timing_label?: string;
  people?: Person[]; topics?: string[]; footer_note?: string;
};
export type RegState = 'open' | 'full' | 'closed' | 'deadline_passed' | 'ended' | 'unavailable';
export type PublicEvent = {
  id: string; slug: string; title: string; description: string | null; event_type: string; starts_at: string; ends_at: string | null; start_time_tbd: boolean; timezone: string; location: string | null;
  capacity: number | null; spots_left: number | null; registration_mode: 'guest' | 'member' | 'both' | 'restricted'; registration_state: RegState; registration_deadline: string | null;
  guest_registration: boolean; member_registration: boolean; form_key: FormKey; details: EventDetails;
};
export type Joining = { released: boolean; join_url?: string | null; instructions?: string | null };
export type RegistrationView = {
  registration: { reference: string; status: string; registration_type: 'guest' | 'member'; first_name: string; registered_at: string; email_hint: string | null };
  event: PublicEvent; joining: Joining;
};
export type Failure = { ok: false; code: string; message: string; field?: string };
export type Registered = { ok: true; reference: string; access_token: string; first_name: string; registration_type: 'guest' | 'member'; event: PublicEvent };

const NETWORK: Failure = { ok: false, code: 'network', message: 'We could not reach the server. Check your connection and try again. Nothing was registered.' };
const SERVER: Failure = { ok: false, code: 'server', message: 'Something went wrong on our side. Nothing was registered. Please try again in a moment.' };

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T | Failure> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return /fetch|network|failed to/i.test(error.message) ? NETWORK : SERVER;
    return data as T | Failure;
  } catch { return NETWORK; }
}
export const isFailure = (r: unknown): r is Failure => !!r && typeof r === 'object' && (r as { ok?: unknown }).ok === false;

export async function fetchPublicEvents(): Promise<PublicEvent[]> {
  const { data, error } = await supabase.rpc('public_events'); if (error) throw new Error('We could not load the events. Please try again.');
  return (data ?? []) as PublicEvent[];
}
export async function fetchPublicEvent(slug: string): Promise<PublicEvent | null> {
  const { data, error } = await supabase.rpc('public_event', { p_slug: slug }); if (error) throw new Error('We could not load this event. Please try again.');
  return (data ?? null) as PublicEvent | null;
}
export const registerGuest = (payload: Record<string, unknown>) => call<Registered>('register_guest_for_event', { p: payload });
export const registerMember = (eventId: string, payload: Record<string, unknown>) => call<Registered>('register_member_for_event', { p_event: eventId, p: payload });
export const getRegistration = (reference: string, token: string) => call<{ ok: true } & RegistrationView>('get_event_registration', { p_reference: reference, p_token: token });
export const getMyRegistration = (eventId: string) => call<{ ok: true } & RegistrationView>('get_my_event_registration', { p_event: eventId });
export const findRegistration = (slug: string, reference: string, email: string) => call<{ ok: true; reference: string; access_token: string }>('find_event_registration', { p_slug: slug, p_reference: reference, p_email: email });
export const cancelRegistration = (reference: string, token: string) => call<{ ok: true }>('cancel_event_registration', { p_reference: reference, p_token: token });
export const cancelMyRegistration = (eventId: string) => call<{ ok: true }>('cancel_my_event_registration', { p_event: eventId });

/** Optional: asks the confirmation-email function to send. Resolves to true only when an email was really sent. */
export async function sendConfirmationEmail(reference: string, token: string): Promise<boolean> {
  try { const { data, error } = await supabase.functions.invoke('event-registration-email', { body: { reference, token, origin: window.location.origin } }); return !error && (data as { sent?: number })?.sent === 1; } catch { return false; }
}

export const confirmationPath = (slug: string, reference: string) => `/events/${slug}/registration/${encodeURIComponent(reference)}`;
export const confirmationUrl = (slug: string, reference: string, token: string) => `${window.location.origin}${confirmationPath(slug, reference)}#t=${token}`;
export { tokenFromHash } from './eventToken';

export const STATE_TEXT: Record<RegState, string> = {
  open: 'Registration is open', full: 'This event is full', closed: 'Registration is closed', deadline_passed: 'The registration deadline has passed', ended: 'This event has ended', unavailable: 'Registration is not available',
};
