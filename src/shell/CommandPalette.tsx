import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BookOpen, Calendar, CalendarCheck, Compass, GraduationCap, HeartHandshake, Layers, Crown, HandHeart, Landmark, Bot, PenLine, LayoutDashboard, MessageSquare, Search, UserCog, Video } from 'lucide-react';
import { supabase, ROLE_HOME, type Role } from '@/lib/supabase';

type Cmd = { id: string; label: string; hint?: string; icon: typeof Search; to: string; roles?: Role[] };
type Hit = { id: string; label: string; hint: string; to: string };

export default function CommandPalette({ open, onClose, role }: { open: boolean; onClose: () => void; role: Role }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Only commands this role may use are listed. Route guards still enforce access server-side.
  const commands = useMemo<Cmd[]>(() => ([
    { id: 'dash', label: 'Open Dashboard', icon: LayoutDashboard, to: ROLE_HOME[role] },
    { id: 'opps', label: 'Explore Opportunities', icon: Compass, to: '/app/opportunities' },
    { id: 'learn', label: 'Open Learning Hub', icon: BookOpen, to: '/app/learning' },
    { id: 'assist', label: 'Financial assistance', icon: HandHeart, to: '/app/assistance' },
    { id: 'assistant', label: 'DAIRA assistant', icon: Bot, to: '/app/assistant' },
    { id: 'unis', label: 'University tools', icon: Landmark, to: '/app/universities' },
    { id: 'member', label: 'Membership and plans', icon: Crown, to: '/app/membership' },
    { id: 'courses', label: 'Browse courses', icon: GraduationCap, to: '/app/courses' },
    { id: 'teach', label: 'Teach a course', icon: PenLine, to: '/app/teach', roles: ['admin', 'coordinator', 'mentor'] as Role[] },
    { id: 'live', label: 'View Live Classes', icon: Video, to: '/app/live' },
    { id: 'events', label: 'Browse Events', icon: Calendar, to: '/app/events' },
    { id: 'mentors', label: 'Find a mentor', icon: GraduationCap, to: '/app/mentors' },
    { id: 'sessions', label: 'My mentoring sessions', icon: CalendarCheck, to: '/app/bookings' },
    { id: 'progs', label: 'Browse programmes', icon: Layers, to: '/app/programmes' },
    { id: 'vol', label: 'Volunteering', icon: HeartHandshake, to: '/app/volunteering' },
    { id: 'msg', label: 'Open Messages', icon: MessageSquare, to: '/app/messages' },
    { id: 'not', label: 'View Notifications', icon: Bell, to: '/app/notifications' },
    { id: 'new', label: 'Create live session', icon: Video, to: '/app/live/new', roles: ['admin', 'coordinator'] as Role[] },
    { id: 'cred', label: 'Manage credits', icon: UserCog, to: '/app/admin/credits', roles: ['admin'] as Role[] },
  ] satisfies Cmd[]).filter((c) => !c.roles || c.roles.includes(role)), [role]);

  useEffect(() => { if (open) { setQ(''); setHits([]); setActive(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  // Searches only data the current user's RLS policies already allow them to read.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); return; }
    const safe = term.replace(/[%,()]/g, ' ');
    let cancelled = false;
    const t = setTimeout(async () => {
      const [o, l, p, mt, lr, ev, cv] = await Promise.all([
        supabase.from('opportunities').select('id,title,kind').ilike('title', `%${safe}%`).limit(5),
        supabase.from('live_sessions').select('id,title').ilike('title', `%${safe}%`).limit(5),
        supabase.from('programmes').select('id,name').ilike('name', `%${safe}%`).limit(3),
        supabase.from('mentor_public').select('id,full_name').ilike('full_name', `%${safe}%`).limit(3),
        supabase.from('learning_resources').select('id,title').eq('is_published', true).ilike('title', `%${safe}%`).limit(4),
        supabase.from('events').select('id,title').ilike('title', `%${safe}%`).limit(4),
        supabase.from('conversations').select('id,title').eq('archived', false).ilike('title', `%${safe}%`).limit(3),
      ]);
      if (cancelled) return;
      setHits([
        ...(o.data ?? []).map((r) => ({ id: `o${r.id}`, label: r.title, hint: r.kind, to: '/app/opportunities' })),
        ...(l.data ?? []).map((r) => ({ id: `l${r.id}`, label: r.title, hint: 'Live class', to: `/app/live/${r.id}` })),
        ...(p.data ?? []).map((r) => ({ id: `p${r.id}`, label: r.name, hint: 'Programme', to: '/app/live' })),
        ...(lr.data ?? []).map((r) => ({ id: `r${r.id}`, label: r.title, hint: 'Learning resource', to: '/app/learning' })),
        ...(ev.data ?? []).map((r) => ({ id: `e${r.id}`, label: r.title, hint: 'Event', to: '/app/events' })),
        ...(cv.data ?? []).map((r) => ({ id: `c${r.id}`, label: r.title, hint: 'Discussion', to: '/app/messages' })),
        ...(mt.data ?? []).map((r) => ({ id: `m${r.id}`, label: r.full_name, hint: 'Approved mentor', to: `/app/mentors/${r.id}` })),
      ]);
    }, 220);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);

  const shown = commands.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase()));
  const rows = [...shown.map((c) => ({ id: c.id, label: c.label, hint: 'Go to', to: c.to, Icon: c.icon })), ...hits.map((h) => ({ ...h, Icon: Layers }))];

  if (!open) return null;
  const go = (to: string) => { onClose(); nav(to); };

  return (
    <div className="fixed inset-0 z-50 grid place-items-start justify-items-center px-3 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <button className="absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} tabIndex={-1} />
      <div className="glass-strong relative w-full max-w-xl overflow-hidden rounded-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--glass-border)] px-4">
          <Search className="h-4 w-4 text-[var(--muted)]" aria-hidden />
          <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Search or type a command"
            className="h-14 flex-1 bg-transparent text-[15px] outline-none" role="combobox" aria-expanded aria-controls="cmd-list"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === 'Enter' && rows[active]) go(rows[active].to);
              if (e.key === 'Escape') onClose();
            }} />
        </div>
        <ul id="cmd-list" role="listbox" className="max-h-[50vh] overflow-auto p-2">
          {rows.length === 0 && <li className="p-6 text-center text-sm text-[var(--muted)]">No results</li>}
          {rows.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === active}>
              <button onMouseEnter={() => setActive(i)} onClick={() => go(r.to)} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm ${i === active ? 'bg-forest text-ivory' : ''}`}>
                <r.Icon className="h-4 w-4" aria-hidden /><span className="flex-1 truncate">{r.label}</span><span className="text-xs opacity-70">{r.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
