import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/** Cloudflare Turnstile. Renders only when VITE_TURNSTILE_SITE_KEY is set, so nothing changes until you switch CAPTCHA on
 *  (do the Supabase side first or at the same time: SETUP.md). Tokens work once, so call reset() after every attempt. */
export const CAPTCHA_SITE_KEY = ((import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? '').trim();
export const captchaOn = CAPTCHA_SITE_KEY.length > 0;

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void };
declare global { interface Window { turnstile?: TS } }
let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => res(); s.onerror = () => { loading = null; rej(new Error('captcha script failed')); };
    document.head.appendChild(s);
  });
  return loading;
}

export type CaptchaHandle = { reset: () => void };
export const Captcha = forwardRef<CaptchaHandle, { onToken: (t: string | null) => void }>(function Captcha({ onToken }, ref) {
  const box = useRef<HTMLDivElement>(null); const id = useRef<string | undefined>(undefined); const cb = useRef(onToken); cb.current = onToken;
  useImperativeHandle(ref, () => ({ reset: () => { cb.current(null); if (id.current && window.turnstile) window.turnstile.reset(id.current); } }), []);
  useEffect(() => {
    if (!captchaOn) return; let dead = false;
    loadScript().then(() => {
      if (dead || !box.current || !window.turnstile) return;
      id.current = window.turnstile.render(box.current, { sitekey: CAPTCHA_SITE_KEY, theme: 'auto', callback: (t: string) => cb.current(t), 'expired-callback': () => cb.current(null), 'error-callback': () => cb.current(null) });
    }).catch(() => cb.current(null));
    return () => { dead = true; if (id.current && window.turnstile) window.turnstile.remove(id.current); id.current = undefined; };
  }, []);
  if (!captchaOn) return null;
  return <div ref={box} className="min-h-[65px]" aria-label="Security check" />;
});
