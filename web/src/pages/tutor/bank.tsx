// The Bank: every test the tuition has posted, once each, kept so it can be posted again another week or for another class
// (GET /teacher/bank). Narrowed by class or course and by subject; Post again asks when, then makes a new test from the same
// questions for the same students and posts it. The phone app's BankScreen (app/lib/features/teacher/bank_screen.dart).
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, Notice, Table } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { className, count, day, defaultClosing, duration, groupName, parseTime, suggestedLimit, time, toLocalInput, whenDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useRefreshTeacher } from '@/lib/teacher';

type BankPaper = {
  id: string;
  title: string;
  class_level: number | null;
  course_id: string | null;
  course: string | null;
  subject_id: string | null;
  subject: string | null;
  question_count: number;
  time_limit_min: number | null;
  shuffle: boolean;
  opens_at: string | null;
  closes_at: string | null;
  assign_all: boolean;
  assign_group: boolean;
  chosen: number;
  last_given: string | null;
  uses: number;
};

const LIMITS = [5, 10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 120, 150, 180];

const placeKey = (p: BankPaper) => (p.course_id ? `course:${p.course_id}` : `class:${p.class_level}`);

/** "Given Thu 29 Oct", "Given 3 times · last Thu 29 Oct"; a test that has not opened yet is "Coming up". */
function given(p: BankPaper): string {
  const at = parseTime(p.last_given);
  const ahead = !!at && at.getTime() > Date.now();
  if (p.uses <= 1) return at ? `${ahead ? 'Coming up' : 'Given'} ${day(at)}` : '';
  return `Given ${count(p.uses, 'time')}${at ? ` · ${ahead ? 'next' : 'last'} ${day(at)}` : ''}`;
}

