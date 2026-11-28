// A test made or changed by hand: its name, questions chosen from the tuition's own (ready-made ones among them), when it opens and
// closes, how long students have, who writes it, and whether the questions are mixed up. The phone app's TestEditor and
// QuestionPicker (app/lib/features/teacher/tests_screens.dart), laid out for a computer: the test on the left, its settings beside it.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { count, defaultClosing, duration, groupName, parseTime, suggestedLimit, toLocalInput } from '@/lib/format';
import {
  difficultyLabel,
  difficultyMix,
  difficultyOf,
  DIFFICULTIES,
  useClassStudents,
  useQuestions,
  useReadyMade,
  useRefreshQuestions,
  type Difficulty,
  type Question,
  type QuestionScope,
} from '@/lib/questions';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, useCoursePage, useRefreshTeacher, useTeacherHome } from '@/lib/teacher';

/** A test as GET /teacher/tests/:id gives it. */
type LoadedTest = {
  test: {
    id: string;
    title: string;
    status: string;
    class_level: number | null;
    subject_id: string | null;
    subject: string | null;
    course_id: string | null;
    course: string | null;
    time_limit_min: number | null;
    opens_at: string | null;
    closes_at: string | null;
    shuffle: boolean;
    assign_all: boolean;
    assign_group: boolean;
    attempts: number;
  };
  questions: Question[];
  students: { id: string; display_name: string }[];
};

/** Time limits on offer, in minutes: the phone app's list. */
const LIMITS = [5, 10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 120, 150, 180];

const scopeValue = (s: QuestionScope | null) => (!s ? '' : s.kind === 'course' ? `c:${s.id}` : `g:${s.cls}:${s.subjectId}`);

function scopeFrom(value: string): QuestionScope | null {
  const [kind, a, b] = value.split(':');
  if (kind === 'c' && a) return { kind: 'course', id: a };
  if (kind === 'g' && a && b && Number.isFinite(Number(a))) return { kind: 'group', cls: Number(a), subjectId: b };
  return null;
}

export function TestEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fromAddress = useMemo<QuestionScope | null>(() => {
    const course = params.get('course');
    if (course) return { kind: 'course', id: course };
    const cls = params.get('class');
    const subject = params.get('subject');
    return cls && subject ? { kind: 'group', cls: Number(cls), subjectId: subject } : null;
  }, [params]);
  const [loaded, setLoaded] = useState<LoadedTest | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    api.get<LoadedTest>(`/teacher/tests/${id}`).then(
      (d) => live && setLoaded(d),
      (e) => live && setLoadError(e),
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (id && !loaded) {
    return (
      <Page className="max-w-5xl">
        <PageHead title="Test settings" />
        <Card>{loadError ? <ErrorState error={loadError} onRetry={() => location.reload()} /> : <LoadingRows rows={4} />}</Card>
      </Page>
    );
  }
  return <Editor key={id ?? 'new'} loaded={loaded} start={fromAddress} />;
}

