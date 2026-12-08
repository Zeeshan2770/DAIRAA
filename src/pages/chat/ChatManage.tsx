import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { Archive, Shield, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, hasStaffRole } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} tabIndex={-1} />
      <GlassCard strong className="relative max-h-[88vh] w-full max-w-lg overflow-auto p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-xl">{title}</h2><button className="rounded-lg p-2 hover:bg-black/5" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button></div>
        {children}
      </GlassCard>
    </div>
  );
}

export function NewConversation({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [kind, setKind] = useState('programme');
  const [title, setTitle] = useState('');
  const [programme, setProgramme] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const progs = useAsync(async () => unwrap(await supabase.from('programmes').select('id,name').eq('is_active', true).order('name')) as { id: string; name: string }[], []);
  const needsProg = !admin || kind === 'programme' || kind === 'announcement';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) return setMsg({ kind: 'error', text: 'Give the conversation a title.' });
    if (needsProg && !programme) return setMsg({ kind: 'error', text: 'Choose a programme.' });
    setBusy(true);
    const { data, error } = await supabase.from('conversations').insert({ kind, title: title.trim(), programme_id: programme || null, created_by: profile!.id }).select('id').single();
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: /row-level security/i.test(error.message) ? 'You can only create chats for programmes you manage.' : error.message });
    onCreated(data.id);
  }
  return (
    <Modal title="New conversation" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: 'programme', label: 'Programme group chat' }, { value: 'learning_circle', label: 'Learning circle' }, { value: 'event', label: 'Event discussion room' }, { value: 'announcement', label: 'Announcements (moderators post)' }]} />
        <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <SelectField label="Programme" value={programme} onChange={(e) => setProgramme(e.target.value)} placeholder={needsProg ? 'Select programme' : 'None'} options={(progs.data ?? []).map((p) => ({ value: p.id, label: p.name }))} />
        <p className="text-xs text-[var(--muted)]">Programme members join automatically and leave when removed from the programme. There is no 1:1 messaging.</p>
        <Button type="submit" loading={busy}>Create</Button>
      </form>
    </Modal>
  );
}

type CM = { user_id: string; member_role: string };
export function MembersPanel({ conv, onClose, onArchived }: { conv: { id: string; title: string; kind: string; programme_id: string | null }; onClose: () => void; onArchived: () => void }) {
  const { profile } = useAuth();
  const staff = hasStaffRole(profile);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const list = useAsync(async () => {
    const rows = unwrap(await supabase.from('conversation_members').select('user_id,member_role').eq('conversation_id', conv.id)) as CM[];
    const names = new Map<string, string>();
    if (rows.length) (await supabase.from('member_directory').select('id,full_name').in('id', rows.map((r) => r.user_id))).data?.forEach((p) => names.set(p.id, p.full_name));
    return rows.map((r) => ({ ...r, name: names.get(r.user_id) || 'Member' }));
  }, [conv.id]);
  const fail = (e: { message: string }) => setMsg({ kind: 'error', text: e.message });
  const done = async (t: string) => { setMsg({ kind: 'success', text: t }); await list.reload(); };

  async function add(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const found = await supabase.rpc('find_user_by_email', { e: email });
    if (found.error) return fail(found.error);
    if (!found.data?.length) return setMsg({ kind: 'error', text: 'No account with that exact email address.' });
    const { error } = await supabase.from('conversation_members').insert({ conversation_id: conv.id, user_id: found.data[0].id });
    if (error) return setMsg({ kind: 'error', text: /row-level security/i.test(error.message) ? 'Only members of this programme can be added.' : /duplicate/i.test(error.message) ? 'Already in this conversation.' : error.message });
    setEmail(''); await done('Member added.');
  }
  return (
    <Modal title={`Manage · ${conv.title}`} onClose={onClose}>
      <div className="grid gap-4">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {staff && conv.kind !== 'support' && (
          <form onSubmit={add} className="flex items-end gap-2"><TextField className="flex-1" label="Add by exact email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit" disabled={!email.trim()}>Add</Button></form>)}
        {list.loading && !list.data ? <Skeleton className="h-24" /> : (
          <ul className="divide-y divide-[var(--glass-border)]">{list.data?.map((m) => (
            <li key={m.user_id} className="flex min-h-[48px] items-center justify-between gap-2">
              <span className="text-sm">{m.name} <span className="ml-1 rounded-full bg-sage px-2 py-0.5 text-xs capitalize text-forest">{m.member_role}</span></span>
              {m.member_role !== 'owner' && m.user_id !== profile!.id && (
                <span className="flex">
                  <button className="rounded-lg p-2 hover:bg-black/5" aria-label={m.member_role === 'moderator' ? `Remove moderator role from ${m.name}` : `Make ${m.name} a moderator`} title={m.member_role === 'moderator' ? 'Remove moderator' : 'Make moderator'}
                    onClick={async () => { const { error } = await supabase.rpc('set_conversation_member_role', { c: conv.id, u: m.user_id, r: m.member_role === 'moderator' ? 'member' : 'moderator' }); error ? fail(error) : await done('Role updated.'); }}><Shield className="h-4 w-4" /></button>
                  <button className="rounded-lg p-2 text-[#B3303A] hover:bg-black/5" aria-label={`Remove ${m.name}`}
                    onClick={async () => { if (!await confirmDialog(`Remove ${m.name} from this conversation?`)) return; const { error } = await supabase.from('conversation_members').delete().eq('conversation_id', conv.id).eq('user_id', m.user_id); error ? fail(error) : await done('Removed.'); }}><Trash2 className="h-4 w-4" /></button>
                </span>)}
            </li>))}</ul>)}
        <div className="border-t border-[var(--glass-border)] pt-3">
          <Button variant="ghost" onClick={async () => { if (!await confirmDialog('Archive this conversation? Members can no longer post.')) return; const { error } = await supabase.from('conversations').update({ archived: true }).eq('id', conv.id); error ? fail(error) : onArchived(); }}><Archive className="h-4 w-4" />Archive conversation</Button>
        </div>
      </div>
    </Modal>
  );
}
