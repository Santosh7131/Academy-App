// One student, as their tutor sees them: average marks, attendance, fee, the chapters to work on, every test written or missed,
// and their login. The More menu changes their subjects, turns them off or back on, or removes them. Opened from a course
// (?course=&name=), it covers that course's tests. The phone app's StudentDetailScreen (app/lib/features/teacher/students_screens.dart).
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice, Progress } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { monthName, monthsList, type FeeSummary } from '@/lib/fees';
import { className as classLabel, count, dayOf, duration, inr, marks, parseTime, percent, relative, shortDate, when, whenDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { averageOf, ratioOf, useStudent, type StudentDetail } from '@/lib/students';
import { coursePath, useRefreshTeacher, useSubjects } from '@/lib/teacher';
import { cn } from '@/lib/cn';

/** Where a student's page goes back to: the group or course it was opened from, carried in the link's state. */
export type BackTo = { to: string; label: string };

/** The address of a student's page, from a course's page or anywhere else. */
export const studentPath = (id: string, course?: { id: string; name: string }) =>
  course ? `/t/students/${id}?course=${course.id}&name=${encodeURIComponent(course.name)}` : `/t/students/${id}`;

type Dialogs = 'leave' | 'subjects' | 'active' | 'delete' | null;

export function StudentPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const courseId = params.get('course');
  const courseName = params.get('name') ?? '';
  const location = useLocation();
  const back: BackTo = (location.state as { back?: BackTo } | null)?.back ?? (courseId ? { to: coursePath(courseId), label: courseName || 'Course' } : { to: '/t/classes', label: 'Groups & courses' });
  const page = useStudent(id, courseId);
  const d = page.data;
  useTitle(d?.student.display_name ?? 'Student');

  return (
    <Page>
      {page.isPending ? (
        <>
          <PageHead back={back} title="Student" />
          <Card>
            <LoadingRows rows={4} />
          </Card>
        </>
      ) : !d ? (
        <>
          <PageHead back={back} title="Student" />
          <Card>
            <ErrorState error={page.error} onRetry={() => void page.refetch()} />
          </Card>
        </>
      ) : (
        <StudentView d={d} back={back} courseId={courseId} courseName={courseName} />
      )}
    </Page>
  );
}

