// One handed-in test, question by question: the marks, then each question with the answer chosen and the right one, and the worked
// solution where there is one. The tutor sees a student's (GET /teacher/attempts/:id); a student sees their own.
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card } from '@/components/ui/bits';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { duration, marks, percent, when } from '@/lib/format';
import { useSession } from '@/lib/session';

export type ReviewItem = {
  id: string;
  n: number;
  text: string;
  image_url: string | null;
  options: string[];
  chosen: number | null;
  correct: number;
  is_correct: boolean;
  marks: number;
  solution: string | null;
};

export type AttemptResult = {
  attempt: {
    id: string;
    test_id: string;
    title: string;
    student_name: string;
    attempt_no: number;
    score: number | null;
    max_score: number | null;
    correct: number | null;
    wrong: number | null;
    skipped: number | null;
    started_at: string;
    submitted_at: string;
    time_taken_sec: number;
    auto_submitted: boolean;
  };
  review: ReviewItem[];
};

const LETTERS = 'ABCDEFGH';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-[0.875rem] text-muted-foreground">{label}</span>
    </div>
  );
}

/** The marks at the top: score, share, right, wrong, skipped and time. */
export function AttemptSummary({ a }: { a: AttemptResult['attempt'] }) {
  const share = a.score != null && a.max_score ? a.score / a.max_score : null;
  return (
    <Card aria-label="Marks" className="flex flex-row flex-wrap items-end gap-x-10 gap-y-4 px-5 py-4">
      <div className="flex flex-col gap-1">
        <span className="text-4xl font-[650] leading-none tracking-[-0.03em] tabular-nums">
          {marks(a.score)}
          <span className="text-xl font-semibold text-muted-foreground">/{marks(a.max_score)}</span>
        </span>
        <span className="text-sm text-muted-foreground">{percent(share)} of the marks</span>
      </div>
      <Figure label="right" value={String(a.correct ?? 0)} />
      <Figure label="wrong" value={String(a.wrong ?? 0)} />
      <Figure label="skipped" value={String(a.skipped ?? 0)} />
      <Figure label={a.auto_submitted ? 'handed in when time ran out' : 'taken'} value={duration(a.time_taken_sec)} />
    </Card>
  );
}

/** Each question with its options: the right one marked, and the student's choice when it was wrong. */
export function ReviewList({ review }: { review: ReviewItem[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {review.map((q) => (
        <li key={q.id}>
          <Card className="flex flex-col gap-4 p-4 desk:p-5">
            <div className="flex items-start justify-between gap-3">
              <span className="text-[0.875rem] font-medium text-muted-foreground">Question {q.n}</span>
              {q.chosen === null ? (
                <Badge>Skipped</Badge>
              ) : q.is_correct ? (
                <Badge tone="success">Right · {marks(q.marks)} {q.marks === 1 ? 'mark' : 'marks'}</Badge>
              ) : (
                <Badge tone="danger">Wrong</Badge>
              )}
            </div>
            <MathText source={q.text} className="text-[1rem] leading-relaxed" />
            {q.image_url && <img src={q.image_url} alt={`The figure for question ${q.n}`} className="max-h-80 w-fit max-w-full rounded-md border border-border bg-white object-contain" />}
            <ul className="flex flex-col gap-2">
              {q.options.map((o, i) => {
                const right = i === q.correct;
                const wrongPick = i === q.chosen && !right;
                return (
                  <li
                    key={i}
                    className={cn(
                      'flex items-start gap-3 rounded-md border px-3 py-2.5',
                      right ? 'border-success bg-success-soft' : wrongPick ? 'border-destructive bg-destructive-soft' : 'border-border',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold',
                        right ? 'border-success bg-success text-[#fff]' : wrongPick ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-input',
                      )}
                      aria-hidden
                    >
                      {right ? <Icon name="check-line" className="size-3.5" /> : wrongPick ? <Icon name="close-line" className="size-3.5" /> : LETTERS[i]}
                    </span>
                    <MathText source={o} className="min-w-0 flex-1 pt-0.5" />
                    <span className="sr-only">{right ? '(the right answer)' : wrongPick ? '(chosen, wrong)' : ''}</span>
                    {i === q.chosen && <span className="shrink-0 pt-0.5 text-xs font-medium text-muted-foreground">Chosen</span>}
                  </li>
                );
              })}
            </ul>
            {q.solution && (
              <details className="group rounded-md bg-muted px-3 py-2.5">
                <summary className="cursor-pointer text-sm font-medium">Worked solution</summary>
                <MathText source={q.solution} className="mt-2 text-sm leading-relaxed" />
              </details>
            )}
          </Card>
        </li>
      ))}
    </ol>
  );
}

/** A student's handed-in test, as their tutor sees it. */
export function TutorAttemptPage() {
  const { id } = useParams();
  const { tuitionId } = useSession();
  const r = useQuery({
    queryKey: ['teacher', tuitionId, 'attempt', id],
    queryFn: ({ signal }) => api.get<AttemptResult>(`/teacher/attempts/${id}`, { signal }),
    enabled: !!id && !!tuitionId,
  });
  const a = r.data?.attempt;
  useTitle(a ? `${a.student_name} · ${a.title}` : 'Answers');
  return (
    <Page className="max-w-4xl">
      {r.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !r.data || !a ? (
        <Card>
          <ErrorState error={r.error} onRetry={() => void r.refetch()} />
        </Card>
      ) : (
        <>
          <PageHead
            back={{ to: `/t/tests/${a.test_id}`, label: a.title }}
            title={a.student_name}
            lead={`${a.title} · handed in ${when(new Date(a.submitted_at))}${a.attempt_no > 1 ? ` · try ${a.attempt_no}` : ''}`}
          />
          <AttemptSummary a={a} />
          <ReviewList review={r.data.review} />
        </>
      )}
    </Page>
  );
}
