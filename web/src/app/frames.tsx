// Each side's sidebar: the tutor's pages and the student's, and what the account menu at its foot adds (Log out is always last).
import { useSession } from '@/lib/session';
import { useStudentHome } from '@/lib/student';
import { useTeacherHome } from '@/lib/teacher';
import { Frame, type NavDef } from './frame';

export function TutorFrame() {
  const s = useSession();
  const home = useTeacherHome();
  const d = home.data;
  const nav: NavDef[] = [
    { to: '/t', label: 'Home', icon: 'home-3-line', end: true },
    {
      to: '/t/classes',
      label: 'Groups & courses',
      icon: 'group-line',
      count: d ? d.groups.length + (d.courses?.length ?? 0) || null : null,
      also: ['/t/groups', '/t/courses', '/t/tests', '/t/attempts', '/t/students', '/t/attendance', '/t/timetable'],
    },
    { to: '/t/make', label: 'Make tests', icon: 'sparkles-line', also: ['/t/papers'] },
    { to: '/t/bank', label: 'Bank', icon: 'book-2-line' },
    { to: '/t/requests', label: 'Join requests', icon: 'user-add-line', count: d?.pending_requests || null },
    // Only the owner sees fees: a helper tutor who could change the UPI id could send every student's fees somewhere else.
    ...(s.tuition?.role === 'owner' ? [{ to: '/t/fees', label: 'Fees', icon: 'wallet-line' as const }] : []),
    { to: '/t/settings', label: 'Settings', icon: 'settings-3-line', also: ['/t/plan', '/t/credit'] },
  ];
  return (
    <Frame
      nav={nav}
      account={[
        { label: 'Your profile', icon: 'user-3-line', to: '/t/profile' },
        { label: 'Invite students', icon: 'link-line', to: '/t/invite' },
        { label: 'Plan', icon: 'sparkles-line', to: '/t/plan' },
      ]}
    />
  );
}

export function StudentFrame() {
  const s = useSession();
  const home = useStudentHome();
  // Courses once the student is in one, the Library once there is a file to read: the phone app's tabs, as pages here.
  const courses = home.data?.courses ?? 0;
  const files = home.data?.library ?? 0;
  const nav: NavDef[] = [
    { to: '/s', label: 'Home', icon: 'home-3-line', end: true, also: [] },
    ...(courses > 0 ? [{ to: '/s/courses', label: 'Courses', icon: 'school-line' as const }] : []),
    { to: '/s/results', label: 'Results', icon: 'chart-bar-line', also: ['/s/result', '/s/review'] },
    ...(files > 0 ? [{ to: '/s/library', label: 'Library', icon: 'book-line' as const }] : []),
    { to: '/s/fees', label: 'Fees', icon: 'wallet-line' },
    { to: '/s/join', label: 'Join a tuition', icon: 'enter-door-line', count: s.pendingTuitions.length || null },
  ];
  return <Frame nav={nav} account={[{ label: 'Your profile', icon: 'user-3-line', to: '/s/profile' }]} />;
}
