// Every page's address, and who may open it: the web app's copy of app/lib/router.dart's redirect. A signed-out person goes to the
// login (and back to the page they asked for once in), a tutor with no tuition sets one up, a student in no tuition asks to join
// one, and each side's pages are its own.
import { createHashRouter, Navigate, Outlet, redirect, useLocation } from 'react-router';
import { homeOf, session, useSession } from '@/lib/session';
import { LoginPage, SignUpPage } from '@/pages/auth';
import { Boot, CrashPage, NotFound, UpdatePage } from '@/pages/misc';
import { onboarding, SetupPage } from '@/pages/setup';
import { JoinFirstPage, JoinPage } from '@/pages/student/join';
import { StudentHome } from '@/pages/student/home';
import { StudentResultPage, StudentResultsPage } from '@/pages/student/result';
import { WritePage } from '@/pages/student/write';
import { TutorAttemptPage } from '@/pages/attempt';
import { AttendanceMonthPage, AttendancePage } from '@/pages/tutor/attendance';
import { TimetablePage } from '@/pages/tutor/timetable';
import { FeeReceiptPage, FeesPage, FeeStudentPage } from '@/pages/tutor/fees';
import { StudentFeesPage, StudentReceiptPage } from '@/pages/student/fees';
import { StudentCoursePage, StudentCoursesPage } from '@/pages/student/courses';
import { StudentLibraryPage } from '@/pages/student/library';
import { CoursePage, GroupPage } from '@/pages/tutor/class-page';
import { ClassesPage } from '@/pages/tutor/classes';
import { TutorHome } from '@/pages/tutor/home';
import { InvitePage, RequestsPage } from '@/pages/tutor/joining';
import { BankPage } from '@/pages/tutor/bank';
import { ChatTestPage } from '@/pages/tutor/chat-test';
import { PrintTestPage } from '@/pages/tutor/print';
import { ParentReportPage } from '@/pages/tutor/report';
import { StudentPage } from '@/pages/tutor/student';
import { TestPage } from '@/pages/tutor/test';
import { TestEditorPage } from '@/pages/tutor/test-editor';
import { WelcomePage } from '@/pages/tutor/welcome';
import { CreditPage, PlanPage } from '@/pages/tutor/plan';
import { DeleteTuitionPage, SettingsPage } from '@/pages/tutor/settings';
import { ProfilePage } from '@/pages/profile';
import { QuestionPage } from '@/pages/tutor/question';
import { StudentFrame, TutorFrame } from './frames';

/**
 * Hash addresses (/app/#/login) for now: the website links to them, and Cloudflare serves them with no rewrite rule. Switching to
 * createBrowserRouter is this one line, once a rewrite of /app/* to the app's page is in place.
 */
const createRouter = createHashRouter;

function Root() {
  const s = useSession();
  if (!s.restored) return <Boot />;
  if (s.updateRequired) return <UpdatePage />;
  return <Outlet />;
}

const within = (path: string | undefined, home: string) => !!path && (path === home || path.startsWith(`${home}/`) || path.startsWith(`${home}?`));

function SignedOutOnly() {
  const s = useSession();
  const loc = useLocation();
  if (!s.signedIn) return <Outlet />;
  const home = homeOf(s.user?.role);
  const from = (loc.state as { from?: string } | null)?.from;
  return <Navigate to={within(from, home) ? from! : home} replace />;
}

function TutorOnly() {
  const s = useSession();
  const loc = useLocation();
  if (!s.signedIn) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (!s.isTeacher) return <Navigate to="/s" replace />;
  if (s.needsTuition) return <Navigate to="/setup" replace />;
  return <Outlet />;
}

function SetupOnly() {
  const s = useSession();
  if (!s.signedIn) return <Navigate to="/login" replace />;
  if (!s.isTeacher) return <Navigate to="/s" replace />;
  // A tuition this page has just made goes on to the next step of setting up; one that was there already goes Home.
  if (!s.needsTuition) return <Navigate to={onboarding.made ? '/t/welcome' : '/t'} replace />;
  return <SetupPage />;
}

function StudentOnly() {
  const s = useSession();
  const loc = useLocation();
  if (!s.signedIn) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (s.isTeacher) return <Navigate to="/t" replace />;
  // A student in no tuition yet can only ask to join one.
  if (s.needsTuition) return loc.pathname === '/s/join' ? <JoinFirstPage /> : <Navigate to="/s/join" replace />;
  return <Outlet />;
}

function Start() {
  const s = useSession();
  return <Navigate to={s.signedIn ? homeOf(s.user?.role) : '/login'} replace />;
}