function Editor({ loaded, start }: { loaded: LoadedTest | null; start: QuestionScope | null }) {
  const s = useSession();
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const home = useTeacherHome();
  const t = loaded?.test;
  const isNew = !t;
  const [scope, setScope] = useState<QuestionScope | null>(() =>
    t ? (t.course_id ? { kind: 'course', id: t.course_id } : t.class_level != null && t.subject_id ? { kind: 'group', cls: t.class_level, subjectId: t.subject_id } : null) : start,
  );
  const [title, setTitle] = useState(t?.title ?? '');
  const [questions, setQuestions] = useState<Question[]>(loaded?.questions ?? []);
  const [opens, setOpens] = useState(() => {
    const o = parseTime(t?.opens_at);
    return o ? toLocalInput(o) : '';
  });
  const [closes, setCloses] = useState(() => toLocalInput(parseTime(t?.closes_at) ?? defaultClosing()));
  const [limit, setLimit] = useState<string>(t ? (t.time_limit_min == null ? '' : String(t.time_limit_min)) : '20');
  const [shuffle, setShuffle] = useState(t?.shuffle ?? true);
  const [audience, setAudience] = useState<'group' | 'students'>(t && !(t.assign_group || t.assign_all) ? 'students' : 'group');
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(loaded?.students.map((x) => x.id) ?? []));
  const [picking, setPicking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<'post' | 'draft' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const published = t?.status === 'published';
  const locked = (t?.attempts ?? 0) > 0;
  const course = useCoursePage(scope?.kind === 'course' ? scope.id : undefined);
  const classStudents = useClassStudents(scope?.kind === 'group' ? scope.cls : null);
  const group = useMemo(
    () => (scope?.kind === 'group' ? (classStudents.data ?? []).filter((x) => x.active && x.subjects.some((sj) => sj.id === scope.subjectId)) : []),
    [classStudents.data, scope],
  );

  const groups = home.data?.groups ?? [];
  const courses = home.data?.courses ?? [];
  const scopeName =
    scope?.kind === 'course'
      ? (course.data?.course.name ?? t?.course ?? courses.find((c) => c.id === scope.id)?.name ?? 'Course')
      : scope
        ? groupName(scope.cls, t?.subject ?? groups.find((g) => g.class_level === scope.cls && g.subject_id === scope.subjectId)?.subject ?? '', s.levels)
        : null;
  const backTo = !isNew && t ? { to: `/t/tests/${t.id}`, label: 'The test' } : scope ? { to: scope.kind === 'course' ? coursePath(scope.id) : groupPath(scope.cls, scope.subjectId), label: scopeName ?? 'Back' } : { to: '/t/make', label: 'Make tests' };
  useTitle(isNew ? 'New test' : 'Test settings');

  const missing = (() => {
    if (!scope) return 'Choose the group or course the test is for.';
    if (!title.trim()) return 'Give the test a name.';
    if (!questions.length) return 'Choose at least one question.';
    if (!closes) return 'Choose when the test closes.';
    const c = new Date(closes);
    if (opens && new Date(opens) >= c) return 'The closing time must be after the opening time.';
    if (c.getTime() <= Date.now() + 60_000 && !published) return 'The closing time has passed. Choose a later one.';
    if (scope.kind === 'group' && audience === 'students' && !group.some((x) => chosen.has(x.id))) return 'Choose at least one student.';
    return null;
  })();

  function body() {
    const shared = {
      title: title.trim(),
      question_ids: questions.map((q) => q.id),
      time_limit_min: limit ? Number(limit) : null,
      opens_at: opens ? new Date(opens).toISOString() : null,
      closes_at: closes ? new Date(closes).toISOString() : null,
      shuffle,
    };
    if (scope!.kind === 'course') return { ...shared, course_id: scope!.id };
    return {
      ...shared,
      class_level: scope!.cls,
      subject_id: scope!.subjectId,
      assign_all: false,
      assign_group: audience === 'group',
      student_ids: audience === 'students' ? group.filter((x) => chosen.has(x.id)).map((x) => x.id) : [],
    };
  }

  async function save(publish: boolean) {
    if (missing || busy) return setError(missing);
    setBusy(publish ? 'post' : 'draft');
    setError(null);
    try {
      const testId = t?.id ?? (await api.post<{ id: string }>('/teacher/tests', body())).id;
      if (t) await api.patch(`/teacher/tests/${testId}`, body());
      if (isNew || publish !== published) await api.post(`/teacher/tests/${testId}/publish`, { published: publish });
      void refresh();
      navigate(`/t/tests/${testId}`, { replace: isNew });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!t) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.del(`/teacher/tests/${t.id}${t.attempts > 0 ? '?with_results=1' : ''}`);
      void refresh();
      navigate(scope ? (scope.kind === 'course' ? coursePath(scope.id) : groupPath(scope.cls, scope.subjectId)) : '/t', { replace: true });
    } catch (e) {
      setDeleteError(messageOf(e));
    } finally {
      setDeleteBusy(false);
    }
  }

  const limits = limit && !LIMITS.includes(Number(limit)) ? [...LIMITS, Number(limit)].sort((a, b) => a - b) : LIMITS;
  const whoLine =
    scope?.kind === 'course'
      ? course.data
        ? `Everyone in ${course.data.course.name} · ${count(course.data.course.people, 'person', 'people')}`
        : 'Everyone in the course'
      : !scope
        ? 'Choose the group or course first'
        : classStudents.isPending
          ? 'Finding the students…'
          : group.length === 0
            ? 'No students in the group yet'
            : audience === 'group'
              ? group.length === 1
                ? 'The 1 student in the group'
                : `All ${group.length} students`
              : `${group.filter((x) => chosen.has(x.id)).length} of ${count(group.length, 'student')}`;

  return (
    <Page className="max-w-5xl">
      <PageHead
        back={backTo}
        title={isNew ? 'New test' : 'Test settings'}
        lead={[scopeName, isNew ? null : published ? 'Posted' : 'Not posted yet'].filter(Boolean).join(' · ') || 'Choose questions you have, and when students write it.'}
      />
      <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {isNew && !start && (
            <Card className="flex flex-col gap-4 p-4 desk:p-5">
              <Field id="for" label="Who is it for?" hint="Its questions come from this group's class and subject, or from the course.">
                <Select
                  id="for"
                  value={scopeValue(scope)}
                  aria-describedby="for-hint"
                  onChange={(e) => {
                    setScope(scopeFrom(e.target.value));
                    setQuestions([]);
                    setChosen(new Set());
                  }}
                >
                  <option value="">Choose a group or course</option>
                  {groups.length > 0 && (
                    <optgroup label="Groups">
                      {groups.map((g) => (
                        <option key={`${g.class_level}:${g.subject_id}`} value={`g:${g.class_level}:${g.subject_id}`}>
                          {groupName(g.class_level, g.subject, s.levels)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {courses.length > 0 && (
                    <optgroup label="Courses">
                      {courses.map((c) => (
                        <option key={c.id} value={`c:${c.id}`}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              </Field>
            </Card>
          )}
          <Card className="flex flex-col gap-4 p-4 desk:p-5">
            <Field id="title" label="Test name">
              <Input id="title" value={title} maxLength={100} placeholder="Unit test 3" onChange={(e) => setTitle(e.target.value)} />
            </Field>
          </Card>
          <Card aria-label="Questions">
            <CardHead title="Questions">
              <span className="flex items-center gap-3">
                {questions.length > 0 && <span className="text-[0.875rem] text-muted-foreground">{difficultyMix(questions)}</span>}
                <Count n={questions.length} />
              </span>
            </CardHead>
            {questions.length === 0 ? (
              <EmptyState
                icon="list-check-line"
                title={scope ? 'No questions yet' : 'Choose the group or course first'}
                action={
                  <Button onClick={() => setPicking(true)} disabled={!scope || locked}>
                    <Icon name="add-line" className="size-4" />
                    Choose questions
                  </Button>
                }
              >
                Pick them from your own questions: ones AI read from papers, ones you wrote, and ready-made ones.
              </EmptyState>
            ) : (
              <>
                <ol>
                  {(showAll ? questions : questions.slice(0, 8)).map((q, i) => (
                    <li key={q.id} className="flex items-start gap-3 border-t border-border px-4 py-3">
                      <span className="w-6 shrink-0 pt-px text-right text-[0.875rem] tabular-nums text-muted-foreground">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <MathText source={q.text} preview className="line-clamp-2 text-sm" />
                        <span className="mt-0.5 block text-[0.875rem] text-muted-foreground">{[q.chapter, q.source === 'library' ? 'Ready-made' : null].filter(Boolean).join(' · ') || ' '}</span>
                      </div>
                      <Badge tone="outline">{difficultyLabel(q.difficulty)}</Badge>
                      {!locked && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-my-1 size-8"
                          aria-label={`Take question ${i + 1} out`}
                          onClick={() => setQuestions(questions.filter((x) => x.id !== q.id))}
                        >
                          <Icon name="close-line" className="size-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
                  {!locked && (
                    <Button variant="outline" size="sm" onClick={() => setPicking(true)}>
                      <Icon name="edit-line" className="size-4" />
                      Change the questions
                    </Button>
                  )}
                  {questions.length > 8 && (
                    <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
                      {showAll ? 'Show fewer' : `Show all ${questions.length}`}
                    </Button>
                  )}
                  {!isNew && !published && (
                    <Link to={`/t/tests/${t!.id}/print`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                      <Icon name="print-line" className="size-4" />
                      Print as PDF
                    </Link>
                  )}
                </div>
              </>
            )}
            {locked && (
              <p className="flex items-center gap-2 border-t border-border px-4 py-3 text-[0.875rem] text-muted-foreground">
                <Icon name="information-line" className="size-4" />
                Students have started this test, so its questions cannot change.
              </p>
            )}
          </Card>
          {error && <Notice>{error}</Notice>}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="lg" busy={busy === 'post'} disabled={!!busy} onClick={() => void save(true)} title={missing ?? undefined}>
              {busy === 'post' ? 'Saving…' : published ? 'Save changes' : 'Post test'}
            </Button>
            {!published && (
              <Button variant="outline" size="lg" busy={busy === 'draft'} disabled={!!busy} onClick={() => void save(false)}>
                {busy === 'draft' ? 'Saving…' : 'Save as a draft'}
              </Button>
            )}
            {missing && !error && <span className="text-[0.875rem] text-muted-foreground">{missing}</span>}
          </div>
          {!isNew && (
            <div>
              <Button variant="link" className="text-destructive-text" onClick={() => setDeleting(true)}>
                Delete this test
              </Button>
            </div>
          )}
        </div>
        <Card className="flex flex-col gap-4 p-4 desk:p-5" aria-label="Settings">
          <h2 className="text-base font-semibold">When</h2>
          <Field id="opens" label="Opens" hint="Leave it empty to open the test as soon as you post it.">
            <Input id="opens" type="datetime-local" value={opens} aria-describedby="opens-hint" onChange={(e) => setOpens(e.target.value)} />
          </Field>
          <Field id="closes" label="Closes">
            <Input id="closes" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />
          </Field>
          <Field id="limit" label="Time to finish">
            <Select id="limit" value={limit} onChange={(e) => setLimit(e.target.value)}>
              <option value="">No time limit</option>
              {limits.map((m) => (
                <option key={m} value={m}>
                  {duration(m * 60)}
                </option>
              ))}
            </Select>
          </Field>
          <h2 className="border-t border-border pt-4 text-base font-semibold">Who and how</h2>
          {scope?.kind === 'group' && group.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Who writes it</legend>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input type="radio" name="who" className="size-4 accent-primary" checked={audience === 'group'} onChange={() => setAudience('group')} />
                {group.length === 1 ? 'The 1 student in the group' : `All ${group.length} students`}
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input type="radio" name="who" className="size-4 accent-primary" checked={audience === 'students'} onChange={() => setAudience('students')} />
                Some of them
              </label>
              {audience === 'students' && (
                <ul className="mt-1 flex max-h-64 flex-col overflow-y-auto rounded-md border border-border">
                  {group.map((x) => (
                    <li key={x.id} className="border-b border-border last:border-b-0">
                      <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-accent">
                        <Checkbox
                          checked={chosen.has(x.id)}
                          onChange={() => {
                            const next = new Set(chosen);
                            if (next.has(x.id)) next.delete(x.id);
                            else next.add(x.id);
                            setChosen(next);
                          }}
                        />
                        <span className="truncate">{x.display_name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          ) : (
            <p className="text-sm">{whoLine}</p>
          )}
          {scope?.kind === 'course' && course.data?.course.people === 0 && (
            <Notice tone="warning">No one is in this course yet, so nobody will see this test. Add people to the course first.</Notice>
          )}
          {scope?.kind === 'course' && (course.data?.course.people ?? 0) > 0 && (
            <p className="text-[0.875rem] text-muted-foreground">People added to the course before it closes get the test too.</p>
          )}
          {scope?.kind === 'group' && !classStudents.isPending && group.length === 0 && (
            <Notice tone="warning">No student takes this subject in this class yet, so nobody will see this test. Let students in first.</Notice>
          )}
          <label className="flex cursor-pointer items-start gap-2.5 border-t border-border pt-4 text-sm">
            <Checkbox className="mt-0.5" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} />
            <span>
              Mix the questions up for each student
              <span className="mt-0.5 block text-[0.875rem] text-muted-foreground">Each student gets the questions and options in a different order.</span>
            </span>
          </label>
          <p className="text-[0.875rem] text-muted-foreground">Students see their marks and the right answers as soon as they hand it in.</p>
        </Card>
      </div>
      {scope && (
        <QuestionPicker
          open={picking}
          onOpenChange={setPicking}
          scope={scope}
          scopeName={scopeName ?? ''}
          selected={questions}
          onUse={(qs) => {
            setQuestions(qs);
            // A new test's time follows its size until the tutor picks one: about a minute and a half a question.
            if (isNew && limit === '20') setLimit(String(suggestedLimit(qs.length)));
          }}
        />
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${title.trim() ? `"${title.trim()}"` : 'this test'}?`}
        confirm="Delete"
        destructive
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void remove()}
      >
        <p>{locked ? 'Students have written it. Their results for it will be deleted too, for good.' : "It will be removed from your tests and from students' lists."}</p>
      </ConfirmDialog>
    </Page>
  );
}

/**
 * Choosing a test's questions from the group's (or course's) own, narrowed by chapter and level. A group whose class and subject has a
 * ready-made book, and none of its questions yet, is offered the whole book.
 */
function QuestionPicker({
  open,
  onOpenChange,
  scope,
  scopeName,
  selected,
  onUse,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  scope: QuestionScope;
  scopeName: string;
  selected: Question[];
  onUse: (q: Question[]) => void;
}) {
  const all = useQuestions(open ? scope : null);
  const ready = useReadyMade(open ? scope : null);
  const refreshQuestions = useRefreshQuestions();
  const [picked, setPicked] = useState<Question[]>(selected);
  const [chapter, setChapter] = useState('');
  const [level, setLevel] = useState<Difficulty | ''>('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setPicked(selected);
  }, [open, selected]);

  const list = all.data ?? [];
  const chapters = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of list) if (q.chapter) m.set(q.chapter, (m.get(q.chapter) ?? 0) + 1);
    return [...m.entries()];
  }, [list]);
  const shown = list.filter((q) => (!chapter || q.chapter === chapter) && (!level || difficultyOf(q.difficulty) === level));
  const has = (q: Question) => picked.some((p) => p.id === q.id);
  const notPicked = shown.filter((q) => !has(q));
  const offer = ready.data && ready.data.added === 0 && ready.data.questions > 0 ? ready.data : null;

  async function addReady() {
    if (scope.kind !== 'group') return;
    setAdding(true);
    setAddError(null);
    try {
      await api.post('/teacher/ready-made', { class_level: scope.cls, subject_id: scope.subjectId });
      await refreshQuestions();
    } catch (e) {
      setAddError(messageOf(e));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Choose questions" description={scopeName} className="w-[min(46rem,calc(100vw-2rem))]">
        <div className="flex flex-wrap items-center gap-2">
          {chapters.length > 0 && (
            <div className="w-full desk:w-64">
              <Select aria-label="Chapter" value={chapter} onChange={(e) => setChapter(e.target.value)}>
                <option value="">All chapters</option>
                {chapters.map(([name, n]) => (
                  <option key={name} value={name}>
                    {name} ({n})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="w-full desk:w-40">
            <Select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value as Difficulty | '')}>
              <option value="">All levels</option>
              {DIFFICULTIES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </div>
          {(chapter || level) && notPicked.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setPicked([...picked, ...notPicked])}>
              <Icon name="add-line" className="size-4" />
              Add all {notPicked.length} shown
            </Button>
          )}
        </div>
        {/* Only the list scrolls: the filters and the button to use the questions stay in view. */}
        <div className="-mx-5 mt-4 max-h-[min(55dvh,34rem)] overflow-y-auto border-y border-border px-5 py-4">
          {offer && (
            <Card className="mb-4 flex flex-col gap-2 p-4">
              <span className="flex items-center gap-2 font-semibold">
                <Icon name="book-2-line" />
                Ready-made questions
              </span>
              <p className="text-sm text-muted-foreground">
                {offer.questions} questions for {scopeName}
                {offer.chapters > 0 ? `, about ${Math.round(offer.questions / offer.chapters)} for each of its ${offer.chapters} chapters,` : ','} each with a
                worked solution. Written for the NCERT 2026-27 books. They become your own questions, to change or delete.
              </p>
              {addError && <Notice>{addError}</Notice>}
              <Button variant="outline" className="w-fit" busy={adding} onClick={() => void addReady()}>
                <Icon name="add-line" className="size-4" />
                {adding ? 'Adding…' : `Add ${offer.questions} questions`}
              </Button>
            </Card>
          )}
          {all.isPending ? (
            <LoadingRows rows={5} className="p-0" />
          ) : all.isError ? (
            <ErrorState error={all.error} onRetry={() => void all.refetch()} className="p-0" />
          ) : shown.length === 0 && list.length > 0 ? (
            <EmptyState icon="search-line" title="No questions here" className="px-0">
              Choose another chapter or level to see more.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState icon="book-line" title={`No ${scopeName} questions yet`} className="px-0">
              {scope.kind === 'course'
                ? 'Make a test from a paper first. Its questions are kept in the course.'
                : offer
                  ? 'Add the ready-made ones above, or make a test from a paper: its questions are kept here.'
                  : 'Make a test from a paper first: its questions are kept here, ready to use again.'}
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((q) => (
                <li key={q.id}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 hover:bg-accent',
                      has(q) ? 'border-primary' : 'border-border',
                    )}
                  >
                    <Checkbox className="mt-0.5" checked={has(q)} onChange={() => setPicked(has(q) ? picked.filter((p) => p.id !== q.id) : [...picked, q])} />
                    <span className="min-w-0 flex-1">
                      <MathText source={q.text} preview className="line-clamp-3 text-sm" />
                      <span className="mt-0.5 block text-[0.875rem] text-muted-foreground">
                        {[q.chapter, q.source === 'library' ? 'Ready-made' : null, q.used_in ? `used in ${count(q.used_in, 'test')}` : null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Badge tone="outline">{difficultyLabel(q.difficulty)}</Badge>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <span className="text-[0.875rem] text-muted-foreground">{picked.length ? `${count(picked.length, 'question')} · ${difficultyMix(picked)}` : 'Tick questions to add them to the test.'}</span>
          <Button
            disabled={!picked.length}
            onClick={() => {
              onUse(picked);
              onOpenChange(false);
            }}
          >
            {picked.length ? `Use ${count(picked.length, 'question')}` : 'Choose questions'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
