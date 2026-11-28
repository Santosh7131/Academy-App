// What the tutor's pages read from the server, typed as GET /teacher/home answers (api/src/routes/teacher.ts, lib/home.ts,
// lib/courses.ts, lib/stale.ts). Counts come back as numbers (the API parses Postgres bigints).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { groupName } from './format';
import type { AttendanceToday, ClassTime } from './classes';
import { useSession, type Level } from './session';

/** The counts a test row shows: students given it, handed in, and writing right now. */
export type TestCounts = { everyone_done: boolean; assigned: number; submitted: number; writing: number };

export type HomeTest = TestCounts & {
  id: string;
  title: string;
  class_level?: number;
  subject_id?: string;
  subject?: string;
  opens_at: string | null;
  closes_at: string | null;
  time_limit_min: number | null;
};

export type HomeGroup = { class_level: number; subject_id: string; subject: string; students: number; live: HomeTest[]; posted: HomeTest[] };

export type HomeCourse = { id: string; name: string; created_at: string; people: number; live: HomeTest[]; posted: HomeTest[] };

export type FinishedTest = TestCounts & {
  id: string;
  title: string;
  class_level: number | null;
  subject_id: string | null;
  subject: string | null;
  course_id: string | null;
  course: string | null;
  closes_at: string | null;
};

export type PaperToFinish = {
  id: string;
  exam_name: string;
  class_level: number | null;
  subject_id: string | null;
  subject: string | null;
  course_id: string | null;
  course: string | null;
  page_count: number;
  created_at: string;
  pages_read: number;
  to_check: number;
  saved: number;
  has_test: boolean;
};

export type StaleTest = {
  id: string;
  title: string;
  class_level: number | null;
  subject_id: string | null;
  subject: string | null;
  course_id: string | null;
  course: string | null;
  opened_at: string;
  days_open: number;
  closes_at: string | null;
  assigned: number;
  waiting: number;
};

/** The tuition's AI credit and what AI work costs, in paise (the developer sets the prices in the admin app). */
export type HomeCredit = { balance_paise: number; free_paise: number; page_paise: number; question_paise: number; solution_paise: number; plan: string };

export type TeacherHome = {
  server_now: string;
  tuition: { id: string; name: string; join_code: string };
  credit?: HomeCredit;
  pending_requests: number;
  groups: HomeGroup[];
  totals: { live: number; writing: number };
  courses?: HomeCourse[];
  finished?: FinishedTest[];
  papers?: PaperToFinish[];
  stale?: StaleTest[];
};

/** The tutor's Home, shared by the Home page and the sidebar's counts, read again every minute and when the window is back in view. */
export function useTeacherHome() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'home'],
    queryFn: ({ signal }) => api.get<TeacherHome>('/teacher/home', { signal }),
    refetchInterval: 60_000,
    enabled: !!tuitionId,
  });
}

/** "10th Science", or the course's name for a course's test or paper. */
export function classOf(t: { class_level?: number | null; subject?: string | null; course_id?: string | null; course?: string | null }, levels: Level[] = []): string {
  if (t.course_id) return t.course ?? 'Course';
  if (t.class_level == null) return 'Class not set';
  return t.subject ? groupName(t.class_level, t.subject, levels) : `Class ${t.class_level}`;
}

/** The page of a group: its class and subject in the address, its name for the heading while it loads. */
export const groupPath = (cls: number, subjectId: string) => `/t/groups/${cls}/${subjectId}`;
export const coursePath = (id: string) => `/t/courses/${id}`;

// ---------------------------------------------------------------- a group's or course's page

/** A test on a group's or course's page, with the server's clock (now) to tell open from coming from finished. */
export type ClassTest = TestCounts & {
  id: string;
  title: string;
  status: 'draft' | 'published' | string;
  opens_at: string | null;
  closes_at: string | null;
  time_limit_min: number | null;
  question_count: number;
  now: string;
};

export type Member = {
  id: string;
  display_name: string;
  username: string;
  active: boolean;
  last_seen_at: string | null;
  /** Their average mark, 0 to 1, over the tests they handed in here. */
  avg_pct: number | null;
  tests_done: number;
};

/** What a group's and a course's page also carry: how many Library files, today's register, the timetable. */
type ClassExtras = { library?: number; attendance_today?: AttendanceToday; times?: ClassTime[] };
export type GroupPage = ClassExtras & { group: { class_level: number; subject_id: string; subject: string }; students: Member[]; tests: ClassTest[] };
export type CoursePage = ClassExtras & { course: { id: string; name: string; people: number }; people: Member[]; tests: ClassTest[] };

/** Where a test stands: still a draft, posted to open later, open now, or finished (closed, or everyone handed it in). */
export function stateOf(t: { status: string; opens_at: string | null; closes_at: string | null; everyone_done: boolean; writing: number; now: string }) {
  if (t.status !== 'published') return 'draft' as const;
  const now = new Date(t.now).getTime();
  if (t.opens_at && new Date(t.opens_at).getTime() > now) return 'coming' as const;
  const closed = (t.closes_at && new Date(t.closes_at).getTime() <= now) || t.everyone_done;
  return closed && t.writing === 0 ? ('finished' as const) : ('open' as const);
}

export function useGroupPage(cls: string | undefined, subject: string | undefined) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'group', cls, subject],
    queryFn: ({ signal }) => api.get<GroupPage>(`/teacher/groups/${cls}/${subject}`, { signal }),
    enabled: !!tuitionId && !!cls && !!subject,
    refetchInterval: 60_000,
  });
}

