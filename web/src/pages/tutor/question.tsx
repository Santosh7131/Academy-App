// One saved question, to put right: its words, its options and which one is right, its picture, worked solution, marks and how hard
// it is; or to delete it. The phone app's question editor (app/lib/features/teacher/questions_screens.dart), opened from a test's
// questions and from a saved paper's. A new right answer or new marks mark again every test already handed in with the question:
// PATCH /teacher/questions/:id answers how many (api/src/routes/teacher.ts).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Textarea } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { count, groupName } from '@/lib/format';
import { letter } from '@/lib/papers';
import { figureFromFile, uploadFigure } from '@/lib/pictures';
import { DIFFICULTIES, difficultyOf, type Difficulty, type Question } from '@/lib/questions';
import { useSession } from '@/lib/session';
import { useRefreshTeacher } from '@/lib/teacher';

/** A question has four to six options, as on the server (api/src/lib/options.ts). */
const MIN_OPTIONS = 4;
const MAX_OPTIONS = 6;

/** The phone app's symbol keys: plain characters, written the way they are on paper, put in where the cursor is. */
const SYMBOLS: [label: string, put: string][] = [
  ['x²', '²'],
  ['√', '√'],
  ['½', '½'],
  ['×', '×'],
  ['÷', '÷'],
  ['π', 'π'],
  ['°', '°'],
  ['≤', '≤'],
  ['≥', '≥'],
  ['x³', '³'],
  ['θ', 'θ'],
  ['≠', '≠'],
];

/** Where the page was opened from (a test, a paper), so its back link and Save return there. */
export type QuestionFrom = { to: string; label: string };

/** The address of a question's editor, and what to pass so it can go back to the page that opened it. */
export const questionLink = (id: string, from: QuestionFrom) => ({ to: `/t/questions/${id}`, state: { from } });

function useQuestion(id: string | undefined, enabled: boolean) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, 'question', id],
    queryFn: ({ signal }) => api.get<{ question: Question }>(`/teacher/questions/${id}`, { signal }).then((r) => r.question),
    enabled: enabled && !!tuitionId && !!id,
    // What is being typed is never swapped for a fresh copy from the server.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
}

