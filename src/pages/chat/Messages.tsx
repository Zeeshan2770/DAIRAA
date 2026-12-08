import { Link } from 'react-router-dom';
import { confirmDialog, promptDialog } from '@/ui/enterprise';
import { Rich } from '@/ui/RichText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Flag, MessageSquare, Paperclip, Pencil, Pin, Reply, Search, Send, Smile, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, hasStaffRole } from '@/lib/auth';
import { fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';
import { MembersPanel, NewConversation } from './ChatManage';

type Conv = { id: string; kind: string; title: string; archived: boolean; pinned_message_id: string | null; programme_id: string | null; conversation_members: { last_read_at: string; member_role: string; user_id: string }[] };
type Att = { id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number };
type Msg = { id: string; conversation_id: string; sender_id: string; body: string; is_announcement: boolean; reply_to: string | null; edited_at: string | null; deleted_at: string | null; hidden_by_moderator: boolean; created_at: string; profiles: { full_name: string } | null; message_attachments: Att[] };

const SECTIONS: [string, string[]][] = [['Programme chats', ['programme']], ['Learning circles', ['learning_circle']], ['Event rooms', ['event']], ['Session rooms', ['session']], ['Announcements', ['announcement']], ['Support', ['support']]];
const EMOJI = ['👍', '🙏', '😊', '🎉', '👏', '❤️', '😂', '🤔', '✅', '📚', '🌱', '💡'];
const MAX_BYTES = 10 * 1024 * 1024;
const OK_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const BAD_EXT = /\.(exe|bat|cmd|com|msi|sh|js|jar|scr|ps1|vbs|apk|dll|html?|svg)$/i;

export default function Messages() {
  const { profile } = useAuth();
  const [active, setActive] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const convs = useAsync(async () => unwrap(await supabase.from('conversations').select('id,kind,title,archived,pinned_message_id,programme_id,conversation_members(last_read_at,member_role,user_id)').eq('archived', false).order('updated_at', { ascending: false })) as unknown as Conv[], []);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [showNew, setShowNew] = useState(false);
  const staff = hasStaffRole(profile);

  const refreshUnread = useCallback(async () => {
    const list = convs.data ?? [];
    const out: Record<string, number> = {};
    await Promise.all(list.map(async (c) => {
      const mine = c.conversation_members.find((m) => m.user_id === profile!.id);
      if (!mine) return;
      const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', c.id).gt('created_at', mine.last_read_at).neq('sender_id', profile!.id);
      out[c.id] = count ?? 0;
    }));
    setUnread(out);
  }, [convs.data, profile]);
  useEffect(() => { void refreshUnread(); }, [refreshUnread]);

  // One subscription for sidebar unread counts. RLS limits events to conversations the user belongs to.
  useEffect(() => {
    const ch = supabase.channel('chat-unread').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => void refreshUnread()).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [refreshUnread]);

  const filtered = (convs.data ?? []).filter((c) => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()));
  const current = convs.data?.find((c) => c.id === active) ?? null;

  async function openSupport() {
    const title = await promptDialog('A short description helps the team reply faster.', { title: 'What do you need help with?', required: true, minLength: 3, maxLength: 120, confirmLabel: 'Start' });
    if (!title) return;
    const { data, error } = await supabase.rpc('open_support_conversation', { t: title.trim() });
    if (!error) { await convs.reload(); setActive(data as string); }
  }

  return (
    <div className="grid h-[calc(100vh-11rem)] min-h-[480px] gap-3 lg:grid-cols-[320px_1fr]">
      <h1 className="sr-only">Messages</h1>
      <GlassCard className={cx('flex min-h-0 flex-col', active && 'hidden lg:flex')}>
        <div className="p-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" /><input className="field pl-9" placeholder="Search conversations" aria-label="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
          {convs.loading && !convs.data ? <div className="grid gap-2 p-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : convs.error ? <Banner kind="error">{convs.error}</Banner> :
            filtered.length === 0 ? <EmptyState icon={<MessageSquare className="h-5 w-5" />} title="No conversations" body="You will be added to programme chats automatically when you join a programme." /> :
              SECTIONS.map(([label, kinds]) => { const items = filtered.filter((c) => kinds.includes(c.kind)); if (!items.length) return null; return (
                <div key={label} className="mb-2"><p className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{label}</p>
                  {items.map((c) => <button key={c.id} onClick={() => setActive(c.id)} className={cx('flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-sm', active === c.id ? 'bg-forest text-ivory' : 'hover:bg-black/5')}>
                    <span className="truncate">{c.title}</span>{(unread[c.id] ?? 0) > 0 && <span className="rounded-full bg-gold px-2 text-xs font-semibold text-charcoal">{unread[c.id]}</span>}</button>)}
                </div>); })}
        </div>
        <div className="grid gap-2 border-t border-[var(--glass-border)] p-3">{staff && <Button className="w-full" onClick={() => setShowNew(true)}>New conversation</Button>}<Button variant="ghost" className="w-full" onClick={openSupport}>Contact support</Button></div>
      </GlassCard>

      <GlassCard strong className={cx('flex min-h-0 flex-col overflow-hidden', !active && 'hidden lg:flex')}>
        {current ? <Thread key={current.id} conv={current} onBack={() => setActive(null)} onRead={refreshUnread} onArchived={async () => { setActive(null); await convs.reload(); }} /> : <div className="grid flex-1 place-items-center p-6"><EmptyState icon={<MessageSquare className="h-5 w-5" />} title="Select a conversation" body="Choose a chat from the list to start reading." /></div>}
      </GlassCard>
      {showNew && <NewConversation onClose={() => setShowNew(false)} onCreated={async (id) => { setShowNew(false); await convs.reload(); setActive(id); }} />}
    </div>
  );
}

