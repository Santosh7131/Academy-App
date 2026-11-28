// One student, as their tutor sees them (GET /teacher/students/:id): their tests written and missed, chapters, attendance and,
// for the owner, their fee. Opened from a course, it covers that course's tests and registers; from anywhere else, the groups'.
// `from` and `to` narrow it to a period, for the report for parents.
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { FeeSummary } from './fees';
import { useSession } from './session';

export type StudentAttempt = {
  id: string;
  test_id: string;
  title: string;
  attempt_no: number;
  score: number | null;
  max_score: number | null;
  correct_count: number;
  wrong_count: number;
  skipped_count: number;
  started_at: string;
  submitted_at: string | null;
  auto_submitted: boolean;
};

export type StudentDetail = {
  student: {
    id: string;
    display_name: string;
    username: string;
    class_level: number | null;
    active: boolean;
    last_seen_at: string | null;
    created_at: string;
    subjects: { id: string; name: string }[];
    courses: { id: string; name: string }[];
  };
  attempts: StudentAttempt[];
  /** Groups only: each chapter's questions answered and how many were right. */
  chapters: { chapter: string; total: number; correct: number }[];
  missed: { id: string; title: string; closes_at: string }[];
  attendance: { classes: number; present: number; absent_days: string[] };
  /** The owner only, and not from a course: null when the student has no fee history. */
  fee?: FeeSummary | null;
};

export function useStudent(id: string | undefined, courseId: string | null, range: { from?: Date | null; to?: Date | null } = {}) {
  const { tuitionId } = useSession();
  const from = range.from?.toISOString() ?? '';
  const to = range.to?.toISOString() ?? '';
  return useQuery({
    queryKey: ['teacher', tuitionId, 'student', id, courseId ?? '', from, to],
    queryFn: ({ signal }) => {
      const q = new URLSearchParams();
      if (courseId) q.set('course', courseId);
      if (from) q.set('from', from);
      if (to) q.set('to', to);
      const qs = q.toString();
      return api.get<StudentDetail>(`/teacher/students/${id}${qs ? `?${qs}` : ''}`, { signal }).then((d) => ({
        ...d,
        // Counts arrive as numbers or as text, whichever the database driver gives.
        chapters: d.chapters.map((c) => ({ chapter: c.chapter, total: Number(c.total), correct: Number(c.correct) })),
      }));
    },
    enabled: !!tuitionId && !!id,
  });
}

/** A handed-in test's mark, 0 to 1. */
export const markOf = (a: Pick<StudentAttempt, 'score' | 'max_score'>) => Number(a.score ?? 0) / Math.max(Number(a.max_score ?? 0), 1);

/** A chapter's share of right answers, 0 to 1. */
export const ratioOf = (c: { total: number; correct: number }) => c.correct / Math.max(c.total, 1);

/** Their average mark over the tests handed in, or null before the first. */
export function averageOf(attempts: StudentAttempt[]): number | null {
  const done = attempts.filter((a) => a.submitted_at);
  return done.length ? done.reduce((n, a) => n + markOf(a), 0) / done.length : null;
}
