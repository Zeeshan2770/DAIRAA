import { CalendarPlus, LifeBuoy } from 'lucide-react';
import { buildIcs, googleCalendarUrl } from '@/lib/calendar';
import type { MeetingProvider } from '@/lib/meetingUrl';
import type { Session } from './common';

const TIPS: Record<MeetingProvider, string[]> = {
  zoom: ['If nothing opens, allow pop-ups for this site, then press Join again.', 'Choose "Open Zoom" when your browser asks. If you do not have the app, choose "Join from your browser".', 'Join with computer audio and check your microphone before the class begins.'],
  teams: ['If nothing opens, allow pop-ups for this site, then press Join again.', 'On a phone, install the Microsoft Teams app first; the web page cannot start calls on most phones.', 'You can join as a guest by typing your name. Use the name your teacher knows.'],
  google_meet: ['If nothing opens, allow pop-ups for this site, then press Join again.', 'Sign in to the Google account you use for class. Some classes ask the host to let you in.', 'Allow camera and microphone access when the browser asks.'],
};

export function CalendarLinks({ s }: { s: Pick<Session, 'id' | 'title' | 'description' | 'scheduled_at' | 'duration_minutes'> }) {
  const origin = window.location.origin;
  function download() {
    const url = URL.createObjectURL(new Blob([buildIcs(s, origin)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `daira-${s.id.slice(0, 8)}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1 text-[var(--muted)]"><CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar:</span>
      <a className="btn-ghost" href={googleCalendarUrl(s, origin)} target="_blank" rel="noopener noreferrer">Google Calendar<span className="sr-only"> (opens in a new tab)</span></a>
      <button className="btn-ghost" onClick={download}>Download .ics (Apple, Outlook)</button>
    </div>
  );
}

export function JoinHelp({ provider }: { provider: MeetingProvider }) {
  return (
    <details className="rounded-xl glass-solid p-4 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 font-medium"><LifeBuoy className="h-4 w-4" aria-hidden /> Trouble joining?</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">{TIPS[provider].map((t) => <li key={t}>{t}</li>)}<li>Still stuck? Tell your coordinator or message the host from your programme.</li></ul>
      <p className="mt-2 text-xs text-[var(--muted)]">The class opens in {provider === 'zoom' ? 'Zoom' : provider === 'teams' ? 'Microsoft Teams' : 'Google Meet'}, outside DAIRA. Your attendance is marked by the host, so join with the name they know.</p>
    </details>
  );
}
