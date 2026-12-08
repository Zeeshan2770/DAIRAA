import { MyAvatar } from '@/dashboards/ui';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Reveal } from '@/ui/motion';
import { PrivateSeo } from '@/lib/seo';
import { Database, LayoutGrid, ScrollText, Bell, BookOpen, Calendar, CalendarCheck, Compass, GraduationCap, HeartHandshake, Layers, Crown, Plus, LifeBuoy, HandHeart, Landmark, Bot, PenLine, LayoutDashboard, LogOut, Menu, MessageSquare, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, Sparkles, KeyRound, UserCog, UserPlus, Users, Video, X } from 'lucide-react';
import { useAuth, hasStaffRole, effectiveRole } from '@/lib/auth';
import { ROLE_HOME } from '@/lib/supabase';
import { Logo, cx } from '@/ui/primitives';
import { supabase } from '@/lib/supabase';
import NotificationPanel, { useUnreadCount } from './NotificationPanel';
import CommandPalette from './CommandPalette';
import Breadcrumbs from './Breadcrumbs';
import { isCurrent, mentorNav, studentNav, type Persona } from './nav';
import CreditBox from '@/credits/CreditBox';
import { confirmDialog } from '@/ui/enterprise';
import { applyTheme, saveTheme, type Theme } from '@/lib/theme';
import { canSwitchWorkspace, readWorkspace, saveWorkspace, workspaceForPath, workspaceHome, workspaceLabel, type Workspace } from '@/lib/workspace';

