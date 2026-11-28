// A student's own handed-in test (GET /student/attempts/:id/result): the marks, then the questions that went wrong or were skipped
// (that is what there is to learn from), with the right ones folded away underneath. The web app's copy of
// app/lib/features/student/result_screen.dart, with each question shown in full on the page rather than one screen at a time.
// Also the list of every result (GET /student/results).
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, CardHead, Count, Notice, Table } from '@/components/ui/bits';
import { AttemptSummary, ReviewList, type AttemptResult } from '@/pages/attempt';
import { api } from '@/lib/api';
import { count, marks, when, whenShort } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cameFrom, useStudentResults } from '@/lib/student';

export function StudentResultPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { tuitionId } = useSession();
  const r = useQuery({
    queryKey: ['student', tuitionId, 'result', id],
    queryFn: ({ signal }) => api.get<AttemptResult>(`/student/attempts/${id}/result`, { signal }),
    enabled: !!id && !!tuitionId,
  });
  const a = r.data?.attempt;
  useTitle(a ? a.title : 'Result');
  // Back to the course it was opened from (or written from), else Results.
  const back = cameFrom(useLocation().state) ?? { to: '/s/results', label: 'Results' };

  if (r.isPending || !r.data || !a) {
    return (
      <Page className="max-w-4xl">
        <PageHead back={back} title="Result" />
        <Card>{r.isPending ? <LoadingRows rows={4} /> : <ErrorState error={r.error} onRetry={() => void r.refetch()} />}</Card>
      </Page>
    );
  }

  const missed = r.data.review.filter((q) => !q.is_correct);
  const right = r.data.review.filter((q) => q.is_correct);
  const auto = params.get('auto') === '1' || a.auto_submitted;

  return (
    <Page className="max-w-4xl">
      <PageHead
        back={back}
        title={a.title}
        lead={`Submitted ${when(new Date(a.submitted_at))}${a.attempt_no > 1 ? ` · try ${a.attempt_no}` : ''}`}
      />
      {auto && <Notice tone="info">Time was up, so your test was submitted for you.</Notice>}
      <AttemptSummary a={a} />
      {missed.length ? (
        <section aria-labelledby="to-review" className="flex flex-col gap-3">
          <h2 id="to-review" className="flex items-baseline gap-2 text-base font-semibold">
            To review <Count n={missed.length} />
          </h2>
          <ReviewList review={missed} />
        </section>
      ) : (
        <Notice tone="success">Every answer was right. Well done.</Notice>
      )}
      {right.length > 0 && (
        <details open={!missed.length} className="group flex flex-col gap-3">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-md text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground [&::-webkit-details-marker]:hidden">
            <Icon name="down-line" className="size-4 text-muted-foreground group-open:rotate-180" />
            {count(right.length, 'right answer')}
          </summary>
          <div className="mt-3">
            <ReviewList review={right} />
          </div>
        </details>
      )}
    </Page>
  );
}

/** Every test the student has handed in, newest first; a row opens its marks and answers. */
export function StudentResultsPage() {
  useTitle('Results');
  const results = useStudentResults();
  const navigate = useNavigate();
  return (
    <Page className="max-w-4xl">
      <PageHead title="My results" />
      <Card aria-label="Results">
        {results.isPending ? (
          <LoadingRows rows={4} />
        ) : results.isError ? (
          <ErrorState error={results.error} onRetry={() => void results.refetch()} />
        ) : !results.data.length ? (
          <EmptyState icon="chart-bar-line" title="No results yet">
            Your marks show up here after you submit a test.
          </EmptyState>
        ) : (
          <>
            <CardHead title="Handed in">
              <Count n={results.data.length} />
            </CardHead>
            <Table>
              <thead>
                <tr>
                  <th>Test</th>
                  <th className="hidden desk:table-cell">Submitted</th>
                  <th className="hidden desk:table-cell">Right · wrong · skipped</th>
                  <th className="text-right!">Marks</th>
                  <th className="w-6" aria-hidden />
                </tr>
              </thead>
              <tbody>
                {results.data.map((x) => (
                  <tr key={x.id} onClick={() => navigate(`/s/result/${x.id}`)} className="cursor-pointer hover:[&>td]:bg-accent">
                    <td>
                      <Link to={`/s/result/${x.id}`} className="text-sm font-[550] text-card-foreground no-underline hover:underline" onClick={(e) => e.stopPropagation()}>
                        {x.title}
                      </Link>
                      <span className="block text-[0.875rem] text-muted-foreground desk:hidden">Submitted {when(new Date(x.submitted_at))}</span>
                      {x.attempt_no > 1 && <span className="block text-[0.875rem] text-muted-foreground">Try {x.attempt_no}</span>}
                    </td>
                    <td className="hidden whitespace-nowrap text-muted-foreground desk:table-cell">{whenShort(new Date(x.submitted_at))}</td>
                    <td className="hidden tabular-nums text-muted-foreground desk:table-cell">
                      {x.correct_count ?? 0} · {x.wrong_count ?? 0} · {x.skipped_count ?? 0}
                    </td>
                    <td className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                      {marks(x.score)}/{marks(x.max_score)}
                    </td>
                    <td className="text-right text-muted-foreground">
                      <Icon name="right-line" className="ml-auto size-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
      </Card>
    </Page>
  );
}
