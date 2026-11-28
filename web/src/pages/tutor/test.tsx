// A test's page for the tutor: who has handed it in and their marks, how each question went, and what can be done with it (hand a
// draft out, close it early, let someone write it again, delete it). Read from GET /teacher/tests/:id/results every 30 seconds.
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice, Progress, Table } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tab, TabList, TabPanel, Tabs } from '@/components/ui/overlays';
import { api, isApiError, messageOf } from '@/lib/api';
import { count, defaultClosing, duration, groupName, marks, parseTime, percent, suggestedLimit, toLocalInput, when as whenAt, whenDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, stateOf, useRefreshTeacher, useTestResults, type ResultStudent, type TestResults } from '@/lib/teacher';
import { questionLink } from './question';
import { WorkedSolutions } from './solutions';

const LETTERS = 'ABCDEFGH';
const LIMITS = [10, 15, 20, 30, 45, 60, 90, 120, 180];

/** A test as GET /teacher/tests/:id gives it: what PATCH /teacher/tests/:id takes back, whole. */
type FullTest = {
  test: {
    id: string;
    title: string;
    class_level: number | null;
    subject_id: string | null;
    course_id: string | null;
    time_limit_min: number | null;
    opens_at: string | null;
    closes_at: string | null;
    shuffle: boolean;
    assign_all: boolean;
    assign_group: boolean;
    paper_id: string | null;
  };
  questions: { id: string }[];
  students: { id: string }[];
};

/**
 * Hands a draft out: when it opens and closes and how long students have, then posted. The test is saved whole with the new times
 * (PATCH takes the whole test), then published.
 */