export function useCoursePage(id: string | undefined) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'course', id],
    queryFn: ({ signal }) => api.get<CoursePage>(`/teacher/courses/${id}`, { signal }),
    enabled: !!tuitionId && !!id,
    refetchInterval: 60_000,
  });
}

// ---------------------------------------------------------------- a test's results

export type ResultStudent = {
  id: string;
  display_name: string;
  class_level: number | null;
  attempt_id: string | null;
  attempt_no: number | null;
  started_at: string | null;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
  correct_count: number | null;
  wrong_count: number | null;
  skipped_count: number | null;
  auto_submitted: boolean | null;
  retake_pending: boolean;
  status: 'submitted' | 'writing' | 'missed' | 'not_started';
  /** 0 to 1. */
  pct: number | null;
  time_taken_sec: number | null;
};

export type ResultQuestion = {
  id: string;
  n: number;
  text: string;
  options: string[];
  correct_option: number;
  has_solution: boolean;
  option_counts: number[];
  skipped: number;
  correct_pct: number | null;
  most_picked_wrong: number | null;
};

export type TestResults = {
  test: {
    id: string;
    title: string;
    class_level: number | null;
    opens_at: string | null;
    closes_at: string | null;
    time_limit_min: number | null;
    status: string;
    now: string;
    subject_id: string | null;
    subject: string | null;
    course_id: string | null;
    course: string | null;
  };
  summary: { assigned: number; submitted: number; writing: number; missed: number; average_pct: number | null; high_pct: number | null; low_pct: number | null };
  students: ResultStudent[];
  questions: ResultQuestion[];
};

export function useTestResults(id: string | undefined) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'test', id],
    queryFn: ({ signal }) => api.get<TestResults>(`/teacher/tests/${id}/results`, { signal }),
    enabled: !!tuitionId && !!id,
    refetchInterval: 30_000,
  });
}

// ---------------------------------------------------------------- joining

export type CodeRequest = { id: string; display_name: string; username: string; class_level: number | null; asked_at: string };
export type LinkRequest = {
  id: string;
  student_id: string;
  display_name: string;
  username: string;
  asked_at: string;
  kind: 'group' | 'course';
  label: string;
  class_level: number | null;
  subject_id: string | null;
  course_id: string | null;
  /** Their place in the tuition: 'active' (already in, asking for one more group or course), 'pending', or none. */
  place: string | null;
};

export function useJoinRequests() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'join-requests'],
    queryFn: ({ signal }) => api.get<{ requests: CodeRequest[]; link_requests: LinkRequest[] }>('/teacher/join-requests', { signal }),
    enabled: !!tuitionId,
    refetchInterval: 30_000,
  });
}

export type TuitionInfo = { id: string; name: string; join_code: string; join_code_shown: string; join_open: boolean; role: string; students: number; groups: number };

/** The message a tutor pastes to students: the same words on the Invite page and in the first steps. */
export const invitation = (t: Pick<TuitionInfo, 'name' | 'join_code_shown'>) =>
  `Join ${t.name} on AnyTutor. Open AnyTutor, make a student account, and type the code ${t.join_code_shown} to ask to join.`;

export function useTuitionInfo() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'tuition'],
    queryFn: ({ signal }) => api.get<{ tuition: TuitionInfo }>('/teacher/tuition', { signal }).then((r) => r.tuition),
    enabled: !!tuitionId,
  });
}

// ---------------------------------------------------------------- plans

export type PlanName = 'free' | 'basic' | 'pro';

/** One of the three plans: room for students and tutors, AI each month (Free: the credit a tuition starts with), price a month. */
export type PlanOffer = { name: PlanName; students: number; tutors: number; ai_month_paise: number; ai_start_paise: number; price_month_paise: number | null };

/** GET /teacher/plan: the plan today, the three plans, and whether plans can be bought now, and where. */
export type PlanPage = {
  plan: { name: PlanName; bought?: PlanName | null; last_day: string | null; lapsed: boolean; next_month_on?: string | null };
  plans: PlanOffer[];
  owner: boolean;
  /** Students and tutors in the tuition now, against the plan's room. */
  used?: { students: number; tutors: number };
  ai?: { balance_paise: number; free_paise: number };
  pay: {
    open: boolean;
    here: boolean;
    where: 'app' | 'web' | 'both';
    for_sale: PlanName[];
    months?: number[];
    upi_id?: string | null;
    upi_name?: string | null;
    code?: string | null;
  };
  /** Payments for a plan the owner said they made, waiting for the developer to check them. */
  waiting?: PlanRequest[];
};

export type PlanRequest = { id: string; plan: PlanName; months: number; amount_paise: number; code: string; upi_id: string; status: string; created_at: string };

export const planTitle = (p: string) => ({ basic: 'Basic', pro: 'Pro' })[p as 'basic' | 'pro'] ?? 'Free';

export function usePlan() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'plan'],
    queryFn: ({ signal }) => api.get<PlanPage>('/teacher/plan', { signal }),
    enabled: !!tuitionId,
  });
}

export type Subject = { id: string; name: string; standard: boolean };

/** The subjects this tuition teaches. */
export function useSubjects() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'subjects'],
    queryFn: ({ signal }) => api.get<{ subjects: Subject[] }>('/teacher/subjects', { signal }).then((r) => r.subjects),
    enabled: !!tuitionId,
    staleTime: 5 * 60_000,
  });
}

/** Reads every tutor page again (after a change): Home, the groups, the tests, the requests. */
export function useRefreshTeacher() {
  const qc = useQueryClient();
  const { tuitionId } = useSession();
  return () => qc.invalidateQueries({ queryKey: ['teacher', tuitionId] });
}
