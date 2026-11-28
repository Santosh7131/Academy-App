// The tutor's Home: four figures for today (tests open, handed in, writing now, AI credit), then the tests open now, coming up and
// finished lately, one list under the other, with what needs the tutor and their groups and courses beside them. Read from
// GET /teacher/home, again every minute.
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Progress, Table } from '@/components/ui/bits';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { count, fullDay, groupName, inr, parseTime, when, whenShort } from '@/lib/format';
import { useSession, type Level } from '@/lib/session';
import { classOf, coursePath, groupPath, useTeacherHome, type HomeTest, type TeacherHome } from '@/lib/teacher';

type Row = { t: HomeTest & { course_id?: string | null; course?: string | null }; cls: string };

const far = (s: string | null | undefined) => parseTime(s)?.getTime() ?? Number.MAX_SAFE_INTEGER;

/** Every test open now or coming up, with the class it is for: what closes first comes first, a test with no end last. */
function testsOf(d: TeacherHome, levels: Level[]) {
  const open: Row[] = [];
  const coming: Row[] = [];
  for (const g of d.groups) {
    const cls = groupName(g.class_level, g.subject, levels);
    g.live.forEach((t) => open.push({ t, cls }));
    g.posted.forEach((t) => coming.push({ t, cls }));
  }
  for (const c of d.courses ?? []) {
    c.live.forEach((t) => open.push({ t, cls: c.name }));
    c.posted.forEach((t) => coming.push({ t, cls: c.name }));
  }
  open.sort((a, b) => far(a.t.closes_at) - far(b.t.closes_at));
  coming.sort((a, b) => far(a.t.opens_at) - far(b.t.opens_at));
  return { open, coming };
}

/** When a test opens or closes: in a cell of its own on a computer ("Today, 9:30 pm"), and in the line under its name on a phone ("closes today 9:30 pm"). */
type When = { cell: string; line: string };

function moment(s: string | null | undefined, word: string, none: When): When {
  const t = parseTime(s);
  return t ? { cell: whenShort(t), line: `${word} ${when(t)}` } : none;
}

/** "6/14" and a bar. */
function HandedIn({ t }: { t: HomeTest }) {
  return (
    <span className="inline-flex items-center justify-end gap-2.5 tabular-nums">
      {t.submitted}/{t.assigned}
      <Progress value={t.assigned ? t.submitted / t.assigned : 0} label={`${t.submitted} of ${t.assigned} handed in`} className="w-12 desk:w-20" />
    </span>
  );
}

/**
 * A table of tests; a row opens the test's results. The title is the link, so the keyboard gets there too. From 1024px wide the
 * columns have set widths, so the lists one under the other line up. How many are writing a test now sits beside its name.
 */