function StudentView({ d, back, courseId, courseName }: { d: StudentDetail; back: BackTo; courseId: string | null; courseName: string }) {
  const s = d.student;
  const session = useSession();
  const navigate = useNavigate();
  const loc = useLocation();
  const refresh = useRefreshTeacher();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [allChapters, setAllChapters] = useState(false);
  const [allTests, setAllTests] = useState(false);

  const done = d.attempts.filter((a) => a.submitted_at);
  const avg = averageOf(d.attempts);
  const lastSeen = parseTime(s.last_seen_at);
  const subjects = s.subjects.map((x) => x.name);
  const lead = courseId
    ? ['Course', courseName, !s.active && 'turned off'].filter(Boolean).join(' · ')
    : [classLabel(s.class_level, session.levels), ...subjects, !s.active && 'turned off'].filter(Boolean).join(' · ');

  // Weakest chapters first: that is where the tutor can help. A chapter the student has down is not a weakness.
  const byWeakness = [...d.chapters].sort((a, b) => ratioOf(a) - ratioOf(b));
  const weak = byWeakness.filter((c) => ratioOf(c) < 0.8).slice(0, 3);
  const chaptersShown = allChapters ? byWeakness : weak;

  // Written and missed tests in one list, newest first.
  type Row = { at: number; key: string; node: ReactNode };
  const rows: Row[] = [
    ...d.attempts.map((a) => {
      const handed = parseTime(a.submitted_at);
      const started = parseTime(a.started_at)!;
      const title = `${a.title}${a.attempt_no > 1 ? ' (retake)' : ''}`;
      return {
        at: (handed ?? started).getTime(),
        key: a.id,
        node: (
          <li key={a.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
            <span className="min-w-0">
              {handed ? (
                <Link to={`/t/attempts/${a.id}`} className="block truncate font-[550] leading-snug no-underline hover:underline">
                  {title}
                </Link>
              ) : (
                <span className="block truncate font-[550] leading-snug">{title}</span>
              )}
              <span className="block truncate text-[0.875rem] leading-snug text-muted-foreground">
                {handed ? `Handed in ${when(handed)} · ${duration(Math.round((handed.getTime() - started.getTime()) / 1000))}` : 'Writing now'}
              </span>
            </span>
            {handed ? (
              <span className="shrink-0 font-medium tabular-nums">
                {marks(a.score)}/{marks(a.max_score)}
              </span>
            ) : (
              <Badge tone="warning">Writing</Badge>
            )}
          </li>
        ),
      };
    }),
    ...d.missed.map((m) => ({
      at: parseTime(m.closes_at)!.getTime(),
      key: `missed-${m.id}`,
      node: (
        <li key={`missed-${m.id}`} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          <span className="min-w-0">
            <span className="block truncate font-[550] leading-snug">{m.title}</span>
            <span className="block truncate text-[0.875rem] leading-snug text-muted-foreground">Closed {whenDate(parseTime(m.closes_at)!)}</span>
          </span>
          <Badge tone="danger">Missed</Badge>
        </li>
      ),
    })),
  ].sort((a, b) => b.at - a.at);
  const testsShown = allTests ? rows : rows.slice(0, 6);

  const run = async (what: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await what();
      await refresh();
      setDialog(null);
      after();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const open = (which: Dialogs) => {
    setError(null);
    setDialog(which);
  };
  const report = `/t/students/${s.id}/report${courseId ? `?course=${courseId}&name=${encodeURIComponent(courseName)}` : ''}`;

  return (
    <>
      <PageHead
        back={back}
        title={s.display_name}
        lead={lead}
        actions={
          <>
            <Link to={report} state={{ back: { to: loc.pathname + loc.search, label: s.display_name } }} className={buttonVariants({ variant: 'outline' })}>
              <Icon name="chart-bar-line" className="size-4" />
              Report for parents
            </Link>
            <Menu>
              <MenuTrigger render={<Button variant="outline" size="icon" aria-label={`More for ${s.display_name}`} />}>
                <Icon name="more-2-line" />
              </MenuTrigger>
              <MenuContent side="bottom" align="end">
                {courseId && (
                  <MenuItem onClick={() => open('leave')}>
                    <Icon name="exit-line" className="size-4 text-muted-foreground" />
                    Remove from this course
                  </MenuItem>
                )}
                {s.class_level != null && (
                  <MenuItem onClick={() => open('subjects')}>
                    <Icon name="edit-line" className="size-4 text-muted-foreground" />
                    Change subjects
                  </MenuItem>
                )}
                <MenuItem onClick={() => open('active')}>
                  <Icon name={s.active ? 'close-circle-line' : 'check-circle-line'} className="size-4 text-muted-foreground" />
                  {s.active ? 'Turn off in this tuition' : 'Turn back on'}
                </MenuItem>
                <MenuSeparator />
                <MenuItem onClick={() => open('delete')} className="text-destructive-text">
                  <Icon name="delete-line" className="size-4" />
                  Remove from the tuition
                </MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card aria-label="Tests">
            <CardHead title="Tests">
              <span className="flex items-center gap-3">
                <Count n={rows.length} />
                {rows.length > 6 && (
                  <button type="button" onClick={() => setAllTests(!allTests)} className="cursor-pointer text-[0.875rem] font-medium text-muted-foreground hover:text-foreground">
                    {allTests ? 'Show fewer' : `All ${rows.length}`}
                  </button>
                )}
              </span>
            </CardHead>
            {rows.length ? <ul>{testsShown.map((r) => r.node)}</ul> : <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">No tests yet.</p>}
          </Card>
          {d.chapters.length > 0 && (
            <Card aria-label="Chapters">
              <CardHead title={allChapters ? 'Chapters' : 'Weakest chapters'}>
                {d.chapters.length > weak.length && (
                  <button type="button" onClick={() => setAllChapters(!allChapters)} className="cursor-pointer text-[0.875rem] font-medium text-muted-foreground hover:text-foreground">
                    {allChapters ? 'Show fewer' : `All ${d.chapters.length}`}
                  </button>
                )}
              </CardHead>
              {chaptersShown.length ? (
                <ul>
                  {chaptersShown.map((c) => (
                    <li key={c.chapter} className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)_3rem] items-center gap-3 border-t border-border px-4 py-3">
                      <span className="truncate font-[550]">{c.chapter}</span>
                      <Progress value={ratioOf(c)} label={`${c.chapter}: ${percent(ratioOf(c))} right`} />
                      <span className="text-right text-[0.875rem] font-medium tabular-nums">{percent(ratioOf(c))}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">None below 80%.</p>
              )}
            </Card>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 desk:p-5" aria-label="Average marks">
            <p className="text-[0.875rem] font-medium text-muted-foreground">Average marks</p>
            <p className="mt-1 text-[2rem] font-semibold leading-none tracking-tight tabular-nums">{avg == null ? '–' : `${Math.round(avg * 100)}%`}</p>
            {avg != null && <Progress value={avg} label="Average marks" className="mt-3" />}
            <p className="mt-3 text-[0.875rem] text-muted-foreground">
              {count(done.length, 'test')} written · {d.missed.length} missed
              {lastSeen && ` · last seen ${relative(lastSeen)}`}
            </p>
          </Card>
          {(d.attendance.classes > 0 || d.fee !== undefined) && (
            <Card>
              <ul>
                <Attendance a={d.attendance} />
                {d.fee !== undefined && <FeeRow fee={d.fee} id={s.id} name={s.display_name} />}
              </ul>
            </Card>
          )}
          <Card aria-label="Login">
            <CardHead title="Login" />
            <div className="border-t border-border px-4 py-3">
              <p className="text-[0.875rem] text-muted-foreground">Username</p>
              <p className="mt-0.5 font-mono text-[1rem] font-semibold">{s.username}</p>
              <p className="mt-2 text-[0.875rem] text-muted-foreground">Their password is their own. No tutor can see or change it.</p>
            </div>
          </Card>
        </div>
      </div>

      {courseId && (
        <ConfirmDialog
          open={dialog === 'leave'}
          onOpenChange={(o) => !o && setDialog(null)}
          title={`Remove ${s.display_name} from ${courseName || 'this course'}?`}
          confirm="Remove"
          destructive
          busy={busy}
          error={error}
          onConfirm={() => void run(() => api.del(`/teacher/courses/${courseId}/people/${s.id}`), () => navigate(coursePath(courseId), { replace: true }))}
        >
          <p>They stay a student with their login and any groups they are in. What they wrote in the course stays in its results.</p>
        </ConfirmDialog>
      )}
      <ConfirmDialog
        open={dialog === 'active'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={s.active ? 'Turn off in this tuition?' : 'Turn back on?'}
        confirm={s.active ? 'Turn off' : 'Turn on'}
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(
            () => api.post(`/teacher/students/${s.id}/active`, { active: !s.active }),
            () => setNotice(s.active ? `${s.display_name} is turned off.` : `${s.display_name} is turned back on.`),
          )
        }
      >
        <p>
          {s.active
            ? `${s.display_name} keeps their own account, but cannot see this tuition or its tests until you turn them back on. Their results are kept.`
            : `${s.display_name} will see this tuition and its tests again.`}
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Remove ${s.display_name}?`}
        confirm="Remove"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void run(() => api.del(`/teacher/students/${s.id}`), () => navigate(back.to.startsWith('/t/students') ? '/t/classes' : back.to, { replace: true }))}
      >
        <p>
          {[
            done.length > 0 && `Their ${count(done.length, 'test result')} here will be deleted for good.`,
            'They keep their own account, and can ask to join again.',
            s.courses.length > 0 && `They are taken out of ${count(s.courses.length, 'course')} too.`,
            done.length > 0 && 'To keep the results, turn them off instead.',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      </ConfirmDialog>
      {s.class_level != null && (
        <SubjectsDialog
          open={dialog === 'subjects'}
          onOpenChange={(o) => !o && setDialog(null)}
          name={s.display_name}
          chosen={s.subjects.map((x) => x.id)}
          busy={busy}
          error={error}
          onSave={(ids) => void run(() => api.patch(`/teacher/students/${s.id}`, { subject_ids: ids }), () => setNotice('Subjects saved.'))}
        />
      )}
    </>
  );
}

/** Their attendance on the same registers as the results: nothing until a register with them on it was taken. */
function Attendance({ a }: { a: StudentDetail['attendance'] }) {
  if (!a.classes) return null;
  const away = a.absent_days;
  const shown = away
    .slice(0, 3)
    .map((x) => shortDate(dayOf(x)))
    .join(', ');
  return (
    <li className="flex items-start gap-3 px-4 py-3 [&+li]:border-t [&+li]:border-border">
      <Icon name="list-check-line" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        <span className="block font-[550] leading-snug">
          Here at {a.present} of {count(a.classes, 'class', 'classes')} · {percent(a.present / a.classes)}
        </span>
        <span className="block text-[0.875rem] leading-snug text-muted-foreground">
          {away.length ? `Away ${shown}${away.length > 3 ? ` and ${count(away.length - 3, 'more day', 'more days')}` : ''}` : 'Not away once'}
        </span>
      </span>
    </li>
  );
}

/** Their fee and what they still owe, for the owner. Opens their fees, to record a payment or remind the parents. */
function FeeRow({ fee, id, name }: { fee: FeeSummary | null; id: string; name: string }) {
  let meta = 'Nothing owed';
  let tone = '';
  const unpaid = fee?.owing.filter((x) => x.status === 'unpaid') ?? [];
  if (!fee || (fee.fee == null && !fee.set)) {
    meta = 'Set a monthly fee';
  } else if (unpaid.length) {
    meta = `${inr(fee.left)} to pay for ${monthsList(unpaid.map((x) => x.month))}`;
    if (unpaid.some((x) => x.late)) tone = 'text-destructive-text';
  } else if (fee.owing.length) {
    meta = 'A payment to confirm';
    tone = 'text-warning-text';
  } else if (fee.month?.status === 'paid') {
    meta = `${monthName(fee.month.month)} is paid`;
    tone = 'text-success-text';
  }
  return (
    <li className="[&+li]:border-t [&+li]:border-border">
      <Link to={`/t/fees/students/${id}?name=${encodeURIComponent(name)}`} className="flex items-start gap-3 px-4 py-3 no-underline hover:bg-accent">
        <Icon name="wallet-line" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block font-[550] leading-snug">{fee?.fee ? `${inr(fee.fee)} a month` : 'Fees'}</span>
          <span className={cn('block text-[0.875rem] leading-snug text-muted-foreground', tone)}>{meta}</span>
        </span>
        <Icon name="right-line" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

function SubjectsDialog({
  open,
  onOpenChange,
  name,
  chosen,
  busy,
  error,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  name: string;
  chosen: string[];
  busy: boolean;
  error: string | null;
  onSave: (ids: string[]) => void;
}) {
  const subjects = useSubjects();
  const [picked, setPicked] = useState<Set<string>>(new Set(chosen));
  const [shownFor, setShownFor] = useState(open);
  // Each time it opens, it starts from the subjects they have now.
  if (open !== shownFor) {
    setShownFor(open);
    if (open) setPicked(new Set(chosen));
  }
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Subjects" description={`${name} gets the tests of each group they are in.`}>
        {subjects.isPending ? (
          <LoadingRows rows={3} />
        ) : !subjects.data ? (
          <ErrorState error={subjects.error} onRetry={() => void subjects.refetch()} />
        ) : (
          <ul className="flex flex-col gap-1">
            {subjects.data.map((x) => (
              <li key={x.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent">
                  <Checkbox checked={picked.has(x.id)} onChange={() => toggle(x.id)} />
                  {x.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-destructive-soft px-3 py-2.5 text-sm text-destructive-text">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {!picked.size && <span className="mr-auto text-[0.875rem] text-muted-foreground">Choose at least one subject.</span>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!picked.size} onClick={() => onSave([...picked])}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
