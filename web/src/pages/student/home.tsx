// The student's Home: the test to write now (one under way, else the one that closes first), the others that are open, the latest
// results, what is coming up and what was missed; beside them today's classes, the fee owed and this month's attendance. A student
// only in courses (no class) has no class tests: their Home lists their courses. The web app's copy of
// app/lib/features/student/home_screen.dart, test_sections.dart and start_card.dart, laid out for a wide screen: the test to write
// on the left, the rest beside it.
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { isOpenableLink, lengthLabel, linkHost, startLabel } from '@/lib/classes';
import { cn } from '@/lib/cn';
import { dueDay, monthName, monthsList } from '@/lib/fees';
import { count, dayOf, inr, left, marks, shortDate, time, when, whenDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import {
  soonestClosing,
  studentCoursePath,
  useStudentCourses,
  useStudentHome,
  type CameFrom,
  type StudentCourse,
  type StudentHome as HomeData,
  type StudentTest,
} from '@/lib/student';

const facts = (t: StudentTest) => [count(t.question_count, 'question'), ...(t.time_limit_min ? [`${t.time_limit_min} min`] : [])].join(' · ');

/** The card between Home and a test: how big it is, that the marks show at once, one button. */
function StartDialog({ test, from, onClose }: { test: StudentTest | null; from?: CameFrom; onClose: () => void }) {
  const navigate = useNavigate();
  return (
    <Dialog open={!!test} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={test?.title ?? ''}>
        {test && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="font-medium tabular-nums">
              {facts(test)} · {marks(Number(test.max_marks))} marks
            </p>
            <p>{test.time_limit_min ? 'The timer starts when you press Start. Every answer is saved as you choose it.' : 'There is no time limit. Every answer is saved as you choose it.'}</p>
            <p>You see your marks and the right answers as soon as you submit.</p>
            <Button size="lg" className="mt-2" onClick={() => navigate(`/s/write/${test.id}`, { state: from && { from } })}>
              Start test
              <Icon name="arrow-right-line" className="size-4" />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, n, alert, action, children }: { title: string; n?: number; alert?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <Card aria-label={title}>
      <CardHead title={title}>
        <span className="flex items-center gap-3">
          {action}
          {n != null && <Count n={n} className={cn(alert && 'text-destructive-text')} />}
        </span>
      </CardHead>
      <ul>{children}</ul>
    </Card>
  );
}

export function Row({
  title,
  meta,
  metaTone,
  icon,
  trailing,
  onClick,
  to,
  state,
}: {
  title: string;
  meta?: ReactNode;
  metaTone?: 'danger' | 'success';
  icon?: IconName;
  trailing?: ReactNode;
  onClick?: () => void;
  to?: string;
  /** Sent with the link: where the page it opens leads back to. */
  state?: { from: CameFrom };
}) {
  const body = (
    <>
      {icon && <Icon name={icon} className="size-5 shrink-0 text-muted-foreground" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-[550]">{title}</span>
        {meta && (
          <span
            className={cn(
              'block text-[0.875rem]',
              metaTone === 'danger' ? 'text-destructive-text' : metaTone === 'success' ? 'text-success-text' : 'text-muted-foreground',
            )}
          >
            {meta}
          </span>
        )}
      </span>
      {trailing}
      {(onClick || to) && <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const cls = 'flex w-full items-center gap-3 px-4 py-3 text-left text-foreground no-underline';
  return (
    <li className="border-t border-border">
      {to ? (
        <Link to={to} state={state} className={cn(cls, 'hover:bg-accent')}>
          {body}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(cls, 'cursor-pointer hover:bg-accent')}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

export function StudentHome() {
  useTitle('Home');
  const s = useSession();
  const home = useStudentHome();
  // A student in no class is only in courses: their Home is their courses.
  const inClass = s.classLevel != null;
  const courses = useStudentCourses(!inClass && (home.data?.courses ?? 0) > 0);

  if (home.isPending || home.isError) {
    return (
      <Page>
        <PageHead title="Home" lead={s.tuition?.name} />
        <Card>{home.isError ? <ErrorState error={home.error} onRetry={() => void home.refetch()} /> : <LoadingRows rows={4} />}</Card>
      </Page>
    );
  }

  const d = home.data;
  const aside = (
    <>
      <ClassesCard classes={d.classes} />
      <FeeCard fee={d.fee} />
      <AttendanceCard a={d.attendance} />
    </>
  );

  return (
    <Page>
      <PageHead title="Home" lead={inClass ? d.tuition.name : `${d.tuition.name} · Courses`} />
      {inClass ? (
        <TestBoard
          tests={d.tests}
          allResults
          aside={aside}
          empty={
            <Card>
              <EmptyState icon="task-line" title="No tests yet">
                When your tutor gives you a test, it shows up here.
              </EmptyState>
            </Card>
          }
        />
      ) : (
        <div className="grid items-start gap-5 desk:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            {d.courses === 0 ? (
              <Card>
                <EmptyState icon="school-line" title="Nothing here yet">
                  Your tutor has not added you to a class or a course yet. When they do, it shows up here.
                </EmptyState>
              </Card>
            ) : courses.isPending ? (
              <Card>
                <LoadingRows rows={3} />
              </Card>
            ) : courses.isError ? (
              <Card>
                <ErrorState error={courses.error} onRetry={() => void courses.refetch()} />
              </Card>
            ) : (
              <CourseList courses={courses.data} />
            )}
          </div>
          <div className="flex flex-col gap-5">{aside}</div>
        </div>
      )}
    </Page>
  );
}

/**
 * A class's or a course's tests: the one to write now, the others open and what is coming up on the left; [aside] (Home's classes,
 * fees and attendance), the results and what was missed on the right. [empty] stands in on the left when there are no tests.
 */
export function TestBoard({
  tests,
  aside,
  allResults,
  empty,
  from,
}: {
  tests: StudentTest[];
  aside?: ReactNode;
  allResults?: boolean;
  empty: ReactNode;
  /** The page this board is on, when a test's way back should lead to it (a course's page), not Home or Results. */
  from?: CameFrom;
}) {
  const navigate = useNavigate();
  const [starting, setStarting] = useState<StudentTest | null>(null);
  const of = (st: StudentTest['state']) => tests.filter((t) => t.state === st);
  const current = [...of('in_progress'), ...of('open').sort(soonestClosing)];
  const hero = current[0] ?? null;
  const more = current.slice(1);
  // The latest results first, as on the results page.
  const handedIn = (t: StudentTest) => (t.attempt?.submitted_at ? new Date(t.attempt.submitted_at).getTime() : 0);
  const done = of('done').sort((a, b) => handedIn(b) - handedIn(a));
  const upcoming = of('upcoming');
  const missed = of('missed');
  // A test under way opens straight away; a new one asks first.
  const start = (t: StudentTest) => (t.state === 'in_progress' ? navigate(`/s/write/${t.id}`, { state: from && { from } }) : setStarting(t));

  return (
    <div className="grid items-start gap-5 desk:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        {!tests.length ? empty : hero ? <Hero t={hero} onStart={() => start(hero)} /> : <AllCaughtUp next={upcoming[0] ?? null} />}
        {more.length > 0 && (
          <Section title="Also open" n={more.length}>
            {more.map((t) => {
              const resume = t.state === 'in_progress';
              return (
                <Row
                  key={t.id}
                  title={t.title}
                  meta={resume ? 'Under way · continue it' : t.closes_at ? `${facts(t)} · closes ${whenDate(new Date(t.closes_at))}` : facts(t)}
                  trailing={resume ? <Badge tone="warning">Resume</Badge> : null}
                  onClick={() => start(t)}
                />
              );
            })}
          </Section>
        )}
        {upcoming.length > 0 && (
          <Section title="Coming up" n={upcoming.length}>
            {upcoming.map((t) => (
              <Row key={t.id} title={t.title} meta={`Opens ${t.opens_at ? whenDate(new Date(t.opens_at)) : 'soon'} · ${facts(t)}`} />
            ))}
          </Section>
        )}
      </div>
      <div className="flex flex-col gap-5">
        {aside}
        {tests.length > 0 && (
          <Section
            title="Results"
            n={done.length}
            action={
              allResults && done.length > 0 ? (
                <Link to="/s/results" className="text-[0.875rem] font-medium text-muted-foreground no-underline hover:text-foreground">
                  All results
                </Link>
              ) : undefined
            }
          >
            {done.length ? (
              // Home shows the latest five beside its link to all results; a course page, with no such page, shows them all.
              (allResults ? done.slice(0, 5) : done).map((t) => (
                <Row
                  key={t.id}
                  title={t.title}
                  meta={t.attempt?.submitted_at ? `Submitted ${when(new Date(t.attempt.submitted_at))}` : null}
                  trailing={
                    <span className="shrink-0 font-semibold tabular-nums">
                      {marks(t.attempt?.score ?? null)}/{marks(t.attempt?.max_score ?? null)}
                    </span>
                  }
                  to={t.attempt ? `/s/result/${t.attempt.id}` : undefined}
                  state={from && { from }}
                />
              ))
            ) : (
              <li className="border-t border-border px-4 py-4 text-sm text-muted-foreground">Your marks show here after you submit a test.</li>
            )}
          </Section>
        )}
        {missed.length > 0 && (
          <Section title="Missed" n={missed.length} alert>
            {missed.map((t) => (
              <Row key={t.id} title={t.title} meta={t.closes_at ? `Closed ${whenDate(new Date(t.closes_at))}` : null} />
            ))}
          </Section>
        )}
      </div>
      <StartDialog test={starting} from={from} onClose={() => setStarting(null)} />
    </div>
  );
}

/** The test to write now, with its one button. */
function Hero({ t, onStart }: { t: StudentTest; onStart: () => void }) {
  const resume = t.state === 'in_progress';
  const closes = t.closes_at ? new Date(t.closes_at) : null;
  const deadline = t.attempt?.deadline_at ? new Date(t.attempt.deadline_at) : null;
  const soon = !!closes && closes.getTime() - Date.now() < 3 * 3_600_000;
  return (
    <Card aria-label={resume ? 'Under way' : 'Open now'} className="flex flex-col gap-4 p-5 desk:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[0.875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{resume ? 'Under way' : 'Open now'}</span>
        {resume && deadline ? <Badge tone="warning">Ends {time(deadline)}</Badge> : closes ? <Badge tone={soon ? 'warning' : 'neutral'}>{left(closes)} left</Badge> : null}
      </div>
      <h2 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">{t.title}</h2>
      <p className="text-sm tabular-nums text-muted-foreground">
        {facts(t)}
        {!resume && closes ? ` · closes ${whenDate(closes)}` : ''}
      </p>
      <Button size="lg" className="w-fit" onClick={onStart}>
        {resume ? 'Continue test' : 'Start test'}
        <Icon name="arrow-right-line" className="size-4" />
      </Button>
    </Card>
  );
}

/** Nothing to write right now: says so, and when the next test opens if there is one. */
function AllCaughtUp({ next }: { next: StudentTest | null }) {
  return (
    <Card className="flex items-center gap-4 p-5 desk:p-6">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-success-soft text-success-text">
        <Icon name="check-line" className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">Nothing to write now</span>
        <span className="block text-sm text-muted-foreground">
          {next ? `${next.title} opens ${next.opens_at ? whenDate(new Date(next.opens_at)) : 'soon'}.` : 'Your next test shows up here.'}
        </span>
      </span>
    </Card>
  );
}

/** The student's courses, one row each: whether a test is open, and when the first one closes. */
export function CourseList({ courses }: { courses: StudentCourse[] }) {
  return (
    <Section title="Your courses" n={courses.length}>
      {courses.map((c) => (
        <Row
          key={c.id}
          icon="school-line"
          title={c.name}
          meta={c.open === 0 ? 'No test open right now' : `${count(c.open, 'test')} open${c.closes_at ? ` · closes ${whenDate(new Date(c.closes_at))}` : ''}`}
          trailing={c.open > 0 ? <Badge tone="success">{c.open} open</Badge> : null}
          to={studentCoursePath(c)}
        />
      ))}
    </Section>
  );
}

/**
 * Today's classes from the timetable, each with Join when the tutor gave a link to join it online; on a day with none, the next
 * class. Joining opens the tutor's chosen service in a new tab, so the row names where it goes.
 */
function ClassesCard({ classes }: { classes: HomeData['classes'] }) {
  const today = classes?.today ?? [];
  const next = classes?.next ?? null;
  if (!today.length && !next) return null;
  const rows = today.length ? today : [next!];
  return (
    <Section title={today.length ? "Today's classes" : 'Next class'} n={today.length > 1 ? today.length : undefined}>
      {rows.map((t) => {
        // Join only on the day: the next class, on a later day, shows its time without it.
        const link = today.length && t.join_url && isOpenableLink(t.join_url) ? t.join_url : null;
        const at = today.length ? startLabel(t.starts_at) : `${shortDate(dayOf(next!.day))} · ${startLabel(t.starts_at)}`;
        return (
          <Row
            key={t.id}
            icon="time-line"
            title={`${at} · ${t.name}`}
            meta={[lengthLabel(t.minutes), link ? `on ${linkHost(link)}` : null, t.note].filter(Boolean).join(' · ')}
            trailing={
              link ? (
                <a href={link} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: 'sm' })}>
                  Join
                </a>
              ) : null
            }
          />
        );
      })}
    </Section>
  );
}

/** The fee owed, the oldest month first; or the payment waiting for the tutor; or this month's paid. It opens Fees, to pay by UPI. */
function FeeCard({ fee }: { fee: HomeData['fee'] }) {
  if (!fee) return null;
  const unpaid = fee.owing.filter((m) => m.status === 'unpaid');
  let title: string;
  let meta: string;
  let tone: 'danger' | 'success' | undefined;
  if (unpaid.length) {
    const owed = unpaid.reduce((n, m) => n + m.left, 0);
    const late = unpaid.some((m) => m.late);
    const first = unpaid[0];
    title = `${inr(owed)} to pay`;
    meta =
      unpaid.length === 1
        ? [monthName(first.month), first.due_on ? `${first.late ? 'was due' : 'due'} ${dueDay(first.due_on)}` : null].filter(Boolean).join(' · ')
        : `For ${monthsList(unpaid.map((m) => m.month))}`;
    if (late) tone = 'danger';
  } else if (fee.owing.length) {
    title = 'Waiting for your tutor';
    meta = `You said you paid for ${monthsList(fee.owing.map((m) => m.month))}`;
  } else if (fee.month) {
    title = `${monthName(fee.month.month)} is paid`;
    meta = 'Receipts are in Fees';
    tone = 'success';
  } else return null;
  return (
    <Section title="Fees">
      <Row icon="wallet-line" title={title} meta={meta} metaTone={tone} to="/s/fees" />
    </Section>
  );
}

/** This month's attendance, every class together, once a register with the student on it has been taken. */
function AttendanceCard({ a }: { a: HomeData['attendance'] }) {
  if (!a || !a.classes) return null;
  const away = a.absent_days ?? [];
  const shown = away
    .slice(0, 3)
    .map((x) => shortDate(dayOf(x)))
    .join(', ');
  return (
    <Section title="Attendance this month">
      <Row
        icon="list-check-line"
        title={`Here at ${a.present} of ${count(a.classes, 'class', 'classes')}`}
        meta={away.length ? `Away ${shown}${away.length > 3 ? ` and ${count(away.length - 3, 'more day', 'more days')}` : ''}` : 'Not away once'}
      />
    </Section>
  );
}