export default function AppShell() {
  const { profile } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('daira.sidebar') === '1'; } catch { return false; } });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const [remembered, setRemembered] = useState<Workspace>(readWorkspace);
  const [create, setCreate] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState(false);
  const unread = useUnreadCount(profile?.id);
  const menuRef = useRef<HTMLDivElement>(null);
  const [theme, setThemeState] = useState<Theme>(() => { try { return (localStorage.getItem('daira.theme') as Theme) || 'light'; } catch { return 'light'; } });
  // Reconcile with the server-stored theme once signed in.
  useEffect(() => {
    if (!profile) return;
    void supabase.from('dashboard_preferences').select('theme').eq('user_id', profile.id).maybeSingle().then(({ data }) => { if (data?.theme) { setThemeState(data.theme as Theme); applyTheme(data.theme as Theme); try { localStorage.setItem('daira.theme', data.theme); } catch { /* ignore */ } } });
  }, [profile]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      if (e.key === 'Escape') { setCreate(false); setBell(false); setMenu(false); setMobileOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { try { localStorage.setItem('daira.sidebar', collapsed ? '1' : '0'); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); if (createRef.current && !createRef.current.contains(e.target as Node)) setCreate(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  // Persist the sidebar choice per user, best-effort.
  useEffect(() => {
    if (!profile) return;
    const t = setTimeout(() => { void supabase.from('dashboard_preferences').update({ sidebar_collapsed: collapsed }).eq('user_id', profile.id); }, 600);
    return () => clearTimeout(t);
  }, [collapsed, profile]);

  // Unsaved-changes protection for page forms: editing any field inside a <form> marks the page dirty until the form is
  // submitted or the route changes. Leaving by link, back button or closing the tab then asks first. Search/filter fields
  // outside forms, and fields inside side panels (which guard themselves), are ignored.
  const dirtyRef = useRef(false);
  useEffect(() => { dirtyRef.current = false; }, [loc.pathname, loc.search]);
  useEffect(() => {
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement; if (!t.closest?.('main#main') || t.closest('[role="dialog"]') || t.type === 'search' || t.hasAttribute('data-no-dirty')) return;
      const typed = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'range', 'button'].includes(t.type));
      if (t.closest('form') || (t.tagName === 'TEXTAREA' && typed)) dirtyRef.current = true;
    };
    const onSubmit = () => { dirtyRef.current = false; };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; } };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== window.location.origin || a.pathname + a.search === window.location.pathname + window.location.search) return;
      e.preventDefault(); e.stopPropagation();
      void confirmDialog('You have unsaved changes on this page. Leave without saving?', { title: 'Leave this page?', confirmLabel: 'Leave', cancelLabel: 'Stay', danger: true }).then((ok) => { if (ok) { dirtyRef.current = false; nav(a.pathname + a.search + a.hash); } });
    };
    document.addEventListener('input', onInput, true); document.addEventListener('submit', onSubmit, true); document.addEventListener('click', onClick, true); window.addEventListener('beforeunload', onBeforeUnload);
    return () => { document.removeEventListener('input', onInput, true); document.removeEventListener('submit', onSubmit, true); document.removeEventListener('click', onClick, true); window.removeEventListener('beforeunload', onBeforeUnload); };
  }, [nav]);

  const switchable = canSwitchWorkspace(profile ? effectiveRole(profile) : undefined);
  const ws: Workspace = switchable ? workspaceForPath(loc.pathname, remembered) : 'staff';
  useEffect(() => { if (switchable && ws !== remembered) { setRemembered(ws); saveWorkspace(ws); } }, [switchable, ws, remembered]);

  if (!profile) return null;
  const staffRole = hasStaffRole(profile);
  const staff = staffRole && ws === 'staff'; // staff tools are shown only in the staff workspace
  const home = workspaceHome(effectiveRole(profile), ws, ROLE_HOME);
  const items = [
    { to: home, label: 'Dashboard', icon: LayoutDashboard },
    { to: '/app/opportunities', label: 'Opportunities', icon: Compass },
    { to: '/app/learning', label: 'Learning Hub', icon: BookOpen },
    { to: '/app/courses', label: 'Courses', icon: GraduationCap },
    { to: '/app/membership', label: 'Membership', icon: Crown },
    { to: '/app/assistance', label: 'Financial assistance', icon: HandHeart },
    { to: '/app/assistant', label: 'Assistant', icon: Bot },
    { to: '/app/universities', label: 'University tools', icon: Landmark },
    { to: '/app/live', label: 'Live classes', icon: Video },
    { to: '/app/events', label: 'Events', icon: Calendar },
    { to: '/app/mentors', label: 'Mentors', icon: GraduationCap },
    { to: '/app/bookings', label: 'My sessions', icon: CalendarCheck },
    { to: '/app/programmes', label: 'Programmes', icon: Layers },
    { to: '/app/volunteering', label: 'Volunteering', icon: HeartHandshake },
    { to: '/app/messages', label: 'Messages', icon: MessageSquare },
    { to: '/app/notifications', label: 'Notifications', icon: Bell },
    ...((staffRole ? staff : false) || (!staffRole && profile.mentor_approved) ? [{ to: '/app/teach', label: 'Teach', icon: PenLine }] : []),
    ...(profile.role !== 'student' && !staffRole ? [{ to: '/app/vault', label: 'Shared logins', icon: KeyRound }] : []),
    ...(profile.role !== 'admin' && !profile.is_minor ? [{ to: '/app/team-profile', label: 'My team profile', icon: Users }] : []),
  ];
  const staffCore = ['Dashboard', 'Live classes', 'Messages', 'Notifications', 'Teach'];
  const navItems = staff ? items.filter((i) => staffCore.includes(i.label)) : items;
  type NavItem = { to: string; label: string; icon: typeof Users };
  const groups: { title: string; items: NavItem[] }[] = [
    ...(staff ? [{ title: 'Manage', items: [{ to: '/app/manage', label: 'Manage', icon: Users }, { to: '/app/moderation', label: 'Moderation', icon: ShieldCheck }, { to: '/app/live/new', label: 'New live session', icon: Video }, ...(profile.role === 'coordinator' ? [{ to: '/app/vault', label: 'Shared logins', icon: KeyRound }, { to: '/app/team-profile', label: 'My team profile', icon: Users }] : [])] }] : []),
    ...(staff && profile.role === 'admin' ? [
      { title: 'People', items: [{ to: '/app/admin/users', label: 'Users', icon: Users }, { to: '/app/accounts', label: 'Account creator', icon: UserPlus }, { to: '/app/accounts/registry', label: 'Accounts & access', icon: ShieldCheck }, { to: '/app/manage?tab=team', label: 'Team & leadership', icon: Users }] },
      { title: 'Administration', items: [{ to: '/app/admin/control', label: 'Control centre', icon: LayoutGrid }, { to: '/app/admin/credits', label: 'Credits', icon: Sparkles }] },
      { title: 'Security', items: [{ to: '/app/vault', label: 'Shared logins', icon: KeyRound }, { to: '/app/admin/audit', label: 'Audit log', icon: ScrollText }, { to: '/app/admin/database', label: 'Database', icon: Database }, { to: '/app/admin/animations', label: 'Animations', icon: Sparkles }] },
    ] : []),
  ];
  const persona: Persona | null = staff ? null : (profile.role === 'mentor' || (profile.roles.includes('mentor') && profile.mentor_approved)) ? 'mentor' : profile.role === 'student' || staffRole ? 'student' : null;
  const pn = persona === 'mentor' ? mentorNav(home, !!profile.mentor_approved, !profile.is_minor) : persona === 'student' ? studentNav(home, !profile.is_minor) : null;
  const allItems = pn ? pn.groups.flatMap((g) => g.items) : [...navItems, ...groups.flatMap((g) => g.items)];
  const bottom = (pn ? pn.bottom : staff ? ['Dashboard', 'Manage', 'Live classes', 'Messages', 'Notifications'] : ['Dashboard', 'Learning Hub', 'Live classes', 'Messages', 'Notifications']).map((l) => allItems.find((i) => i.label === l)!).filter(Boolean);

  const Sidebar = (
    <nav aria-label="Primary" className="flex h-full flex-col gap-1 overflow-y-auto p-3">
      <div className={cx('mb-4 flex items-center px-2 py-2', collapsed ? 'justify-center' : 'justify-between')}>
        {collapsed ? <BookOpen className="h-6 w-6 text-forest" aria-label="DAIRA" /> : <Logo />}
        <button className="hidden rounded-lg p-2 hover:bg-black/5 lg:block" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>
      {switchable && (
        <div role="group" aria-label="Workspace" className={cx('mb-3 rounded-xl border border-[var(--glass-border)] p-1', collapsed ? 'grid gap-1' : 'grid grid-cols-2 gap-1')}>
          {(['staff', 'student'] as Workspace[]).map((w) => {
            const label = workspaceLabel(effectiveRole(profile), w); const on = ws === w;
            return (
              <button key={w} type="button" aria-pressed={on} aria-label={`${label} workspace`} title={`${label} workspace`} onClick={() => { setRemembered(w); saveWorkspace(w); setMobileOpen(false); nav(workspaceHome(profile.role, w, ROLE_HOME)); }}
                className={cx('flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition', on ? 'bg-forest text-ivory shadow-glass' : 'text-[var(--muted)] hover:bg-black/5')}>
                {w === 'staff' ? <ShieldCheck className="h-4 w-4" aria-hidden /> : <GraduationCap className="h-4 w-4" aria-hidden />}{!collapsed && label}
              </button>);
          })}
        </div>
      )}
      {pn ? pn.groups.map((g) => (
        <div key={g.title} role="group" aria-label={g.title} className="mt-3 grid gap-1 first:mt-0">
          {collapsed ? <hr className="mx-3 border-[var(--glass-border)]" /> : <p className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{g.title}</p>}
          {g.items.map(({ to, label, icon: Icon, badge }) => {
            const on = isCurrent(to, loc.pathname, loc.search);
            return (
              <Link key={to} to={to} aria-current={on ? 'page' : undefined} onClick={() => setMobileOpen(false)} title={collapsed ? label : undefined}
                className={cx('flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition', on ? 'bg-forest text-ivory shadow-glass' : 'hover:bg-black/5', collapsed && 'justify-center')}>
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />{!collapsed && <span>{label}</span>}
                {!collapsed && badge === 'unread' && unread > 0 && <span className="ml-auto rounded-full bg-gold px-2 text-xs font-semibold text-charcoal">{unread > 99 ? '99+' : unread}</span>}
              </Link>);
          })}
        </div>
      )) : (<>
      {navItems.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end onClick={() => setMobileOpen(false)} title={collapsed ? label : undefined}
          className={({ isActive }) => cx('flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition', isActive ? 'bg-forest text-ivory shadow-glass' : 'hover:bg-black/5', collapsed && 'justify-center')}>
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />{!collapsed && <span>{label}</span>}
          {!collapsed && label === 'Notifications' && unread > 0 && <span className="ml-auto rounded-full bg-gold px-2 text-xs font-semibold text-charcoal">{unread > 99 ? '99+' : unread}</span>}
        </NavLink>
      ))}
      {groups.map((g) => (
        <div key={g.title} role="group" aria-label={g.title} className="mt-3 grid gap-1">
          {collapsed ? <hr className="mx-3 border-[var(--glass-border)]" /> : <p className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{g.title}</p>}
          {g.items.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end onClick={() => setMobileOpen(false)} title={collapsed ? label : undefined}
              className={({ isActive }) => cx('flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition', isActive ? 'bg-forest text-ivory shadow-glass' : 'hover:bg-black/5', collapsed && 'justify-center')}>
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />{!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </div>
      ))}
      </>)}
    </nav>
  );

  return (
    <div className="ambient min-h-screen" data-persona={persona ?? (staff ? 'staff' : undefined)}>
      <PrivateSeo title="DAIRA" />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">Skip to content</a>
      <aside className={cx('glass fixed inset-y-3 left-3 z-30 hidden rounded-glass transition-[width] duration-200 lg:block', collapsed ? 'w-[76px]' : 'w-[248px]')}>{Sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setMobileOpen(false)} />
          <div className="glass-strong absolute inset-y-0 left-0 w-72"><button className="absolute right-3 top-3 rounded-lg p-2" onClick={() => setMobileOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button>{Sidebar}</div>
        </div>
      )}

      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[100px]' : 'lg:pl-[272px]')}>
        <header className="glass sticky top-3 z-20 mx-3 mt-3 flex items-center gap-2 rounded-glass px-3 py-2 sm:gap-3 lg:ml-0">
          <button className="rounded-lg p-2.5 hover:bg-black/5 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <button onClick={() => setPalette(true)} className="glass-solid flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl px-3 text-left text-sm text-[var(--muted)] sm:max-w-md" aria-label="Search or run a command">
            <Search className="h-4 w-4" /><span className="flex-1 truncate">Search DAIRA…</span><kbd className="hidden rounded border border-[var(--glass-border)] px-1.5 text-xs sm:block">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            {staff && (
              <div className="relative" ref={createRef}>
                <button className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium hover:bg-black/5 sm:px-3" onClick={() => setCreate((c) => !c)} aria-expanded={create} aria-haspopup="menu" aria-label="Quick create"><Plus className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">Create</span></button>
                {create && (
                  <div className="glass-strong absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl p-2" role="menu">
                    {[['/app/live/new', 'Live session'], ['/app/manage?tab=programmes', 'Programme'], ['/app/manage?tab=opportunities', 'Opportunity'], ['/app/manage?tab=events', 'Event'], ['/app/manage?tab=blog', 'Blog post'], ['/app/manage?tab=learning', 'Course']].map(([to, label]) => (
                      <Link key={to} role="menuitem" to={to} onClick={() => setCreate(false)} className="flex min-h-[44px] items-center rounded-xl px-3 text-sm hover:bg-black/5">{label}</Link>
                    ))}
                    {profile.role === 'admin' && <Link role="menuitem" to="/app/accounts" onClick={() => setCreate(false)} className="flex min-h-[44px] items-center rounded-xl px-3 text-sm hover:bg-black/5">Create account</Link>}
                  </div>
                )}
              </div>
            )}
            <Link to="/support" className="hidden rounded-xl p-2.5 hover:bg-black/5 sm:block" aria-label="Help and support"><LifeBuoy className="h-5 w-5" aria-hidden /></Link>
            <div className="relative">
              <button className="relative rounded-xl p-2.5 hover:bg-black/5" onClick={() => setBell((b) => !b)} aria-label={`Notifications, ${unread} unread`} aria-expanded={bell}>
                <Bell className="h-5 w-5" />{unread > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-white" />}
              </button>
              {bell && <NotificationPanel onClose={() => setBell(false)} />}
            </div>
            <div className="relative" ref={menuRef}>
              <button className="flex items-center gap-2 rounded-xl p-1.5 pr-2 hover:bg-black/5" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Account menu">
                <MyAvatar size={36} />
                <span className="hidden text-left text-sm sm:block"><span className="block font-medium leading-tight">{profile.full_name || 'Member'}</span><span className="block text-xs capitalize text-[var(--muted)]">{profile.role}</span></span>
              </button>
              {menu && (
                <div className="glass-strong absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl p-2" role="menu">
                  <button role="menuitem" className="flex w-full min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm hover:bg-black/5" onClick={() => { const n: Theme = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'; setThemeState(n); void saveTheme(profile.id, n); setMenu(false); }}><Sparkles className="h-4 w-4" />Theme: {theme}</button>
                  <Link role="menuitem" to="/app/profile" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm hover:bg-black/5"><UserCog className="h-4 w-4" />Profile & settings</Link>
                  <Link role="menuitem" to="/app/security" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm hover:bg-black/5"><ShieldCheck className="h-4 w-4" />Sign-in security</Link>
                  <button role="menuitem" className="flex w-full min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm hover:bg-black/5" onClick={() => nav('/sign-out')}><LogOut className="h-4 w-4" />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-3 pb-28 pt-5 sm:px-6 lg:pb-12"><Breadcrumbs home={home} /><Reveal key={loc.pathname}><Outlet /></Reveal></main>
      </div>

      <nav aria-label="Mobile" className="glass-strong !bg-[var(--card)] fixed inset-x-3 bottom-3 z-30 flex justify-around rounded-2xl p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden">
        {bottom.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end className={({ isActive }) => cx('flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium', isActive ? 'bg-forest text-ivory' : 'text-[var(--muted)]')}>
            <Icon className="h-5 w-5" aria-hidden />{label === 'Requests and sessions' ? 'Requests' : label === 'Discover mentors' ? 'Mentors' : label.split(' ')[0]}
          </NavLink>
        ))}
      </nav>

      <CommandPalette open={palette} onClose={() => setPalette(false)} role={effectiveRole(profile)} />
      <CreditBox />
    </div>
  );
}
