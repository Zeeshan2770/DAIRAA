import { useState } from 'react';
import { Copy, Download, KeyRound, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, hasStaffRole } from '@/lib/auth';
import { useAsync } from '@/lib/hooks';
import { confirmDialog } from '@/ui/enterprise';
import { Banner, Button, GlassCard } from '@/ui/primitives';
import { Enrol } from './auth/Gates';

export default function SecuritySettings() {
  const { profile } = useAuth(); const staff = hasStaffRole(profile);
  const f = useAsync(async () => ((await supabase.auth.mfa.listFactors()).data?.totp ?? []) as { id: string; friendly_name?: string }[], []);
  const [adding, setAdding] = useState(false); const [msg, setMsg] = useState('');
  async function remove(id: string) {
    if (staff) return setMsg('Staff accounts must keep two-step sign-in. To replace your device, add the new one first, then ask an administrator to remove the old one.');
    if (!(await confirmDialog('Turn off two-step sign-in for your account?', { title: 'Turn off', confirmLabel: 'Turn off', cancelLabel: 'Keep it on', danger: true }))) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    setMsg(error ? 'Could not turn it off. You may need to sign in again first.' : 'Two-step sign-in is off.'); void f.reload();
  }
  const on = (f.data ?? []).length > 0;
  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <header><h1 className="text-3xl text-[var(--heading)]">Sign-in security</h1><p className="mt-1 text-[var(--fg)]">Protect your account with a code from an authenticator app, in addition to your password.</p></header>
      {msg && <Banner kind="info">{msg}</Banner>}
      <GlassCard className="grid gap-3 p-6">
        <h2 className="t-card flex items-center gap-2 text-[var(--heading)]"><ShieldCheck className="h-5 w-5" aria-hidden />Two-step sign-in</h2>
        <p role="status">{f.loading ? 'Checking…' : on ? 'On. You will be asked for a code each time you sign in.' : staff ? 'Not set up. Staff accounts must turn this on.' : 'Off. Recommended, but optional.'}</p>
        {on && (f.data ?? []).map((x) => <div key={x.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-2)] p-3 text-sm"><span>{x.friendly_name || 'Authenticator app'}</span><Button variant="ghost" onClick={() => void remove(x.id)}>Remove</Button></div>)}
        {!adding && <Button onClick={() => setAdding(true)} variant={on ? 'ghost' : 'primary'}>{on ? 'Add another device' : 'Set up two-step sign-in'}</Button>}
        {adding && <Enrol onDone={() => { setAdding(false); setMsg('Two-step sign-in is on.'); void f.reload(); }} />}
      </GlassCard>
      {staff && on && <RecoveryCodes />}
      {staff && <RecentSignins />}
      <p className="text-sm text-[var(--muted)]">Lost your device? Contact DAIRA support from the email on your account so an administrator can verify you and reset it.</p>
    </div>
  );
}

function RecoveryCodes() {
  const left = useAsync(async () => { const { data, error } = await supabase.rpc('recovery_codes_remaining'); if (error) throw error; return (data as number) ?? 0; }, []);
  const [codes, setCodes] = useState<string[] | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [copied, setCopied] = useState(false);
  async function make() {
    if ((left.data ?? 0) > 0 && !(await confirmDialog('Make new codes? Your current unused codes will stop working.', { title: 'Replace recovery codes', confirmLabel: 'Make new codes', cancelLabel: 'Keep current', danger: true }))) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('generate_recovery_codes');
    setBusy(false);
    if (error) return setErr(/aal|authenticator/i.test(error.message) ? 'Sign out and sign back in with your authenticator code, then try again.' : 'Could not make codes. Please try again.');
    setCodes(data as string[]); void left.reload();
  }
  const text = (codes ?? []).join('\n');
  return (
    <GlassCard className="grid gap-3 p-6">
      <h2 className="t-card flex items-center gap-2 text-[var(--heading)]"><KeyRound className="h-5 w-5" aria-hidden />Recovery codes</h2>
      <p className="text-[var(--fg)]">If you lose your phone, one of these codes lets you remove the old authenticator and set up a new one. Each code works once, and you still need your password.</p>
      <p role="status" className="text-sm text-[var(--muted)]">{left.loading ? 'Checking…' : `${left.data ?? 0} unused ${left.data === 1 ? 'code' : 'codes'} left.`}{(left.data ?? 0) === 0 && !left.loading ? ' Make a set now.' : ''}</p>
      {err && <Banner kind="error">{err}</Banner>}
      {codes && (
        <div className="grid gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-2)] p-4">
          <p className="text-sm font-semibold text-[var(--heading)]">Save these now. They are shown only once.</p>
          <ul className="grid gap-1 font-mono text-sm sm:grid-cols-2">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)); }}><Copy className="h-4 w-4" aria-hidden />{copied ? 'Copied' : 'Copy'}</Button>
            <Button variant="ghost" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`DAIRA recovery codes\n${text}\n`], { type: 'text/plain' })); a.download = 'daira-recovery-codes.txt'; a.click(); URL.revokeObjectURL(a.href); }}><Download className="h-4 w-4" aria-hidden />Download</Button>
            <Button onClick={() => setCodes(null)}>I have saved them</Button>
          </div>
          <p className="text-xs text-[var(--muted)]">Keep them in a password manager or printed somewhere safe, not on the same phone as your authenticator.</p>
        </div>)}
      {!codes && <Button onClick={() => void make()} loading={busy} variant={(left.data ?? 0) > 0 ? 'ghost' : 'primary'}>{(left.data ?? 0) > 0 ? 'Make new codes' : 'Make recovery codes'}</Button>}
    </GlassCard>
  );
}

function RecentSignins() {
  const r = useAsync(async () => { const { data, error } = await supabase.rpc('my_recent_signins'); if (error) throw error; return (data ?? []) as { at: string; ip: string | null; user_agent: string | null; new_device: boolean }[]; }, []);
  return (
    <GlassCard className="grid gap-3 p-6">
      <h2 className="t-card text-[var(--heading)]">Recent staff sign-ins</h2>
      {r.loading ? <p className="text-[var(--muted)]">Loading…</p> : !(r.data ?? []).length ? <p className="text-sm text-[var(--muted)]">Nothing recorded yet. Sign-ins are listed here from now on.</p> : (
        <ul className="grid gap-2">{(r.data ?? []).map((x) => (
          <li key={x.at} className="rounded-xl bg-[var(--bg-2)] p-3 text-sm"><span className="font-medium text-[var(--heading)]">{new Date(x.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>{x.new_device && <span className="ml-2 rounded-full bg-[#FFF0CF] px-2 py-0.5 text-xs font-semibold text-[#6B4A06]">New device</span>}<br /><span className="text-[var(--muted)]">{x.ip ?? 'Network not recorded'} · {(x.user_agent ?? 'Browser not recorded').slice(0, 80)}</span></li>))}</ul>)}
      <p className="text-xs text-[var(--muted)]">Not you? Tell another administrator straight away and change your password.</p>
    </GlassCard>
  );
}