function Thread({ conv, onBack, onRead, onArchived }: { conv: Conv; onBack: () => void; onRead: () => void; onArchived: () => void }) {
  const [panel, setPanel] = useState(false);
  const { profile } = useAuth();
  const [text, setText] = useState('');
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [emoji, setEmoji] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [typing, setTyping] = useState<string[]>([]);
  const [online, setOnline] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const typingCh = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTyping = useRef(0);
  const role = conv.conversation_members.find((m) => m.user_id === profile!.id)?.member_role;
  const moderator = role === 'moderator' || role === 'owner' || hasStaffRole(profile);
  const canPost = conv.kind !== 'announcement' || moderator;

  const msgs = useAsync(async () => {
    const rows = unwrap(await supabase.from('messages').select('*, message_attachments(*)').eq('conversation_id', conv.id).order('created_at', { ascending: false }).limit(100)) as unknown as Msg[];
    // Names come from the privacy-safe member_directory view, never from the full profiles table.
    const ids = [...new Set(rows.map((r) => r.sender_id).filter(Boolean))];
    const names = new Map<string, string>();
    if (ids.length) (await supabase.from('member_directory').select('id,full_name').in('id', ids)).data?.forEach((p) => names.set(p.id, p.full_name));
    return rows.reverse().map((r) => ({ ...r, profiles: names.has(r.sender_id) ? { full_name: names.get(r.sender_id)! } : null }));
  }, [conv.id]);

  const markRead = useCallback(async () => { await supabase.rpc('mark_conversation_read', { c: conv.id }); onRead(); }, [conv.id, onRead]);
  useEffect(() => { void markRead(); }, [markRead, msgs.data?.length]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.data?.length]);

  // Realtime: new/edited messages for this conversation only; typing and presence over a scoped channel.
  // The channel is private to members because messages stream through RLS and the topic includes the conversation id.
  useEffect(() => {
    const ch = supabase.channel(`conv:${conv.id}`, { config: { presence: { key: profile!.id } } });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conv.id}` }, () => void msgs.reload())
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const name = String(payload?.name ?? '');
        if (!name || payload?.id === profile!.id) return;
        setTyping((t) => (t.includes(name) ? t : [...t, name]));
        setTimeout(() => setTyping((t) => t.filter((n) => n !== name)), 3000);
      })
      .on('presence', { event: 'sync' }, () => setOnline(Object.keys(ch.presenceState()).length))
      .subscribe(async (st) => { if (st === 'SUBSCRIBED' && profile!.show_online_status) await ch.track({ at: Date.now() }); });
    typingCh.current = ch;
    return () => { void supabase.removeChannel(ch); typingCh.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);

  function onType(v: string) {
    setText(v);
    if (Date.now() - lastTyping.current > 1500) { lastTyping.current = Date.now(); void typingCh.current?.send({ type: 'broadcast', event: 'typing', payload: { id: profile!.id, name: profile!.full_name.split(' ')[0] } }); }
  }

  function pick(list: FileList | null) {
    if (!list) return;
    const ok: File[] = []; setErr('');
    for (const f of Array.from(list)) {
      if (BAD_EXT.test(f.name) || !OK_MIME.includes(f.type)) { setErr(`“${f.name}” is not an allowed file type.`); continue; }
      if (f.size > MAX_BYTES) { setErr(`“${f.name}” is larger than 10 MB.`); continue; }
      ok.push(f);
    }
    setFiles((p) => [...p, ...ok].slice(0, 4));
  }

  async function send() {
    const body = text.trim();
    if ((!body && files.length === 0) || sending) return;
    setSending(true); setErr('');
    try {
      if (editing) {
        const { error } = await supabase.from('messages').update({ body }).eq('id', editing.id);
        if (error) throw error;
        setEditing(null);
      } else {
        const { data, error } = await supabase.from('messages').insert({ conversation_id: conv.id, sender_id: profile!.id, body: body || '(attachment)', reply_to: reply?.id ?? null, is_announcement: conv.kind === 'announcement' }).select('id').single();
        if (error) throw error;
        for (const f of files) {
          const path = `${conv.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
          const up = await supabase.storage.from('chat-attachments').upload(path, f, { contentType: f.type });
          if (up.error) throw up.error;
          const { error: ae } = await supabase.from('message_attachments').insert({ message_id: data.id, storage_path: path, file_name: f.name, mime_type: f.type, size_bytes: f.size });
          if (ae) throw ae;
        }
      }
      setText(''); setReply(null); setFiles([]); await msgs.reload();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Message could not be sent.'); }
    finally { setSending(false); }
  }

  async function open(a: Att) {
    const { data, error } = await supabase.storage.from('chat-attachments').createSignedUrl(a.storage_path, 60);
    if (error || !data) return setErr('Could not open the attachment.');
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }
  async function report(m: Msg) {
    const why = await promptDialog('A moderator will read this.', { title: 'Why are you reporting this message?', required: true, minLength: 3, multiline: true, confirmLabel: 'Report' });
    if (!why) return;
    const { error } = await supabase.from('message_reports').insert({ message_id: m.id, reporter_id: profile!.id, reason: why.trim() });
    setErr(error ? (error.code === '23505' ? 'You already reported this message.' : error.message) : '');
    if (!error) window.alert('Thank you. A moderator will review this report.');
  }
  async function retract(m: Msg) { if (await confirmDialog('Retract this message?')) { await supabase.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', m.id); await msgs.reload(); } }
  async function hide(m: Msg) { const r = await promptDialog('Kept in the moderation record.', { title: m.hidden_by_moderator ? 'Reason for restoring' : 'Reason for hiding', multiline: true });
    if (r === null) return; const { error } = await supabase.rpc('moderate_message', { m: m.id, act: m.hidden_by_moderator ? 'restore_message' : 'hide_message', why: r }); if (error) setErr(error.message); await msgs.reload(); }
  async function pin(m: Msg) { await supabase.from('conversations').update({ pinned_message_id: conv.pinned_message_id === m.id ? null : m.id }).eq('id', conv.id); }

  const byId = useMemo(() => new Map((msgs.data ?? []).map((m) => [m.id, m])), [msgs.data]);
  const pinned = conv.pinned_message_id ? byId.get(conv.pinned_message_id) : undefined;

  return (
    <>
      <header className="flex items-center gap-3 border-b border-[var(--glass-border)] px-4 py-3">
        <button className="rounded-lg p-2 hover:bg-black/5 lg:hidden" onClick={onBack} aria-label="Back to conversations"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0"><h2 className="truncate font-sans text-base font-semibold">{conv.title}</h2><p className="text-xs capitalize text-[var(--muted)]">{conv.kind.replace('_', ' ')} · {conv.conversation_members.length} members{online > 0 && profile!.show_online_status ? ` · ${online} online` : ''}</p></div>
        {moderator && <Button variant="ghost" className="ml-auto !min-h-[40px] !px-3" onClick={() => setPanel(true)}>Manage</Button>}
      </header>
      {pinned && <div className="flex items-center gap-2 border-b border-[var(--glass-border)] bg-gold/15 px-4 py-2 text-sm"><Pin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{pinned.body}</span></div>}
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3" aria-live="polite">
        {msgs.loading && !msgs.data ? <div className="grid gap-3"><Skeleton className="h-12 w-2/3" /><Skeleton className="ml-auto h-12 w-1/2" /></div> :
          msgs.data?.length === 0 ? <EmptyState icon={<MessageSquare className="h-5 w-5" />} title="No messages yet" body="Say hello and start the conversation." /> :
            <ul className="grid gap-3">{msgs.data!.map((m) => {
              const mine = m.sender_id === profile!.id; const parent = m.reply_to ? byId.get(m.reply_to) : null; const canEdit = mine && !m.deleted_at && Date.now() - new Date(m.created_at).getTime() < 15 * 60000;
              return (
                <li key={m.id} className={cx('group flex flex-col', mine ? 'items-end' : 'items-start')}>
                  <div className={cx('max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px]', mine ? 'bg-forest text-ivory' : 'glass-solid', m.is_announcement && 'ring-2 ring-gold')}>
                    {!mine && <p className="mb-0.5 text-xs font-semibold text-gold-dark"><Link to={`/app/members/${m.sender_id}`} className="hover:underline">{m.profiles?.full_name || 'Member'}</Link></p>}
                    {m.is_announcement && <p className="mb-0.5 text-xs font-bold uppercase tracking-wide">Announcement</p>}
                    {parent && <p className="mb-1 truncate border-l-2 border-gold pl-2 text-xs opacity-80">{parent.deleted_at ? 'Retracted message' : parent.body}</p>}
                    <Rich className={cx('break-words', (m.deleted_at || m.hidden_by_moderator) && 'italic opacity-70')} text={m.hidden_by_moderator && !m.deleted_at ? 'Hidden by a moderator.' : m.body} />
                    {!m.deleted_at && m.message_attachments.map((a) => <button key={a.id} onClick={() => open(a)} className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-black/10 px-2 py-1.5 text-xs underline"><Paperclip className="h-3 w-3" />{a.file_name}</button>)}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-[var(--muted)]">
                    <span>{fmtDateTime(m.created_at)}{m.edited_at && ' · edited'}</span>
                    {!m.deleted_at && <span className="flex opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100">
                      <button className="p-1.5" onClick={() => setReply(m)} aria-label="Reply"><Reply className="h-3.5 w-3.5" /></button>
                      {canEdit && <button className="p-1.5" onClick={() => { setEditing(m); setText(m.body); }} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></button>}
                      {mine && <button className="p-1.5" onClick={() => retract(m)} aria-label="Retract"><Trash2 className="h-3.5 w-3.5" /></button>}
                      {!mine && <button className="p-1.5" onClick={() => report(m)} aria-label="Report message"><Flag className="h-3.5 w-3.5" /></button>}
                      {moderator && <button className="p-1.5" onClick={() => pin(m)} aria-label="Pin"><Pin className="h-3.5 w-3.5" /></button>}
                      {moderator && !mine && <button className="px-1.5 text-xs underline" onClick={() => hide(m)}>{m.hidden_by_moderator ? 'Restore' : 'Hide'}</button>}
                    </span>}
                  </div>
                </li>);
            })}</ul>}
        <div ref={endRef} />
      </div>
      <div className="border-t border-[var(--glass-border)] p-3">
        {err && <div className="mb-2"><Banner kind="error">{err}</Banner></div>}
        <p className="h-4 px-1 text-xs text-[var(--muted)]" aria-live="polite">{typing.length ? `${typing.join(', ')} ${typing.length > 1 ? 'are' : 'is'} typing…` : ''}</p>
        {(reply || editing) && <div className="mb-2 flex items-center justify-between rounded-lg bg-sage/60 px-3 py-1.5 text-xs"><span className="truncate">{editing ? 'Editing message' : `Replying to ${reply!.profiles?.full_name ?? 'member'}: ${reply!.body}`}</span><button onClick={() => { setReply(null); setEditing(null); setText(''); }} aria-label="Cancel"><X className="h-3.5 w-3.5" /></button></div>}
        {files.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{files.map((f, i) => <span key={i} className="flex items-center gap-1 rounded-full bg-sage px-3 py-1 text-xs">{f.name}<button onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}><X className="h-3 w-3" /></button></span>)}</div>}
        {canPost ? (
          <div className="relative flex items-end gap-2">
            <label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl hover:bg-black/5" aria-label="Attach file"><Paperclip className="h-5 w-5" /><input type="file" className="sr-only" multiple accept={OK_MIME.join(',')} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
            <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-black/5" onClick={() => setEmoji((e) => !e)} aria-label="Insert emoji" aria-expanded={emoji}><Smile className="h-5 w-5" /></button>
            {emoji && <div className="glass-strong absolute bottom-14 left-12 z-10 grid grid-cols-6 gap-1 rounded-xl p-2">{EMOJI.map((e) => <button key={e} className="h-9 w-9 rounded-lg text-lg hover:bg-black/5" onClick={() => { setText((t) => t + e); setEmoji(false); }}>{e}</button>)}</div>}
            <textarea className="field max-h-32 min-h-[44px] flex-1 resize-none py-2.5" rows={1} placeholder="Write a message" aria-label="Message" value={text} maxLength={4000} onChange={(e) => onType(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <Button onClick={send} loading={sending} aria-label="Send message" className="h-11 w-11 !px-0"><Send className="h-4 w-4" /></Button>
          </div>) : <p className="text-center text-sm text-[var(--muted)]">Only moderators can post in announcements.</p>}
      </div>
      {panel && <MembersPanel conv={conv} onClose={() => setPanel(false)} onArchived={() => { setPanel(false); onArchived(); }} />}
    </>
  );
}