export function QuestionPage() {
  const { id } = useParams();
  const { levels, tuitionId } = useSession();
  const navigate = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const refresh = useRefreshTeacher();
  const [deleted, setDeleted] = useState(false);
  const r = useQuestion(id, !deleted);
  // Once deleted, the page shows the question as it was until it has left, instead of a moment of "not found".
  const lastSeen = useRef<Question | undefined>(undefined);
  if (r.data) lastSeen.current = r.data;
  const q = r.data ?? (deleted ? lastSeen.current : undefined);
  useTitle('Edit question');

  const [text, setText] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const [correct, setCorrect] = useState<number | null>(null);
  const [solution, setSolution] = useState('');
  const [marks, setMarks] = useState(1);
  const [level, setLevel] = useState<Difficulty>('medium');
  const [levelPicked, setLevelPicked] = useState(false);
  const [picture, setPicture] = useState<{ key: string | null; url: string | null }>({ key: null, url: null });
  const [saving, setSaving] = useState(false);
  const [picturing, setPicturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [regraded, setRegraded] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  /** The box the symbol keys write into: the last one typed in, the question's at first. */
  const lastBox = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; set: (v: string) => void } | null>(null);
  const shown = useRef<string | null>(null);
  const objectUrl = useRef<string | null>(null);

  // The question as saved, put in the boxes once (a reload of it never overwrites what is being typed).
  useEffect(() => {
    if (!q || shown.current === q.id) return;
    shown.current = q.id;
    setText(q.text);
    setOptions(q.options.length >= MIN_OPTIONS ? q.options.slice(0, MAX_OPTIONS) : [...q.options, ...Array<string>(MIN_OPTIONS - q.options.length).fill('')]);
    setCorrect(q.correct_option);
    setSolution(q.solution ?? '');
    setMarks(Number(q.marks));
    setLevel(difficultyOf(q.difficulty));
    setLevelPicked(false);
    setPicture({ key: q.image_key, url: q.image_url });
  }, [q]);

  useEffect(() => () => void (objectUrl.current && URL.revokeObjectURL(objectUrl.current)), []);

  const from = (loc.state as { from?: QuestionFrom } | null)?.from;
  const back: QuestionFrom = from ?? (q?.paper_id ? { to: `/t/papers/${q.paper_id}`, label: q.paper ?? 'The paper' } : { to: '/t/bank', label: 'Bank' });
  // Back to the page that opened this one; opened on its own, to the paper it came from or the Bank.
  const leave = () => (from ? navigate(-1) : navigate(back.to, { replace: true }));

  if (r.isPending && !deleted) {
    return (
      <Page className="max-w-5xl">
        <Card>
          <LoadingRows rows={5} />
        </Card>
      </Page>
    );
  }
  if (!q) {
    return (
      <Page className="max-w-5xl">
        <PageHead back={back} title="Edit question" />
        <Card>
          <ErrorState error={r.error} onRetry={() => void r.refetch()} />
        </Card>
      </Page>
    );
  }

  const keep = (set: (v: string) => void) => ({
    onFocus: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (lastBox.current = { el: e.currentTarget, set }),
  });
  const setOption = (i: number) => (v: string) => setOptions((o) => o.map((x, j) => (j === i ? v : x)));

  function put(symbol: string) {
    const b = lastBox.current ?? (textBox.current ? { el: textBox.current, set: setText } : null);
    if (!b) return;
    const { el } = b;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    b.set(el.value.slice(0, start) + symbol + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + symbol.length, start + symbol.length);
    });
  }

  function takeOff(i: number) {
    setOptions((o) => o.filter((_, j) => j !== i));
    // The answer keeps pointing at the same option; taking off the right one leaves none marked.
    setCorrect((c) => (c == null || c === i ? null : c > i ? c - 1 : c));
  }

  async function choosePicture(f: File) {
    setPicturing(true);
    setError(null);
    try {
      const png = await figureFromFile(f);
      const key = await uploadFigure(png);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(png);
      setPicture({ key, url: objectUrl.current });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setPicturing(false);
    }
  }

  const missing = !text.trim()
    ? 'Type the question.'
    : options.some((o) => !o.trim())
      ? `Fill in all ${options.length} options, or take off the empty one.`
      : correct == null
        ? 'Mark the right answer: click the letter next to it.'
        : null;

  // A solution AI wrote stays AI's while it is untouched, and AI's working reached the answer it was kept for.
  const aiSolution = q.solution_by_ai && solution === (q.solution ?? '') && solution.trim() !== '';
  const optionsAsSaved = options.length === q.options.length && options.every((o, i) => o === q.options[i]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!q) return;
    if (missing) return setError(missing);
    setSaving(true);
    setError(null);
    try {
      const res = await api.patch<{ id: string; regraded: number }>(`/teacher/questions/${q.id}`, {
        // A group's question keeps its class, subject and chapter; a course's has none.
        ...(q.course_id ? {} : { class_level: q.class_level, subject_id: q.subject_id, chapter_id: q.chapter_id }),
        text: text === q.text ? q.text : text.trim(),
        options: optionsAsSaved ? q.options : options.map((o) => o.trim()),
        correct_option: correct,
        // Sent back exactly as it was when untouched, so a solution AI wrote stays AI's.
        solution: solution === (q.solution ?? '') ? q.solution : solution.trim() || null,
        marks,
        // The options' order rule stays as it was unless the options changed; then the server works it out again.
        ...(optionsAsSaved ? { keep_option_order: q.keep_option_order } : {}),
        image_key: picture.key,
        ...(levelPicked ? { difficulty: level } : {}),
      });
      void refresh();
      if (res.regraded > 0) setRegraded(res.regraded);
      else leave();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!q) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.del(`/teacher/questions/${q.id}`);
      // Never read again: the page is leaving, and the question is gone.
      setDeleted(true);
      qc.removeQueries({ queryKey: ['teacher', tuitionId, 'question', q.id] });
      setDeleting(false);
      leave();
      void refresh();
    } catch (err) {
      setDeleteError(messageOf(err));
      setDeleteBusy(false);
    }
  }

  const where = [
    q.class_level != null && q.subject ? groupName(q.class_level, q.subject, levels) : null,
    q.chapter,
    q.paper ? `from ${q.paper}` : q.source === 'library' ? 'ready-made' : null,
    q.used_in > 0 ? `in ${count(q.used_in, 'test')}` : 'in no test yet',
  ].filter(Boolean);

  return (
    <Page className="max-w-5xl">
      <PageHead
        back={back}
        title="Edit question"
        lead={where.join(' · ')}
        actions={
          <Button variant="outline" onClick={() => (setDeleteError(null), setDeleting(true))}>
            <Icon name="delete-line" className="size-4" />
            Delete
          </Button>
        }
      />
      {q.used_in > 0 && (
        <Notice tone="neutral">
          A new right answer, or new marks, marks again every test already handed in with this question.
        </Notice>
      )}
      <form noValidate onSubmit={save} className="grid items-start gap-5 desk:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-4 p-4 desk:p-5">
            <Field id="q-text" label="Question" hint="Type it as it is printed. Write maths between $ signs, like $x^2$, or use the symbols below.">
              <Textarea id="q-text" ref={textBox} rows={4} aria-describedby="q-text-hint" value={text} onChange={(e) => setText(e.target.value)} {...keep(setText)} />
            </Field>
            <Symbols onPut={put} />
            <div className="rounded-md bg-muted px-3.5 py-3">
              <p className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">How students see it</p>
              {text.trim() ? <MathText source={text} className="text-[1rem]" /> : <p className="text-sm text-muted-foreground">The question shows here.</p>}
            </div>
          </Card>

          <Card className="flex flex-col gap-3 p-4 desk:p-5">
            <div>
              <h2 className="font-semibold">Options</h2>
              <p className="text-[0.875rem] text-muted-foreground">Click the letter next to the right answer.</p>
            </div>
            <ul role="radiogroup" aria-label="The right answer" className="flex flex-col gap-2.5">
              {options.map((o, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={correct === i}
                    aria-label={`Option ${letter(i)} is the right answer`}
                    onClick={() => setCorrect(i)}
                    className={cn(
                      'mt-0.5 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border text-[0.875rem] font-semibold focus-visible:outline-2 focus-visible:outline-foreground',
                      correct === i ? 'border-success bg-success-soft text-success-text' : 'border-input text-muted-foreground hover:border-foreground hover:text-foreground',
                    )}
                  >
                    {correct === i ? <Icon name="check-line" className="size-4.5" /> : letter(i)}
                  </button>
                  <div className="min-w-0 flex-1">
                    <Input aria-label={`Option ${letter(i)}`} value={o} onChange={(e) => setOption(i)(e.target.value)} {...keep(setOption(i))} />
                    {o.includes('$') && <MathText source={o} className="mt-1 text-sm text-muted-foreground" />}
                  </div>
                  {options.length > MIN_OPTIONS && (
                    <Button variant="ghost" size="icon" aria-label={`Take off option ${letter(i)}`} onClick={() => takeOff(i)}>
                      <Icon name="close-line" className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {options.length < MAX_OPTIONS && (
              <Button variant="outline" size="sm" className="w-fit" onClick={() => setOptions([...options, ''])}>
                <Icon name="add-line" className="size-4" />
                Add option {letter(options.length)}
              </Button>
            )}
          </Card>

          <Card className="flex flex-col gap-3 p-4 desk:p-5">
            <Field id="q-solution" label="Worked solution (optional)" hint="Students see it after they hand the test in.">
              <Textarea id="q-solution" rows={5} aria-describedby="q-solution-hint" value={solution} onChange={(e) => setSolution(e.target.value)} {...keep(setSolution)} />
            </Field>
            {aiSolution &&
              (correct === q.correct_option ? (
                <p className="text-[0.875rem] text-muted-foreground">Written by AI, whose own working reached the answer marked. Change it as you like.</p>
              ) : (
                <Notice tone="warning">AI wrote this solution for the answer marked before, so it is removed when you save. AI can write one for the new answer from the test's page.</Notice>
              ))}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-3 p-4 desk:p-5">
            <h2 className="font-semibold">Picture</h2>
            {picture.url ? (
              <img src={picture.url} alt="The question's picture" className="max-h-72 w-fit max-w-full rounded-md border border-border bg-white" />
            ) : (
              <p className="text-sm text-muted-foreground">No picture. Add one if the question needs a figure.</p>
            )}
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void choosePicture(f);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" busy={picturing} onClick={() => file.current?.click()}>
                <Icon name="upload-line" className="size-4" />
                {picturing ? 'Adding…' : picture.url ? 'Choose another' : 'Choose a picture'}
              </Button>
              {picture.url && !picturing && (
                <Button variant="ghost" size="sm" onClick={() => setPicture({ key: null, url: null })}>
                  Remove it
                </Button>
              )}
            </div>
          </Card>

          <Card className="flex flex-col gap-4 p-4 desk:p-5">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-semibold">Marks</h2>
              <Segmented
                name="marks"
                label="Marks"
                value={String(marks)}
                options={[...new Set([1, 2, 3, 4, 5, marks])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: String(m) }))}
                onChange={(v) => setMarks(Number(v))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-semibold">How hard is it?</h2>
              <Segmented
                name="level"
                label="How hard is it?"
                value={level}
                options={DIFFICULTIES}
                onChange={(v) => {
                  setLevel(v);
                  setLevelPicked(true);
                }}
              />
              {q.difficulty_by === 'ai' && !levelPicked && <p className="text-[0.875rem] text-muted-foreground">AI guessed this from the question. Pick another level if you disagree.</p>}
            </div>
          </Card>

          <div className="flex flex-col gap-3">
            {error && <Notice>{error}</Notice>}
            <Button type="submit" size="lg" busy={saving} disabled={picturing}>
              {saving ? 'Saving…' : 'Save the question'}
            </Button>
            {missing && !error && <p className="text-[0.875rem] text-muted-foreground">{missing}</p>}
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={deleting}
        onOpenChange={(o) => !deleteBusy && setDeleting(o)}
        title="Delete this question?"
        confirm="Delete"
        destructive
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void remove()}
      >
        <p>
          {q.used_in > 0
            ? `It is in ${q.used_in === 1 ? 'a test' : `${q.used_in} tests`}. It is taken out of ${q.used_in === 1 ? 'it' : 'them'} and deleted, unless students have written ${q.used_in === 1 ? 'it' : 'one of them'}: then it stays, to keep their results whole.`
            : 'It is deleted for good.'}
        </p>
      </ConfirmDialog>

      <Dialog open={regraded != null} onOpenChange={(o) => !o && (setRegraded(null), leave())}>
        <DialogContent title="Saved, and marked again">
          <p className="text-sm text-muted-foreground">
            {count(regraded ?? 0, 'handed-in test')} had this question, so {regraded === 1 ? 'it was' : 'they were'} marked again. The results show the new marks.
          </p>
          <Button className="mt-4 w-full" onClick={() => (setRegraded(null), leave())}>
            OK
          </Button>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

/** The symbol keys. A click puts the symbol where the cursor was, and the cursor stays in its box. */
function Symbols({ onPut }: { onPut: (s: string) => void }) {
  return (
    <div role="group" aria-label="Maths symbols" className="flex flex-wrap gap-1.5">
      {SYMBOLS.map(([label, s]) => (
        <button
          key={label}
          type="button"
          aria-label={`Put in ${label}`}
          // The box being typed in keeps the cursor: a press here never takes it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPut(s)}
          className="inline-flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-md bg-muted px-2 text-[1rem] font-semibold hover:bg-accent focus-visible:outline-2 focus-visible:outline-foreground pointer-coarse:h-10"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