export function HandOutDialog({ testId, open, onOpenChange, onDone }: { testId: string; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const [full, setFull] = useState<FullTest | null>(null);
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState(toLocalInput(defaultClosing()));
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read the test once the dialog opens, and start from its own times where it has them.
  const load = async () => {
    setError(null);
    try {
      const d = await api.get<FullTest>(`/teacher/tests/${testId}`);
      setFull(d);
      const closing = parseTime(d.test.closes_at);
      if (closing && closing.getTime() > Date.now()) setCloses(toLocalInput(closing));
      const opening = parseTime(d.test.opens_at);
      if (opening && opening.getTime() > Date.now()) setOpens(toLocalInput(opening));
      setLimit(String(d.test.time_limit_min ?? suggestedLimit(d.questions.length)));
    } catch (e) {
      setError(messageOf(e));
    }
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy || !full) return;
    const closing = new Date(closes);
    const opening = opens ? new Date(opens) : null;
    if (Number.isNaN(closing.getTime())) return setError('Choose when the test closes.');
    if (closing.getTime() <= Date.now() + 60_000) return setError('The closing time has passed. Choose a later one.');
    if (opening && opening >= closing) return setError('The test must close after it opens.');
    setBusy(true);
    setError(null);
    const t = full.test;
    try {
      await api.patch(`/teacher/tests/${testId}`, {
        title: t.title,
        ...(t.course_id ? {} : { class_level: t.class_level, subject_id: t.subject_id, assign_all: t.assign_all, assign_group: t.assign_group }),
        time_limit_min: limit ? Number(limit) : null,
        opens_at: opening ? opening.toISOString() : null,
        closes_at: closing.toISOString(),
        shuffle: t.shuffle,
        question_ids: full.questions.map((q) => q.id),
        student_ids: full.students.map((s) => s.id),
        paper_id: t.paper_id,
      });
      await api.post(`/teacher/tests/${testId}/publish`, { published: true });
      onOpenChange(false);
      onDone?.();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) void load();
      }}
    >
      <DialogContent title="Hand out this test" description="Students see it when it opens, and can write it until it closes.">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="opens" label="Opens" hint="Leave empty to open it now">
            <Input id="opens" type="datetime-local" value={opens} aria-describedby="opens-hint" onChange={(e) => setOpens(e.target.value)} />
          </Field>
          <Field id="closes" label="Closes">
            <Input id="closes" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />
          </Field>
          <Field id="limit" label="Time to write it">
            <Select id="limit" value={limit} onChange={(e) => setLimit(e.target.value)}>
              <option value="">No time limit</option>
              {LIMITS.map((m) => (
                <option key={m} value={m}>
                  {duration(m * 60)}
                </option>
              ))}
            </Select>
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} disabled={!full && !error} className="mt-1">
            {busy ? 'Handing it out…' : 'Hand it out'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const STATUS: Record<ResultStudent['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  submitted: { label: 'Handed in', tone: 'success' },
  writing: { label: 'Writing', tone: 'warning' },
  missed: { label: 'Missed', tone: 'danger' },
  not_started: { label: 'Not started', tone: 'neutral' },
};

function Students({ d, onRetake }: { d: TestResults; onRetake: (s: ResultStudent) => void }) {
  const navigate = useNavigate();
  if (!d.students.length) return <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">Nobody has this test yet.</p>;
  return (
    <Table>
      <thead>
        <tr>
          <th>Student</th>
          <th className="hidden desk:table-cell">Status</th>
          <th className="text-right!">Marks</th>
          <th className="hidden text-right! desk:table-cell">Time</th>
          <th className="desk:w-28" aria-hidden />
        </tr>
      </thead>
      <tbody>
        {d.students.map((s) => {
          const open = s.status === 'submitted' && s.attempt_id ? () => navigate(`/t/attempts/${s.attempt_id}`) : undefined;
          const status = (
            <>
              <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
              {s.auto_submitted && <span className="text-xs text-muted-foreground">time ran out</span>}
              {s.retake_pending && <Badge tone="info">Retake allowed</Badge>}
            </>
          );
          return (
            <tr key={s.id} onClick={open} className={open ? 'cursor-pointer hover:[&>td]:bg-accent' : undefined}>
              <td>
                {open ? (
                  <Link to={`/t/attempts/${s.attempt_id}`} onClick={(e) => e.stopPropagation()} className="text-sm font-[550] text-card-foreground no-underline hover:underline">
                    {s.display_name}
                  </Link>
                ) : (
                  <span className="text-sm font-[550]">{s.display_name}</span>
                )}
                {/* Below the desk width the status sits under the name, so the table fits a phone. */}
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5 desk:hidden">{status}</span>
              </td>
              <td className="hidden desk:table-cell">
                <span className="flex flex-wrap items-center gap-1.5">{status}</span>
              </td>
              <td className="whitespace-nowrap text-right tabular-nums">
                {s.score != null && s.status === 'submitted' ? (
                  <>
                    <span className="font-medium">
                      {marks(s.score)}/{marks(s.max_score)}
                    </span>
                    <span className="ml-2 text-muted-foreground">{percent(s.pct)}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">–</span>
                )}
              </td>
              <td className="hidden whitespace-nowrap text-right tabular-nums text-muted-foreground desk:table-cell">{s.time_taken_sec != null ? duration(s.time_taken_sec) : '–'}</td>
              <td className="text-right">
                {(s.status === 'submitted' || s.status === 'missed') && !s.retake_pending && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Allow a retake for ${s.display_name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRetake(s);
                    }}
                  >
                    <span className="desk:hidden">Retake</span>
                    <span className="hidden desk:inline">Allow a retake</span>
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function Questions({ d }: { d: TestResults }) {
  if (!d.questions.length) return <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">This test has no questions.</p>;
  const from = { to: `/t/tests/${d.test.id}`, label: d.test.title };
  return (
    <>
      {/* As on the phone: a question opens to be put right, and a new answer marks every test handed in again. */}
      <p className="border-t border-border px-4 py-2.5 text-[0.875rem] text-muted-foreground">Click a question to fix it. A new right answer marks every test handed in again.</p>
      <ol>
        {d.questions.map((q) => (
          <li key={q.id} className="border-t border-border">
            <Link
              {...questionLink(q.id, from)}
              className="grid grid-cols-[2rem_minmax(0,1fr)_1rem] gap-x-3 gap-y-2 px-4 py-3 text-foreground no-underline hover:bg-accent desk:grid-cols-[2rem_minmax(0,1fr)_14rem_1rem]"
            >
              <span className="pt-0.5 text-[0.875rem] font-medium tabular-nums text-muted-foreground">{q.n}</span>
              <div className="min-w-0">
                <MathText source={q.text} preview className="line-clamp-2 text-sm" />
                <p className="mt-1 text-[0.875rem] text-muted-foreground">
                  Answer {LETTERS[q.correct_option]}
                  {q.most_picked_wrong != null && ` · most picked wrong: ${LETTERS[q.most_picked_wrong]} (${q.option_counts[q.most_picked_wrong]})`}
                  {q.skipped > 0 && ` · ${q.skipped} skipped`}
                  {q.has_solution && ' · worked solution'}
                </p>
              </div>
              <div className="col-start-2 flex items-center gap-2.5 desk:col-start-3 desk:row-start-1 desk:justify-end">
                <span className="text-[0.875rem] tabular-nums text-muted-foreground">{q.correct_pct == null ? 'No answers yet' : `${percent(q.correct_pct)} right`}</span>
                {q.correct_pct != null && <Progress value={q.correct_pct} className="w-20" label={`${percent(q.correct_pct)} got it right`} />}
              </div>
              <Icon name="right-line" className="col-start-3 row-start-1 mt-0.5 size-4 text-muted-foreground desk:col-start-4" />
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}

export function TestPage() {
  const { id } = useParams();
  const s = useSession();
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const r = useTestResults(id);
  const d = r.data;
  useTitle(d?.test.title ?? 'Test');
  const [dialog, setDialog] = useState<'close' | 'delete' | 'handout' | 'remind' | null>(null);
  const [retake, setRetake] = useState<ResultStudent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (r.isPending) {
    return (
      <Page>
        <Card>
          <LoadingRows rows={4} />
        </Card>
      </Page>
    );
  }
  if (!d) {
    return (
      <Page>
        <Card>
          <ErrorState error={r.error} onRetry={() => void r.refetch()} />
        </Card>
      </Page>
    );
  }

  const t = d.test;
  const everyone = d.summary.assigned > 0 && d.summary.submitted >= d.summary.assigned;
  const state = stateOf({ ...t, everyone_done: everyone, writing: d.summary.writing });
  const cls = t.course_id ? (t.course ?? 'Course') : t.class_level != null && t.subject ? groupName(t.class_level, t.subject, s.levels) : 'Test';
  const back = t.course_id ? coursePath(t.course_id) : t.class_level != null && t.subject_id ? groupPath(t.class_level, t.subject_id) : '/t';
  const closes = parseTime(t.closes_at);
  const opens = parseTime(t.opens_at);
  const when =
    state === 'draft'
      ? 'Draft: students cannot see it yet'
      : state === 'coming'
        ? `Opens ${whenDate(opens!)}`
        : state === 'open'
          ? closes
            ? `Open until ${whenDate(closes)}`
            : 'Open'
          : closes && closes.getTime() <= new Date(t.now).getTime()
            ? `Closed ${whenDate(closes)}`
            : 'Everyone handed it in';
  const handed = d.students.filter((x) => x.attempt_id).length;
  const waiting = Math.max(0, d.summary.assigned - d.summary.submitted);

  const run = async (what: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await what();
      await refresh();
      setDialog(null);
      setRetake(null);
      setNotice(done);
      after?.();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHead
        back={{ to: back, label: cls }}
        title={t.title}
        lead={`${cls} · ${when}${t.time_limit_min ? ` · ${duration(t.time_limit_min * 60)} to write it` : ''}`}
        actions={
          <>
            {state === 'draft' && (
              <>
                <Button onClick={() => setDialog('handout')}>
                  <Icon name="send-plane-line" className="size-4" />
                  Hand it out
                </Button>
                <Link to={`/t/tests/${t.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
                  <Icon name="edit-line" className="size-4" />
                  Edit the test
                </Link>
              </>
            )}
            {state === 'open' && waiting > 0 && (
              <Button variant="outline" onClick={() => setDialog('remind')}>
                <Icon name="send-plane-line" className="size-4" />
                Remind students
              </Button>
            )}
            {state === 'open' && (
              <Button variant="outline" onClick={() => setDialog('close')}>
                Close it now
              </Button>
            )}
            <Menu>
              <MenuTrigger render={<Button variant="outline" size="icon" aria-label="More for this test" />}>
                <Icon name="more-2-line" />
              </MenuTrigger>
              <MenuContent side="bottom" align="end">
                {state !== 'draft' && (
                  <MenuItem onClick={() => navigate(`/t/tests/${t.id}/edit`)}>
                    <Icon name="settings-3-line" className="size-4 text-muted-foreground" />
                    Test settings
                  </MenuItem>
                )}
                <MenuItem onClick={() => navigate(`/t/tests/${t.id}/print`)}>
                  <Icon name="print-line" className="size-4 text-muted-foreground" />
                  Print as PDF
                </MenuItem>
                <MenuSeparator />
                <MenuItem onClick={() => setDialog('delete')} className="text-destructive-text">
                  <Icon name="delete-line" className="size-4" />
                  Delete the test
                </MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      {state !== 'draft' && (
        <Card aria-label="Summary" className="flex flex-row flex-wrap items-end gap-x-10 gap-y-4 px-5 py-4">
          <div className="flex flex-col gap-1">
            <span className="text-4xl font-[650] leading-none tracking-[-0.03em] tabular-nums">
              {d.summary.submitted}
              <span className="text-xl font-semibold text-muted-foreground">/{d.summary.assigned}</span>
            </span>
            <span className="text-sm text-muted-foreground">handed in</span>
          </div>
          {[
            ['average', percent(d.summary.average_pct)],
            ['highest', percent(d.summary.high_pct)],
            ['lowest', percent(d.summary.low_pct)],
            ['writing now', String(d.summary.writing)],
            ...(d.summary.missed ? [['missed it', String(d.summary.missed)]] : []),
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <span className="text-lg font-semibold tabular-nums">{value}</span>
              <span className="text-[0.875rem] text-muted-foreground">{label}</span>
            </div>
          ))}
        </Card>
      )}
      <Card>
        <Tabs defaultValue="students">
          <CardHead>
            <TabList className="-my-1">
              <Tab value="students">
                Students<span className="ml-1.5 tabular-nums text-muted-foreground">{d.students.length}</span>
              </Tab>
              <Tab value="questions">
                Questions<span className="ml-1.5 tabular-nums text-muted-foreground">{d.questions.length}</span>
              </Tab>
            </TabList>
            {state === 'open' && closes && <Count n={`Closes ${whenAt(closes)}`} className="hidden desk:inline" />}
          </CardHead>
          <TabPanel value="students">
            <Students d={d} onRetake={setRetake} />
          </TabPanel>
          <TabPanel value="questions">
            <WorkedSolutions testId={t.id} questions={d.questions} onWritten={() => void refresh()} />
            <Questions d={d} />
          </TabPanel>
        </Tabs>
      </Card>

      <HandOutDialog testId={t.id} open={dialog === 'handout'} onOpenChange={(o) => setDialog(o ? 'handout' : null)} onDone={() => void refresh().then(() => setNotice('Handed out. Students see it when it opens.'))} />
      <ConfirmDialog
        open={dialog === 'close'}
        onOpenChange={(o) => (setDialog(o ? 'close' : null), setError(null))}
        title="Close this test now?"
        confirm="Close the test"
        cancel="Keep it open"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void run(() => api.post(`/teacher/tests/${t.id}/close`), 'Closed. Anyone still writing has 10 minutes to finish.')}
      >
        <p>Students who have not started it can no longer write it.</p>
        <p>Anyone writing it right now gets 10 minutes to finish.</p>
        <p>Everyone who handed it in keeps their marks.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(o) => (setDialog(o ? 'delete' : null), setError(null))}
        title="Delete this test?"
        confirm={handed ? 'Delete the test and results' : 'Delete the test'}
        destructive
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(
            () => api.del(`/teacher/tests/${t.id}${handed ? '?with_results=1' : ''}`),
            'Deleted.',
            () => navigate(back, { replace: true }),
          )
        }
      >
        <p>{handed ? `${handed === 1 ? '1 student has' : `${handed} students have`} written it. Their results go with it, and this cannot be undone.` : 'This cannot be undone. Its questions stay in the question bank.'}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'remind'}
        onOpenChange={(o) => (setDialog(o ? 'remind' : null), setError(null))}
        title="Remind the students?"
        confirm="Send the reminder"
        cancel="Not now"
        busy={busy}
        error={error}
        onConfirm={() => {
          let sent = 0;
          void run(
            () => api.post<{ students: number }>(`/teacher/tests/${t.id}/remind`).then((x) => (sent = x.students)),
            '',
            () => setNotice(`Reminder sent to ${count(sent, 'student')}.`),
          );
        }}
      >
        <p>
          {count(waiting, 'student')} {waiting === 1 ? 'has' : 'have'} not handed in <span className="font-medium text-foreground">{t.title}</span>. Each one with
          AnyTutor on their phone gets this notification:
        </p>
        <div className="rounded-lg border border-border bg-muted px-3 py-2.5">
          <span className="block font-medium text-foreground">{t.title}</span>
          <span className="block">Your tutor reminds you to write this test. {closes ? `It closes ${whenDate(closes)}.` : 'It is still open.'}</span>
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!retake}
        onOpenChange={(o) => (!o && setRetake(null), setError(null))}
        title={`Allow ${retake?.display_name ?? 'them'} a retake?`}
        confirm="Allow a retake"
        busy={busy}
        error={error}
        onConfirm={() => retake && void run(() => api.post(`/teacher/tests/${t.id}/retake`, { student_id: retake.id }), `${retake.display_name} can write it once more.`)}
      >
        <p>They can write it once more. It starts when they open the test, and their newest try is the one in the results.</p>
      </ConfirmDialog>
      {isApiError(r.error) && <Notice tone="warning">{r.error.message}</Notice>}
    </Page>
  );
}