export function BankPage() {
  useTitle('Bank');
  const s = useSession();
  const bank = useQuery({
    queryKey: ['teacher', s.tuitionId, 'bank'],
    queryFn: ({ signal }) => api.get<{ papers: BankPaper[] }>('/teacher/bank', { signal }).then((r) => r.papers),
    enabled: !!s.tuitionId,
  });
  const [place, setPlace] = useState('');
  const [subject, setSubject] = useState('');
  const [posting, setPosting] = useState<BankPaper | null>(null);
  const [posted, setPosted] = useState<{ id: string; line: string } | null>(null);

  const all = bank.data ?? [];
  const forWhom = (p: BankPaper) => (p.course_id ? (p.course ?? 'Course') : p.subject ? groupName(p.class_level ?? 0, p.subject, s.levels) : className(p.class_level, s.levels));
  const places = useMemo(() => {
    const m = new Map<string, { name: string; n: number; order: number }>();
    for (const p of all) {
      const k = placeKey(p);
      const e = m.get(k) ?? { name: p.course_id ? (p.course ?? 'Course') : className(p.class_level, s.levels), n: 0, order: p.course_id ? 1 << 20 : (p.class_level ?? 0) };
      e.n++;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => a[1].order - b[1].order || a[1].name.localeCompare(b[1].name));
  }, [all, s.levels]);
  const inPlace = all.filter((p) => !place || placeKey(p) === place);
  const subjects = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const p of inPlace) {
      if (p.course_id || !p.subject_id) continue;
      const e = m.get(p.subject_id) ?? { name: p.subject ?? 'No subject', n: 0 };
      e.n++;
      m.set(p.subject_id, e);
    }
    return [...m.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [inPlace]);
  const shown = inPlace.filter((p) => !subject || p.subject_id === subject);
  const courses = all.filter((p) => p.course_id).length;
  const allLabel = courses === 0 ? 'All classes' : courses === all.length ? 'All courses' : 'All classes and courses';

  return (
    <Page>
      <PageHead
        title="Bank"
        lead={all.length ? (shown.length === all.length ? `${count(all.length, 'test')} · every test you post is kept here, to post again.` : `${shown.length} of ${count(all.length, 'test')}`) : 'Every test you post is kept here, to post again.'}
      />
      {posted && (
        <Notice
          tone="success"
          action={
            <Link to={`/t/tests/${posted.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Open the test
            </Link>
          }
        >
          {posted.line}
        </Notice>
      )}
      <Card>
        {bank.isPending ? (
          <LoadingRows rows={5} />
        ) : bank.isError ? (
          <ErrorState error={bank.error} onRetry={() => void bank.refetch()} />
        ) : all.length === 0 ? (
          <EmptyState icon="book-2-line" title="Nothing in the Bank yet">
            Every test you post is kept here, so you can post it again another week or for another class.
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 px-4 py-3">
              <div className="w-full desk:w-60">
                <Select
                  aria-label="Class or course"
                  value={place}
                  onChange={(e) => {
                    setPlace(e.target.value);
                    setSubject('');
                  }}
                >
                  <option value="">
                    {allLabel} ({all.length})
                  </option>
                  {places.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.name} ({v.n})
                    </option>
                  ))}
                </Select>
              </div>
              {subjects.length > 0 && (
                <div className="w-full desk:w-52">
                  <Select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
                    <option value="">All subjects</option>
                    {subjects.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.name} ({v.n})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>
            <Table>
              <thead>
                <tr>
                  <th>Test</th>
                  <th className="hidden desk:table-cell">For</th>
                  <th className="hidden desk:table-cell">Given</th>
                  <th className="w-px" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/t/tests/${p.id}`} className="text-sm font-[550] text-card-foreground no-underline hover:underline">
                        {p.title}
                      </Link>
                      <span className="block text-[0.875rem] text-muted-foreground">
                        <span className="desk:hidden">{forWhom(p)} · </span>
                        {count(p.question_count, 'question')}
                      </span>
                      {/* On a phone when it was given has a line of its own, so no line there ends on a "·". */}
                      {given(p) && <span className="block text-[0.875rem] text-muted-foreground desk:hidden">{given(p)}</span>}
                    </td>
                    <td className="hidden text-muted-foreground desk:table-cell">{forWhom(p)}</td>
                    <td className="hidden whitespace-nowrap text-muted-foreground desk:table-cell">{given(p)}</td>
                    <td className="text-right">
                      <Button variant="outline" size="sm" onClick={() => (setPosted(null), setPosting(p))}>
                        <Icon name="send-plane-line" className="size-4" />
                        Post again
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
      </Card>
      {posting && (
        <PostAgainDialog
          paper={posting}
          forWhom={forWhom(posting)}
          onClose={() => setPosting(null)}
          onPosted={(id, line) => {
            setPosting(null);
            setPosted({ id, line });
            void bank.refetch();
          }}
        />
      )}
    </Page>
  );
}

/**
 * When to post a test again, then posted: a new test from the latest one's questions, for the same group, course or chosen students.
 * A test that was made but could not be posted is taken away again, so no draft nobody asked for is left behind.
 */
function PostAgainDialog({ paper, forWhom, onClose, onPosted }: { paper: BankPaper; forWhom: string; onClose: () => void; onPosted: (id: string, line: string) => void }) {
  const refresh = useRefreshTeacher();
  const [name, setName] = useState(paper.title);
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState(toLocalInput(defaultClosing()));
  const [limit, setLimit] = useState(String(paper.time_limit_min ?? suggestedLimit(paper.question_count)));
  const [shuffle, setShuffle] = useState(paper.shuffle !== false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = paper.course_id
    ? 'Goes to everyone in the course.'
    : paper.assign_group || paper.assign_all
      ? 'Goes to the whole group.'
      : `Goes to the ${count(paper.chosen, 'student')} chosen before.`;
  const limits = limit && !LIMITS.includes(Number(limit)) ? [...LIMITS, Number(limit)].sort((a, b) => a - b) : LIMITS;

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    const closing = new Date(closes);
    const opening = opens ? new Date(opens) : null;
    if (!name.trim()) return setError('Give the test a name.');
    if (Number.isNaN(closing.getTime())) return setError('Choose when the test closes.');
    if (closing.getTime() <= Date.now() + 60_000) return setError('The closing time has passed. Choose a later one.');
    if (opening && opening >= closing) return setError('The test must close after it opens.');
    setBusy(true);
    setError(null);
    try {
      const d = await api.get<{
        test: { class_level: number | null; subject_id: string | null; course_id: string | null; assign_group: boolean; assign_all: boolean; paper_id: string | null };
        questions: { id: string }[];
        students: { id: string }[];
      }>(`/teacher/tests/${paper.id}`);
      const t = d.test;
      const group = t.assign_group || t.assign_all;
      const made = await api.post<{ id: string }>('/teacher/tests', {
        title: name.trim(),
        question_ids: d.questions.map((q) => q.id),
        time_limit_min: limit ? Number(limit) : null,
        opens_at: opening ? opening.toISOString() : null,
        closes_at: closing.toISOString(),
        shuffle,
        ...(t.paper_id ? { paper_id: t.paper_id } : {}),
        ...(t.course_id
          ? { course_id: t.course_id }
          : { class_level: t.class_level, subject_id: t.subject_id, assign_all: false, assign_group: group, student_ids: group ? [] : d.students.map((x) => x.id) }),
      });
      try {
        await api.post(`/teacher/tests/${made.id}/publish`, { published: true });
      } catch (err) {
        await api.del(`/teacher/tests/${made.id}`).catch(() => undefined);
        throw err;
      }
      void refresh();
      const sameDay = opening && opening.toDateString() === closing.toDateString();
      const closesLine = sameDay ? `closes at ${time(closing)}` : `closes ${whenDate(closing)}`;
      onPosted(made.id, `${name.trim()} ${opening ? `opens ${whenDate(opening)}` : 'is open now'} and ${closesLine}. Students are told when it opens.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Post again" description={`${forWhom} · ${count(paper.question_count, 'question')}. ${who}`}>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="again-name" label="Test name">
            <Input id="again-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="again-opens" label="Opens" hint="Leave it empty to open it now.">
            <Input id="again-opens" type="datetime-local" value={opens} aria-describedby="again-opens-hint" onChange={(e) => setOpens(e.target.value)} />
          </Field>
          <Field id="again-closes" label="Closes">
            <Input id="again-closes" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />
          </Field>
          <Field id="again-limit" label="Time to finish">
            <Select id="again-limit" value={limit} onChange={(e) => setLimit(e.target.value)}>
              <option value="">No time limit</option>
              {limits.map((m) => (
                <option key={m} value={m}>
                  {duration(m * 60)}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} />
            Mix the questions up for each student
          </label>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} className="mt-1">
            {busy ? 'Posting…' : 'Post it'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