function TestTable({ rows, at, whenLabel, writing, none }: { rows: Row[]; at: (t: HomeTest) => When; whenLabel: string; writing?: boolean; none: string }) {
  const navigate = useNavigate();
  if (!rows.length) return <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">{none}</p>;
  return (
    <Table className="min-[64rem]:table-fixed">
      <thead>
        <tr>
          <th>Test</th>
          <th className="hidden desk:table-cell min-[64rem]:w-32">Class</th>
          <th className="hidden desk:table-cell min-[64rem]:w-44">{whenLabel}</th>
          <th className="text-right! min-[64rem]:w-38">Handed in</th>
          <th className="w-6 min-[64rem]:w-11" aria-hidden />
        </tr>
      </thead>
      <tbody>
        {rows.map(({ t, cls }) => (
          <tr key={t.id} onClick={() => navigate(`/t/tests/${t.id}`)} className="cursor-pointer hover:[&>td]:bg-accent">
            <td>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link to={`/t/tests/${t.id}`} className="text-sm font-[550] text-card-foreground no-underline hover:underline" onClick={(e) => e.stopPropagation()}>
                  {t.title}
                </Link>
                {writing && t.writing > 0 && <Badge tone="warning">{t.writing} writing</Badge>}
              </span>
              <span className="block text-[0.875rem] text-muted-foreground desk:hidden">
                {cls} · {at(t).line}
              </span>
            </td>
            <td className="hidden text-muted-foreground desk:table-cell">{cls}</td>
            <td className="hidden whitespace-nowrap text-muted-foreground desk:table-cell">{at(t).cell}</td>
            <td className="text-right">
              <HandedIn t={t} />
            </td>
            <td className="text-right text-muted-foreground">
              <Icon name="right-line" className="ml-auto size-4" />
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function Tests({ d, levels }: { d: TeacherHome; levels: Level[] }) {
  const { open, coming } = testsOf(d, levels);
  const finished: Row[] = (d.finished ?? []).map((t) => ({
    t: { ...t, class_level: t.class_level ?? undefined, subject_id: t.subject_id ?? undefined, subject: t.subject ?? undefined, opens_at: null, time_limit_min: null },
    cls: classOf(t, levels),
  }));
  if (!open.length && !coming.length && !finished.length) {
    return (
      <Card aria-label="Tests">
        <EmptyState
          icon="task-line"
          title="No tests yet"
          action={
            <Link to="/t/make" className={buttonVariants()}>
              <Icon name="add-line" className="size-4" />
              Make tests
            </Link>
          }
        >
          Click Make tests and add a question paper, as photos or a PDF. AI reads the questions, and you check them before the test goes out.
        </EmptyState>
      </Card>
    );
  }
  // One list under the other, not tabs: what finished lately is in sight without a click, and fills the column. A list with
  // nothing in it is left out, except what is open now, which says so.
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card aria-label="Open now">
        <CardHead title={<Counted title="Open now" n={open.length} />} />
        <TestTable
          rows={open}
          whenLabel="Closes"
          at={(t) => moment(t.closes_at, 'closes', { cell: 'No end', line: 'no closing time' })}
          writing
          none="No test is open right now."
        />
      </Card>
      {coming.length > 0 && (
        <Card aria-label="Coming up">
          <CardHead title={<Counted title="Coming up" n={coming.length} />} />
          <TestTable rows={coming} whenLabel="Opens" at={(t) => moment(t.opens_at, 'opens', { cell: 'Not set', line: 'opens later' })} none="Nothing is coming up." />
        </Card>
      )}
      {finished.length > 0 && (
        <Card aria-label="Finished lately">
          <CardHead title={<Counted title="Finished lately" n={finished.length} />} />
          {/* Finished because its time ran out, or before that because everyone handed it in: the phone app's words for each. */}
          <TestTable
            rows={finished}
            // Not "Closed": a test everyone handed in finishes before its closing time, and its cell says so.
            whenLabel="Finished"
            at={(t) =>
              (parseTime(t.closes_at)?.getTime() ?? Infinity) <= new Date(d.server_now).getTime()
                ? moment(t.closes_at, 'closed', { cell: '', line: '' })
                : { cell: 'Everyone handed it in', line: 'everyone handed it in' }
            }
            none="No test has finished yet."
          />
          <p className="border-t border-border px-4 py-3 text-[0.875rem] text-muted-foreground">Older tests are on each group's or course's page.</p>
        </Card>
      )}
    </div>
  );
}

/** A card's title with how many are in it beside it, in the muted colour. */
function Counted({ title, n }: { title: string; n: number }) {
  return (
    <h2 className="flex items-baseline gap-2 text-[1.0625rem] font-semibold">
      {title}
      <span className="text-[0.875rem] font-medium tabular-nums text-muted-foreground">{n}</span>
    </h2>
  );
}

type Need = { icon: IconName; title: string; meta: string; to: string };

/** What needs the tutor: students waiting to be let in, papers to finish, tests left open a week, and inviting the first students. */
function needsOf(d: TeacherHome, levels: Level[]): Need[] {
  const papers = d.papers ?? [];
  const stale = d.stale ?? [];
  const noPeople = d.groups.every((g) => g.students === 0) && (d.courses ?? []).every((c) => c.people === 0);
  const hasClass = d.groups.length > 0 || (d.courses ?? []).length > 0;
  const code = d.tuition.join_code ?? '';
  const needs: Need[] = [];
  if (d.pending_requests > 0) {
    needs.push({
      icon: 'user-add-line',
      title: d.pending_requests === 1 ? '1 student wants to join' : `${d.pending_requests} students want to join`,
      meta: 'Let them in, or decline',
      to: '/t/requests',
    });
  }
  if (papers.length) {
    const first = papers[0]!;
    needs.push({
      icon: 'file-line',
      title: count(papers.length, 'paper') + ' to finish',
      meta: papers.length === 1 ? `${first.exam_name} · ${classOf(first, levels)}` : `${first.exam_name} and ${papers.length - 1} more`,
      to: papers.length === 1 ? `/t/papers/${first.id}` : '/t/papers',
    });
  }
  if (stale.length) {
    const first = stale[0]!;
    needs.push({
      icon: 'time-line',
      title: stale.length === 1 ? '1 test open for a week' : `${stale.length} tests open for a week`,
      meta: `${first.title}: ${first.waiting} still to hand in`,
      to: `/t/tests/${first.id}`,
    });
  }
  if (d.pending_requests === 0 && noPeople && hasClass && code.length === 6) {
    needs.push({ icon: 'share-forward-line', title: 'Invite your students', meta: `Join code ${code.slice(0, 3)}-${code.slice(3)}`, to: '/t/invite' });
  }
  return needs;
}

function ListRow({ icon, title, meta, end, to }: { icon: IconName; title: string; meta: string; end?: string; to: string }) {
  return (
    <li className="border-t border-border">
      <Link to={to} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 no-underline outline-none hover:bg-accent focus-visible:bg-accent">
        <span className="grid size-8 place-items-center rounded-md bg-secondary text-secondary-foreground">
          <Icon name={icon} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-[550] leading-snug">{title}</span>
          <span className="block truncate text-[0.875rem] leading-snug text-muted-foreground">{meta}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[0.875rem] tabular-nums text-muted-foreground">
          {end}
          {!end && <Icon name="right-line" className="size-4" />}
        </span>
      </Link>
    </li>
  );
}

function Side({ d, levels }: { d: TeacherHome; levels: Level[] }) {
  const needs = needsOf(d, levels);
  const classes = [
    ...d.groups.map((g) => ({
      key: `${g.class_level}:${g.subject_id}`,
      icon: 'group-line' as IconName,
      title: groupName(g.class_level, g.subject, levels),
      meta: count(g.students, 'student'),
      open: g.live.length,
      to: groupPath(g.class_level, g.subject_id),
    })),
    ...(d.courses ?? []).map((c) => ({
      key: c.id,
      icon: 'book-line' as IconName,
      title: c.name,
      meta: `Course · ${count(c.people, 'person', 'people')}`,
      open: c.live.length,
      to: coursePath(c.id),
    })),
  ];
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <NeedsYou needs={needs} className="hidden wide:block" />
      <Card aria-label="Groups and courses">
        <CardHead title="Groups & courses">
          <Link to="/t/classes" className="text-[0.875rem] font-medium text-foreground no-underline hover:underline">
            See all
          </Link>
        </CardHead>
        <ul>
          {classes.slice(0, 8).map((c) => (
            <ListRow key={c.key} icon={c.icon} title={c.title} meta={c.meta} end={c.open ? `${c.open} open` : undefined} to={c.to} />
          ))}
        </ul>
        {classes.length > 8 && <p className="border-t border-border px-4 py-2.5 text-[0.875rem] text-muted-foreground">And {classes.length - 8} more</p>}
      </Card>
    </div>
  );
}

/** What needs the tutor, as a card; nothing at all when nothing does. */
function NeedsYou({ needs, className }: { needs: Need[]; className?: string }) {
  if (!needs.length) return null;
  return (
    <Card aria-label="Needs you" className={className}>
      <CardHead title="Needs you">
        <Badge tone="warning">{needs.length}</Badge>
      </CardHead>
      <ul>
        {needs.map((n) => (
          <ListRow key={n.title} {...n} />
        ))}
      </ul>
    </Card>
  );
}

/** One figure on Home: what it counts, the figure, and a line under it. A tile that leads somewhere is a link. */
function Stat({ icon, label, value, foot, to, children }: { icon: IconName; label: string; value: ReactNode; foot?: string; to?: string; children?: ReactNode }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className="truncate text-[0.875rem] font-medium text-muted-foreground">{label}</span>
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground">
          <Icon name={icon} className="size-4" />
        </span>
      </span>
      <span className="whitespace-nowrap text-[1.75rem] font-[650] leading-none tracking-[-0.02em] tabular-nums">{value}</span>
      {children}
      {foot && <span className="text-[0.875rem] text-muted-foreground">{foot}</span>}
    </>
  );
  const tile = 'flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground';
  return to ? (
    <Link to={to} className={cn(tile, 'no-underline outline-none hover:bg-accent focus-visible:outline-2 focus-visible:outline-foreground')}>
      {body}
    </Link>
  ) : (
    <div className={tile}>{body}</div>
  );
}

/** Today in four figures: tests open now, how many have handed them in, who is writing one, and the AI credit left. */
function Summary({ d, levels }: { d: TeacherHome; levels: Level[] }) {
  const { open, coming } = testsOf(d, levels);
  const handed = open.reduce((n, r) => n + r.t.submitted, 0);
  const given = open.reduce((n, r) => n + r.t.assigned, 0);
  const writing = open.reduce((n, r) => n + r.t.writing, 0);
  const credit = d.credit;
  // In the AI credit page's words (plan.tsx): about so many pages, or questions when not even a page is left.
  const pages = credit && credit.page_paise > 0 ? Math.floor(credit.balance_paise / credit.page_paise) : 0;
  const questions = credit && credit.question_paise > 0 ? Math.floor(credit.balance_paise / credit.question_paise) : 0;
  return (
    <section
      aria-label="Today"
      // Two to a row up to 1152px wide, where an odd last tile takes the whole row; all in one row from there, where the figures fit.
      className={cn('grid grid-cols-2 gap-3 desk:gap-4 max-[72rem]:[&>*:last-child:nth-child(odd)]:col-span-2', credit ? 'min-[72rem]:grid-cols-4' : 'min-[72rem]:grid-cols-3')}
    >
      <Stat icon="task-line" label="Open now" value={open.length} foot={coming.length ? `${count(coming.length, 'test')} coming up` : 'Nothing coming up'} />
      <Stat icon="list-check-line" label="Handed in" value={open.length ? `${handed} of ${given}` : 0} foot={open.length ? undefined : 'No test is open'}>
        {open.length > 0 && <Progress value={given ? handed / given : 0} label={`${handed} of ${given} handed in`} />}
      </Stat>
      <Stat icon="pencil-line" label="Writing now" value={writing} foot={writing ? (writing === 1 ? 'student in a test' : 'students in a test') : 'No one right now'} />
      {credit && (
        <Stat
          icon="sparkles-line"
          label="AI credit"
          value={inr(credit.balance_paise)}
          foot={pages ? `about ${count(pages, 'page')}` : questions ? `about ${count(questions, 'question')}` : 'Too little for AI work'}
          to="/t/credit"
        />
      )}
    </section>
  );
}

export function TutorHome() {
  useTitle('Home');
  const s = useSession();
  const home = useTeacherHome();
  const d = home.data;
  const hasClass = !!d && (d.groups.length > 0 || (d.courses ?? []).length > 0);
  return (
    <Page>
      <PageHead
        title="Home"
        lead={fullDay(new Date())}
        actions={
          <>
            <Link to="/t/invite" className={buttonVariants({ variant: 'outline' })}>
              <Icon name="link-line" className="size-4" />
              Invite students
            </Link>
            <Link to="/t/make" className={buttonVariants()}>
              <Icon name="add-line" className="size-4" />
              Make tests
            </Link>
          </>
        }
      />
      {home.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : home.isError && !d ? (
        <Card>
          <ErrorState error={home.error} onRetry={() => void home.refetch()} />
        </Card>
      ) : d && !hasClass ? (
        <Card>
          <EmptyState
            icon="group-line"
            title="No groups or courses yet"
            action={
              <Link to="/t/classes" className={buttonVariants()}>
                <Icon name="add-line" className="size-4" />
                Add a group or course
              </Link>
            }
          >
            Add a group, like 10th Maths, or a course. Then you can add your students and make your first test.
          </EmptyState>
        </Card>
      ) : d ? (
        <>
          <Summary d={d} levels={s.levels} />
          <div className={'grid grid-cols-1 items-start gap-5 wide:grid-cols-[minmax(0,1fr)_21rem]'}>
            {/* One column up to a wide screen, with what needs the tutor first; on a wide screen it heads the column beside the tests. */}
            <NeedsYou needs={needsOf(d, s.levels)} className="wide:hidden" />
            <Tests d={d} levels={s.levels} />
            <Side d={d} levels={s.levels} />
          </div>
        </>
      ) : null}
    </Page>
  );
}
