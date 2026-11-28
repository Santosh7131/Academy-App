// The tuition's own questions, as GET /teacher/questions gives them (api/src/routes/teacher.ts, QUESTION_COLS), and the ready-made
// ones a group's class and subject can add (routes/ready-made.ts). The test editor, the question editor and the picker read them.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useSession } from './session';

export type Difficulty = 'easy' | 'medium' | 'hard';

export const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

/** A question from before levels counts as Medium, as the server says. */
export const difficultyOf = (v: unknown): Difficulty => (v === 'easy' || v === 'hard' ? v : 'medium');

export const difficultyLabel = (v: unknown) => DIFFICULTIES.find((d) => d.value === difficultyOf(v))!.label;

export type Question = {
  id: string;
  class_level: number | null;
  course_id: string | null;
  chapter_id: string | null;
  chapter: string | null;
  subject_id: string | null;
  subject: string | null;
  text: string;
  options: string[];
  correct_option: number;
  solution: string | null;
  solution_by_ai: boolean;
  marks: number;
  keep_option_order: boolean;
  image_key: string | null;
  image_url: string | null;
  /** 'library' for a ready-made question, 'paper' for one AI read from a paper, 'manual' for one typed in. */
  source: string;
  paper_id: string | null;
  paper: string | null;
  difficulty: Difficulty;
  difficulty_by: string | null;
  used_in: number;
};

/** "3 easy · 5 medium · 2 hard", easiest first, leaving out a level with none (the phone app's difficultyMix). */
export function difficultyMix(questions: { difficulty?: unknown }[]): string {
  const n = { easy: 0, medium: 0, hard: 0 };
  for (const q of questions) n[difficultyOf(q.difficulty)]++;
  return DIFFICULTIES.filter((d) => n[d.value] > 0)
    .map((d) => `${n[d.value]} ${d.label.toLowerCase()}`)
    .join(' · ');
}

/** Whose questions a test can use: a group's (its class and subject), or a course's own. */
export type QuestionScope = { kind: 'group'; cls: number; subjectId: string } | { kind: 'course'; id: string };

const scopeQuery = (s: QuestionScope) => (s.kind === 'course' ? `course=${s.id}` : `class=${s.cls}&subject=${s.subjectId}`);
const scopeKey = (s: QuestionScope | null) => (s ? (s.kind === 'course' ? ['course', s.id] : ['group', s.cls, s.subjectId]) : ['none']);

export function useQuestions(scope: QuestionScope | null) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'questions', ...scopeKey(scope)],
    queryFn: ({ signal }) => api.get<{ questions: Question[] }>(`/teacher/questions?${scopeQuery(scope!)}`, { signal }).then((r) => r.questions),
    enabled: !!tuitionId && !!scope,
  });
}

/** The ready-made book a group's class and subject can add: { book, chapters, questions, added }, or null when there is none. */
export type ReadyOffer = { book: string; chapters: number; questions: number; added: number };

export function useReadyMade(scope: QuestionScope | null) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'ready-made', ...scopeKey(scope)],
    queryFn: ({ signal }) =>
      api.get<{ ready: ReadyOffer | null }>(`/teacher/ready-made?${scopeQuery(scope!)}`, { signal }).then((r) => r.ready),
    enabled: !!tuitionId && scope?.kind === 'group',
    retry: false,
  });
}

/** Reads the questions and the ready-made offer again, after questions were added, changed or deleted. */
export function useRefreshQuestions() {
  const qc = useQueryClient();
  const { tuitionId } = useSession();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['teacher', tuitionId, 'questions'] }),
      qc.invalidateQueries({ queryKey: ['teacher', tuitionId, 'ready-made'] }),
    ]);
}

/** A student of the tuition as GET /teacher/students lists them, with the subjects they take. */
export type ClassStudent = {
  id: string;
  display_name: string;
  username: string;
  class_level: number | null;
  active: boolean;
  last_seen_at: string | null;
  avg_pct: number | null;
  tests_done: number;
  subjects: { id: string; name: string }[];
  courses?: { id: string; name: string }[];
};

export function useClassStudents(cls: number | null) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'students', cls],
    queryFn: ({ signal }) => api.get<{ students: ClassStudent[] }>(`/teacher/students?class=${cls}`, { signal }).then((r) => r.students),
    enabled: !!tuitionId && cls != null,
  });
}