export const router = createRouter([
  {
    element: <Root />,
    errorElement: <CrashPage />,
    // Shown while a page that loads on first use (Make tests, a paper) arrives, when the app is opened straight on it.
    hydrateFallbackElement: <Boot />,
    children: [
      { index: true, element: <Start /> },
      // A group's, course's or tuition's join link (…/app/#/join/KR74MQ): the code is kept, and offered once a student is in.
      {
        path: 'join/:code',
        loader: ({ params }) => {
          const s = session.get();
          if (s.user?.role === 'teacher') return redirect('/t');
          session.holdJoin(params.code ?? null);
          return redirect(s.token ? '/s/join' : '/login');
        },
      },
      {
        element: <SignedOutOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'signup', element: <SignUpPage role="teacher" /> },
          { path: 'signup/student', element: <SignUpPage role="student" /> },
        ],
      },
      { path: 'setup', element: <SetupOnly /> },
      {
        path: 't',
        element: <TutorOnly />,
        children: [
          {
            element: <TutorFrame />,
            children: [
              { index: true, element: <TutorHome /> },
              { path: 'classes', element: <ClassesPage /> },
              { path: 'groups/:cls/:subject', element: <GroupPage /> },
              { path: 'courses/:id', element: <CoursePage /> },
              { path: 'groups/:cls/:subject/chat', element: <ChatTestPage /> },
              { path: 'courses/:id/chat', element: <ChatTestPage /> },
              { path: 'tests/new', element: <TestEditorPage /> },
              { path: 'tests/:id/edit', element: <TestEditorPage /> },
              { path: 'tests/:id', element: <TestPage /> },
              { path: 'bank', element: <BankPage /> },
              { path: 'questions/:id', element: <QuestionPage /> },
              { path: 'students/:id', element: <StudentPage /> },
              { path: 'attendance', element: <AttendancePage /> },
              { path: 'attendance/month', element: <AttendanceMonthPage /> },
              { path: 'timetable', element: <TimetablePage /> },
              { path: 'fees', element: <FeesPage /> },
              { path: 'fees/students/:id', element: <FeeStudentPage /> },
              { path: 'attempts/:id', element: <TutorAttemptPage /> },
              // Making tests from papers pulls in pdf.js: these pages load when first opened.
              { path: 'make', lazy: () => import('@/pages/tutor/make').then((m) => ({ Component: m.MakeTestsPage })) },
              { path: 'papers', lazy: () => import('@/pages/tutor/paper').then((m) => ({ Component: m.PapersPage })) },
              { path: 'papers/:id', lazy: () => import('@/pages/tutor/paper').then((m) => ({ Component: m.PaperPage })) },
              { path: 'requests', element: <RequestsPage /> },
              { path: 'invite', element: <InvitePage /> },
              { path: 'code', element: <Navigate to="/t/invite" replace /> },
              { path: 'plan', element: <PlanPage /> },
              { path: 'credit', element: <CreditPage /> },
              { path: 'settings', element: <SettingsPage /> },
              { path: 'settings/delete', element: <DeleteTuitionPage /> },
              { path: 'profile', element: <ProfilePage /> },
              { path: '*', element: <NotFound /> },
            ],
          },
          // The steps after making a tuition: the page to itself, like the steps before it.
          { path: 'welcome', element: <WelcomePage /> },
          // A test as paper: the page to itself, so only the test prints.
          { path: 'tests/:id/print', element: <PrintTestPage /> },
          { path: 'students/:id/report', element: <ParentReportPage /> },
          { path: 'fees/students/:id/receipts/:pid', element: <FeeReceiptPage /> },
        ],
      },
      {
        path: 's',
        element: <StudentOnly />,
        children: [
          {
            element: <StudentFrame />,
            children: [
              { index: true, element: <StudentHome /> },
              { path: 'join', element: <JoinPage /> },
              { path: 'results', element: <StudentResultsPage /> },
              { path: 'result/:id', element: <StudentResultPage /> },
              { path: 'fees', element: <StudentFeesPage /> },
              { path: 'courses', element: <StudentCoursesPage /> },
              { path: 'courses/:id', element: <StudentCoursePage /> },
              { path: 'library', element: <StudentLibraryPage /> },
              { path: 'profile', element: <ProfilePage /> },
              { path: '*', element: <NotFound /> },
            ],
          },
          // Writing a test has the screen to itself: no side bar, only the time and the way out.
          { path: 'write/:id', element: <WritePage /> },
          { path: 'fees/receipts/:pid', element: <StudentReceiptPage /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
