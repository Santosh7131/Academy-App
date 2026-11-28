// What a student's pages read from the API: their tests and results in the tuition they have open (GET /student/home and
// /student/results), and the answers kept in this browser while a test is being written.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from './api';
import type { ClassTime } from './classes';
import type { MonthRow, Owing } from './fees';
import { groupName } from './format';
import type { LibFile } from './library';
import { useSession } from './session';

export type TestState = 'open' | 'in_progress' | 'upcoming' | 'done' | 'missed';

/** One test given to the student, with their latest attempt at it. */
export type StudentTest = {
  id: string;
  course_id: string | null;
  title: string;
  class_level: number | null;
  time_limit_min: number | null;
  opens_at: string | null;
  closes_at: string | null;
  question_count: number;
  max_marks: number;
  state: TestState;
  retake: boolean;
  attempt: { id: string; attempt_no: number; submitted_at: string | null; deadline_at: string | null; score: number | null; max_score: number | null } | null;
};

/** A class on the timetable as a student sees it: a group's (named by its subject) or a course's (by its name). */
export type StudentClassTime = ClassTime & { kind: 'group' | 'course'; name: string };

/** GET /student/home: the class's tests, and what Home shows beside them. */
export type StudentHome = {
  server_now: string;
  tuition: { id: string; name: string };
  tests: StudentTest[];
  /** How many courses the student is in: their tests are on the course pages, never here. */
  courses: number;
  /** How many Library files the student can read. */
  library?: number;
  /** This month's registers, every class together; days are "2026-11-24". */
  attendance?: { classes: number; present: number; absent_days: string[] } | null;
  /** What is owed, once the tutor has set a fee; null when none was ever set. */
  fee?: { owing: Owing[]; left: number; month: MonthRow | null } | null;
  /** Today's classes by India's calendar, and the next class on a later day (its day as "2026-11-26"). */
  classes?: { today: StudentClassTime[]; next: (StudentClassTime & { day: string }) | null };
};

/** A course the student is in: how many of its tests they can write now, and when the first of them closes. */
export type StudentCourse = { id: string; name: string; open: number; closes_at: string | null };

export const studentCoursePath = (c: { id: string; name: string }) => `/s/courses/${c.id}?name=${encodeURIComponent(c.name)}`;

/**
 * The page a test or a result was opened from, carried along as the student goes from it to the test and on to its result, so their
 * way back goes there. A course's tests and results are only on its own page (GET /student/results leaves them out), so without it
 * a course test's result would lead back to a list it is not in. Unset (Home, a reload), the way back is Home or Results.
 */
export type CameFrom = { to: string; label: string };

export const cameFrom = (state: unknown): CameFrom | undefined => (state as { from?: CameFrom } | null)?.from;

export function useStudentCourses(enabled = true) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['student', tuitionId, 'courses'],
    queryFn: ({ signal }) => api.get<{ courses: StudentCourse[] }>('/student/courses', { signal }).then((r) => r.courses),
    refetchInterval: 60_000,
    enabled: enabled && !!tuitionId,
  });
}

/** One course's tests, as Home lists the class's. */
export function useStudentCourse(id: string | undefined) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['student', tuitionId, 'course', id],
    queryFn: ({ signal }) =>
      api.get<{ server_now: string; course: { id: string; name: string }; tests: StudentTest[] }>(`/student/courses/${id}`, { signal }),
    refetchInterval: 60_000,
    enabled: !!tuitionId && !!id,
  });
}

/** One class's shelf in the Library as a student sees it: a group or a course they are in, with the sections that have files. */
export type StudentShelf = { key: string; kind: 'group' | 'course'; title: string; sections: { id: string; name: string; files: LibFile[] }[] };

type LibraryReply = {
  groups: { class_level: number; subject_id: string; subject: string; sections: StudentShelf['sections'] }[];
  courses: { id: string; name: string; sections: StudentShelf['sections'] }[];
};

/** Every shelf the student can read, groups first and then courses. A class with no file yet is left out. */
export function useStudentLibrary(enabled = true) {
  const s = useSession();
  return useQuery({
    queryKey: ['student', s.tuitionId, 'library'],
    queryFn: ({ signal }) =>
      api.get<LibraryReply>('/student/library', { signal }).then((r): StudentShelf[] => [
        ...r.groups.map((g) => ({
          key: `g:${g.class_level}:${g.subject_id}`,
          kind: 'group' as const,
          title: groupName(g.class_level, g.subject, s.levels),
          sections: g.sections,
        })),
        ...r.courses.map((c) => ({ key: `c:${c.id}`, kind: 'course' as const, title: c.name, sections: c.sections })),
      ]),
    refetchInterval: 60_000,
    enabled: enabled && !!s.tuitionId,
  });
}

export type StudentResult = {
  id: string;
  test_id: string;
  title: string;
  closes_at: string | null;
  attempt_no: number;
  started_at: string;
  submitted_at: string;
  auto_submitted: boolean;
  score: number | null;
  max_score: number | null;
  correct_count: number | null;
  wrong_count: number | null;
  skipped_count: number | null;
};

/** The student's Home, read again every minute while it is on screen. With [enabled] false it only gives what was read before. */
export function useStudentHome(enabled = true) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['student', tuitionId, 'home'],
    queryFn: ({ signal }) => api.get<StudentHome>('/student/home', { signal }),
    refetchInterval: 60_000,
    enabled: enabled && !!tuitionId,
  });
}

export function useStudentResults() {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['student', tuitionId, 'results'],
    queryFn: ({ signal }) => api.get<{ results: StudentResult[] }>('/student/results', { signal }).then((r) => r.results),
    enabled: !!tuitionId,
  });
}

/** Reads the student's pages again, after a test is handed in. The same function from one render to the next. */
export function useRefreshStudent() {
  const qc = useQueryClient();
  const { tuitionId } = useSession();
  return useCallback(() => qc.invalidateQueries({ queryKey: ['student', tuitionId] }), [qc, tuitionId]);
}

/** Tests that close sooner first; one with no closing time last. */
export function soonestClosing(a: Pick<StudentTest, 'closes_at'>, b: Pick<StudentTest, 'closes_at'>) {
  if (!a.closes_at && !b.closes_at) return 0;
  if (!a.closes_at) return 1;
  if (!b.closes_at) return -1;
  return new Date(a.closes_at).getTime() - new Date(b.closes_at).getTime();
}

// ---------------------------------------------------------------- answers not yet with the server

/** An answer as the student left it: the option (null when cleared) and whether it is flagged to look at again. */
export type Pending = { choice: number | null; flagged: boolean };

const pendingKey = (attemptId: string) => `anytutor.answers.${attemptId}`;

/**
 * The answers of one attempt that the server has not confirmed yet, kept in this browser so a dropped connection or a closed tab loses
 * nothing: they are newer than what the server has, and go with the next save or with the hand-in.
 */
export const pendingAnswers = {
  load(attemptId: string): Record<string, Pending> {
    try {
      const raw = localStorage.getItem(pendingKey(attemptId));
      const v = raw ? JSON.parse(raw) : null;
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  },
  save(attemptId: string, answers: Record<string, Pending>) {
    try {
      if (Object.keys(answers).length) localStorage.setItem(pendingKey(attemptId), JSON.stringify(answers));
      else localStorage.removeItem(pendingKey(attemptId));
    } catch {
      // A browser that keeps nothing for the site: the answers still go to the server as they are chosen.
    }
  },
  clear(attemptId: string) {
    try {
      localStorage.removeItem(pendingKey(attemptId));
    } catch {
      // Nothing kept, nothing to clear.
    }
  },
};
