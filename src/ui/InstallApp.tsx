import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Share, X } from 'lucide-react';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const KEY = 'daira.install.dismissed'; const QUIET_DAYS = 14;
const quiet = () => { try { const t = Number(localStorage.getItem(KEY)); return !!t && Date.now() - t < QUIET_DAYS * 864e5; } catch { return false; } };
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);

/** "Install DAIRA" banner on public pages. Chrome/Edge/Android use the real install prompt; iPhone Safari gets the Share → Add to Home Screen hint. */
export default function InstallApp() {
  const { pathname } = useLocation();
  const [evt, setEvt] = useState<BIPEvent | null>(null); const [ios, setIos] = useState(false); const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (standalone() || quiet()) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); setHidden(false); };
    const onInstalled = () => { setEvt(null); setHidden(true); };
    window.addEventListener('beforeinstallprompt', onPrompt); window.addEventListener('appinstalled', onInstalled);
    if (isIos()) { setIos(true); setHidden(false); }
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  if (hidden || pathname.startsWith('/app') || (!evt && !ios)) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ } };
  async function install() { if (!evt) return; await evt.prompt(); const c = await evt.userChoice; setEvt(null); if (c.outcome === 'accepted') setHidden(true); else close(); }
  return (
    <div role="region" aria-label="Install DAIRA" className="glass-solid border border-[var(--glass-border)] fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl p-3 shadow-xl sm:left-4 sm:right-auto sm:bottom-4 sm:mx-0">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 text-sm"><p className="font-semibold">Install DAIRA</p>{evt ? <p className="text-xs text-[var(--muted)]">Open it like an app from your home screen.</p> : <p className="text-xs text-[var(--muted)]">Tap <Share className="inline h-3.5 w-3.5" aria-label="Share" /> then “Add to Home Screen”.</p>}</div>
      {evt && <button type="button" onClick={install} className="btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3 text-sm"><Download className="h-4 w-4" aria-hidden />Install</button>}
      <button type="button" onClick={close} aria-label="Not now" className="rounded-lg p-2 hover:bg-black/5"><X className="h-4 w-4" /></button>
    </div>
  );
}
