import { lazy as reactLazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth, hasStaffRole, effectiveRole } from '@/lib/auth';
import { useAsync } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ROLE_HOME, type Role } from '@/lib/supabase';
import { readWorkspace, workspaceHome } from '@/lib/workspace';
import { Skeleton } from '@/ui/primitives';
import AppShell from '@/shell/AppShell';
import Login, { RoleChooser } from '@/pages/auth/Login';
import Register from '@/pages/auth/Register';
import PublicPage, { NotFound } from '@/pages/public/PublicPages';
import MentorsPage from '@/pages/public/Mentors';
import OurTeam from '@/pages/public/OurTeam';
import { ForgotPassword, ResetPassword, SessionExpired, SignOutConfirm, Suspended, Unauthorized, VerifyEmail } from '@/pages/auth/Recovery';

/** Lazy page that retries once if its file fails to load (flaky network), and reloads once if the site was redeployed under it. */
function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  return reactLazy(() => load().then((m) => { try { sessionStorage.removeItem('daira.chunk.reload'); } catch { /* ignore */ } return m; }).catch(() => new Promise<{ default: T }>((res, rej) => setTimeout(() => load().then(res, (e) => {
    let again = false; try { again = sessionStorage.getItem('daira.chunk.reload') !== '1'; if (again) sessionStorage.setItem('daira.chunk.reload', '1'); } catch { /* storage blocked */ }
    if (again) { window.location.reload(); return; }
    rej(e);
  }), 400))));
}
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const LiveClasses = lazy(() => import('@/pages/live/LiveClasses'));
const SessionDetail = lazy(() => import('@/pages/live/SessionDetail'));
const SessionEditor = lazy(() => import('@/pages/live/SessionEditor'));
const Messages = lazy(() => import('@/pages/chat/Messages'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const CreditManager = lazy(() => import('@/pages/admin/CreditManager'));
const Opportunities = lazy(() => import('@/pages/Opportunities'));
const Manage = lazy(() => import('@/pages/manage/Manage'));
const Reports = lazy(() => import('@/pages/moderation/Reports'));
const Profile = lazy(() => import('@/pages/Profile'));
const MemberCard = lazy(() => import('@/pages/members/MemberCard'));
const SecuritySettings = lazy(() => import('@/pages/SecuritySettings'));
const MfaGate = lazy(() => import('@/pages/auth/Gates').then((m) => ({ default: m.MfaGate })));
const VerifyEmailGate = lazy(() => import('@/pages/auth/Gates').then((m) => ({ default: m.VerifyEmailGate })));
const LearningHub = lazy(() => import('@/pages/learning/LearningHub'));
const Events = lazy(() => import('@/pages/events/Events'));
const Mentors = lazy(() => import('@/pages/mentors/Mentors'));
const MentorProfile = lazy(() => import('@/pages/mentors/MentorProfile'));
const Bookings = lazy(() => import('@/pages/mentors/Bookings'));
const MentorHub = lazy(() => import('@/pages/mentors/MentorHub'));
const Programmes = lazy(() => import('@/pages/programmes/Programmes'));
const Volunteering = lazy(() => import('@/pages/volunteer/Volunteering'));
const Courses = lazy(() => import('@/pages/courses/Courses'));
const CoursePage = lazy(() => import('@/pages/courses/CoursePage'));
const CertificateView = lazy(() => import('@/pages/courses/CoursePage').then((m) => ({ default: m.CertificateView })));
const Membership = lazy(() => import('@/pages/membership/Membership'));
const Assistance = lazy(() => import('@/pages/assistance/Assistance'));
const AssistanceReview = lazy(() => import('@/pages/assistance/Review'));
const AssistantPage = lazy(() => import('@/pages/assistant/Assistant'));
const MentorDashboard = lazy(() => import('@/dashboards/mentor'));
const VolunteerDashboard = lazy(() => import('@/dashboards/volunteer'));
const CoordinatorDashboard = lazy(() => import('@/dashboards/coordinator'));
const AdminDashboard = lazy(() => import('@/dashboards/admin'));
const ControlCentre = lazy(() => import('@/pages/admin/ControlCentre'));
const AnimationCenter = lazy(() => import('@/pages/admin/AnimationCenter'));
const AdminUsers = lazy(() => import('@/pages/admin/Users'));
const AuditLog = lazy(() => import('@/pages/admin/AuditLog'));
const Database = lazy(() => import('@/pages/admin/Database'));
const Accounts = lazy(() => import('@/pages/admin/Accounts'));
const MyTeamProfile = lazy(() => import('@/pages/team/MyTeamProfile'));
const AccountRegistry = lazy(() => import('@/pages/admin/AccountRegistry'));
const Vault = lazy(() => import('@/pages/admin/Vault'));
const Universities = lazy(() => import('@/pages/universities/Universities'));
const Teach = lazy(() => import('@/pages/courses/Teach'));
const ProgramsList = lazy(() => import('@/pages/public/Programs').then((m) => ({ default: m.ProgramsList })));
const ProgramPage = lazy(() => import('@/pages/public/Programs').then((m) => ({ default: m.ProgramPage })));
const UniversityProfile = lazy(() => import('@/pages/public/Universities').then((m) => ({ default: m.UniversityProfile })));
const ScholarshipsDirectory = lazy(() => import('@/pages/public/Universities').then((m) => ({ default: m.ScholarshipsDirectory })));
const UniversitiesDirectory = lazy(() => import('@/pages/public/Universities').then((m) => ({ default: m.UniversitiesDirectory })));
const UniversityProgramPage = lazy(() => import('@/pages/public/Programs').then((m) => ({ default: m.UniversityProgramPage })));
const ResourcesList = lazy(() => import('@/pages/public/Resources').then((m) => ({ default: m.ResourcesList })));
const ResourcePage = lazy(() => import('@/pages/public/Resources').then((m) => ({ default: m.ResourcePage })));
const BlogList = lazy(() => import('@/pages/public/Blog').then((m) => ({ default: m.BlogList })));
const BlogPostPage = lazy(() => import('@/pages/public/Blog').then((m) => ({ default: m.BlogPostPage })));
const VerifyCertificate = lazy(() => import('@/pages/courses/VerifyCertificate'));
const EventsList = lazy(() => import('@/pages/public/events/EventsList'));
const EventLanding = lazy(() => import('@/pages/public/events/EventLanding'));
const RegistrationConfirmation = lazy(() => import('@/pages/public/events/RegistrationConfirmation'));

function Splash() {
  return <div className="grid min-h-screen place-items-center"><Skeleton className="h-10 w-48" /></div>;
}

/** Resolves the destination from the server-side profile, never from client claims. */
function RoleRedirect() {
  const { loading, session, profile } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <Splash />;
  if (profile.status === 'suspended') return <Navigate to="/suspended" replace />;
  return <Navigate to={workspaceHome(effectiveRole(profile), readWorkspace(), ROLE_HOME)} replace />;
}

/** Staff who choose "continue for now" because two-step sign-in is switched off in the project (set per browser tab). */
let mfaUnavailableAck = false;
/** Two-step sign-in is switched OFF for now. Set to true to require it again (and run supabase/optional/mfa_on.sql). */
const MFA_REQUIRED = false;

function Protected({ roles }: { roles?: Role[] }) {
  const { loading, session, profile, sessionExpired } = useAuth();
  const isStaff = hasStaffRole(profile);
  const mfa = useAsync(async () => {
    if (!isStaff || !MFA_REQUIRED) return { need: 'none' as const };
    const [a, l] = await Promise.all([supabase.auth.mfa.getAuthenticatorAssuranceLevel(), supabase.auth.mfa.listFactors()]);
    const enrolled = (l.data?.totp ?? []).length > 0;
    return { need: enrolled ? (a.data?.currentLevel === 'aal2' ? 'none' as const : 'challenge' as const) : 'enrol' as const };
  }, [isStaff, session?.access_token]);
  const [, bump] = useState(0);
  const sid = session?.access_token ? session.access_token.slice(-24) : '';
  const cleared = isStaff && mfa.data?.need === 'none' && !!session?.user.email_confirmed_at;
  // One record per browser session: the database logs it, alerts on a new device, and the optional email function is told.
  useEffect(() => {
    if (!cleared || !sid) return;
    try { if (sessionStorage.getItem('daira.signin.logged') === sid) return; sessionStorage.setItem('daira.signin.logged', sid); } catch { /* storage blocked: record anyway */ }
    void supabase.rpc('record_staff_signin').then(({ data }) => {
      const r = data as { recorded?: boolean; new_device?: boolean; signin_id?: string } | null;
      if (r?.recorded && r.new_device && r.signin_id) void supabase.functions.invoke('security-alert', { body: { signin_id: r.signin_id } }).catch(() => undefined);
    });
  }, [cleared, sid]);
  if (loading) return <Splash />;
  if (!session) return <Navigate to={sessionExpired ? '/session-expired' : '/login'} replace />;
  // Never open the app for an address that has not been confirmed (the database hook refuses these too).
  if (!session.user.email_confirmed_at) return <VerifyEmailGate />;
  if (!profile) return <Splash />;
  if (profile.status === 'suspended') return <Navigate to="/suspended" replace />;
  if (isStaff) {
    if (MFA_REQUIRED && mfa.loading && !mfa.data) return <Splash />;
    if (mfa.data?.need === 'challenge') return <MfaGate mode="challenge" onDone={() => void mfa.reload()} />;
    if (mfa.data?.need === 'enrol' && !mfaUnavailableAck) return <MfaGate mode="enrol" canSkip onDone={() => { mfaUnavailableAck = true; bump((n) => n + 1); void mfa.reload(); }} />;
  }
  if (roles && !roles.some((r) => profile.roles.includes(r))) return <Navigate to="/unauthorized" replace />;
  return <Outlet />;
}

const staff: Role[] = ['admin', 'coordinator'];

export default function App() {
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/" element={<PublicPage path="/" />} />
        <Route path="/mentors" element={<MentorsPage />} />
        <Route path="/our-team" element={<OurTeam />} />
        {['/about', '/for-students', '/for-mentors', '/privacy', '/terms', '/contact', '/support'].map((p) => <Route key={p} path={p} element={<PublicPage path={p} />} />)}
        <Route path="/programs" element={<ProgramsList />} />
        <Route path="/programs/:slug" element={<ProgramPage />} />
        <Route path="/universities" element={<UniversitiesDirectory />} />
        <Route path="/scholarships" element={<ScholarshipsDirectory />} />
        <Route path="/universities/:slug" element={<UniversityProfile />} />
        <Route path="/universities/:uni/programs/:prog" element={<UniversityProgramPage />} />
        <Route path="/resources" element={<ResourcesList />} />
        <Route path="/resources/:slug" element={<ResourcePage />} />
        <Route path="/blog" element={<BlogList />} />
        <Route path="/blog/:slug" element={<BlogPostPage />} />
        <Route path="/login" element={<RoleChooser />} />
        <Route path="/login/:role" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify" element={<VerifyEmail />} />
        <Route path="/suspended" element={<Suspended />} />
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="/session-expired" element={<SessionExpired />} />
        <Route path="/sign-out" element={<SignOutConfirm />} />
        <Route path="/events" element={<EventsList />} />
        <Route path="/events/:slug" element={<EventLanding />} />
        <Route path="/events/:slug/registration/:reference" element={<RegistrationConfirmation />} />
        <Route path="/verify-certificate" element={<VerifyCertificate />} />
        <Route path="/verify-certificate/:code" element={<VerifyCertificate />} />

        <Route path="/app" element={<RoleRedirect />} />
        <Route element={<Protected />}>
          <Route element={<AppShell />}>
            <Route element={<Protected roles={['student', 'admin', 'coordinator']} />}><Route path="/app/student" element={<Dashboard />} /></Route>
            <Route element={<Protected roles={['mentor']} />}><Route path="/app/mentor" element={<MentorDashboard />} /></Route>
            <Route element={<Protected roles={['volunteer']} />}><Route path="/app/volunteer" element={<VolunteerDashboard />} /></Route>
            <Route element={<Protected roles={['coordinator']} />}><Route path="/app/coordinator" element={<CoordinatorDashboard />} /></Route>
            <Route element={<Protected roles={['student', 'mentor', 'volunteer', 'coordinator']} />}><Route path="/app/team-profile" element={<MyTeamProfile />} /></Route>
            <Route element={<Protected roles={['admin']} />}><Route path="/app/admin" element={<AdminDashboard />} /></Route>
            <Route path="/app/opportunities" element={<Opportunities />} />
            <Route path="/app/live" element={<LiveClasses />} />
            <Route path="/app/live/:id" element={<SessionDetail />} />
            <Route path="/app/messages" element={<Messages />} />
            <Route path="/app/notifications" element={<Notifications />} />
            <Route path="/app/profile" element={<Profile />} />
            <Route path="/app/members/:id" element={<MemberCard />} />
            <Route path="/app/security" element={<SecuritySettings />} />
            <Route path="/app/learning" element={<LearningHub />} />
            <Route path="/app/events" element={<Events />} />
            <Route path="/app/mentors" element={<Mentors />} />
            <Route path="/app/mentors/:id" element={<MentorProfile />} />
            <Route path="/app/bookings" element={<Bookings />} />
            <Route path="/app/mentoring" element={<MentorHub />} />
            <Route path="/app/programmes" element={<Programmes />} />
            <Route path="/app/volunteering" element={<Volunteering />} />
            <Route path="/app/courses" element={<Courses />} />
            <Route path="/app/courses/:id" element={<CoursePage />} />
            <Route path="/app/courses/:id/certificate" element={<CertificateView />} />
            <Route path="/app/membership" element={<Membership />} />
            <Route path="/app/assistance" element={<Assistance />} />
            <Route path="/app/assistance/review" element={<AssistanceReview />} />
            <Route path="/app/assistant" element={<AssistantPage />} />
            <Route path="/app/universities" element={<Universities />} />
            <Route element={<Protected roles={['admin', 'coordinator', 'mentor', 'volunteer']} />}><Route path="/app/vault" element={<Vault />} /></Route>
            <Route path="/app/teach" element={<Teach />} />
            <Route path="/app/teach/:id" element={<Teach />} />
            <Route element={<Protected roles={staff} />}>
              <Route path="/app/manage" element={<Manage />} />
              <Route path="/app/moderation" element={<Reports />} />
              <Route path="/app/live/new" element={<SessionEditor />} />
              <Route path="/app/live/:id/edit" element={<SessionEditor />} />
            </Route>
            <Route element={<Protected roles={['admin']} />}>
              <Route path="/app/admin/credits" element={<CreditManager />} />
              <Route path="/app/accounts" element={<Accounts />} />
              <Route path="/app/accounts/registry" element={<AccountRegistry />} />
              <Route path="/app/admin/control" element={<ControlCentre />} />
              <Route path="/app/admin/users" element={<AdminUsers />} />
              <Route path="/app/admin/animations" element={<AnimationCenter />} />
              <Route path="/app/admin/audit" element={<AuditLog />} />
              <Route path="/app/admin/database" element={<Database />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
