// Make tests: the tutor picks the group or course, adds question papers (PDFs, or photos of one), says when each test opens and closes,
// and AI reads every paper. The tests that are ready are posted from here; a paper that needs checking waits on Home, under Needs you.
// The web app's copy of app/lib/features/teacher/make_tests_screen.dart, without batch processing (one test a day), which comes later.
//
// What the tutor has added lives outside the page (see `MakeSession`): opening a paper to check it and coming back finds everything as
// it was, and AI carries on reading meanwhile, as long as AnyTutor stays open in this tab.
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api, ApiError, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { count, defaultClosing, duration, groupName, inr, toLocalInput, whenDate } from '@/lib/format';
import { planJson, postPaper, runnerFor, testNameFromFile, type Planned } from '@/lib/papers';
import { MAX_PAPER_PAGES, pdfPageCount, photoPage, renderPdfPages, uploadPages, type PageUpload } from '@/lib/pictures';
import { creditWords, leftWords, moreAi, readingPrice } from '@/lib/price';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, usePlan, useRefreshTeacher, useTeacherHome } from '@/lib/teacher';

/** Ten papers at a time is the most: AI reads one paper after another, and a long queue is better made in two goes. */
const MAX_PAPERS = 10;

/** The time limits offered (none chosen is a minute and a half a question, worked out once the paper is read). */
const LIMITS = [10, 15, 20, 30, 45, 60, 90, 120, 180];

// ---------------------------------------------------------------- who the tests are for

export type Target =
  | { kind: 'group'; classLevel: number; subjectId: string; name: string; size: number }
  | { kind: 'course'; courseId: string; name: string; size: number };

const targetKey = (t: Target) => (t.kind === 'group' ? `g:${t.classLevel}:${t.subjectId}` : `c:${t.courseId}`);
const targetPath = (t: Target) => (t.kind === 'group' ? groupPath(t.classLevel, t.subjectId) : coursePath(t.courseId));
const sizeLabel = (t: Target) => (t.kind === 'course' ? count(t.size, 'person', 'people') : count(t.size, 'student'));

/** The address that opens Make tests for one group or course (its page's Make tests button). */
export const makePath = (t: { classLevel: number; subjectId: string } | { courseId: string }) =>
  'courseId' in t ? `/t/make?course=${t.courseId}` : `/t/make?group=${t.classLevel}:${t.subjectId}`;

// ---------------------------------------------------------------- one paper

type Stage = 'waiting' | 'preparing' | 'uploading' | 'reading' | 'read' | 'failed';
type Status = 'working' | 'failed' | 'empty' | 'check' | 'ready' | 'posted';

type Item = {
  key: number;
  /** What the tutor sees: the file's name, or a placeholder for photos until AI names the paper. */
  name: string;
  /** The tutor (or the file's name) named the paper, so AI leaves the name alone. */
  named: boolean;
  pages: number;
  pdf?: File;
  photos?: Blob[];
  /** "first 20 of 34 pages", under a PDF longer than a paper can be. */
  note?: string;
  /** When it opens ('' is as soon as it is posted) and closes, as the time fields hold them. */
  opens: string;
  closes: string;
  planned?: Planned;
  id?: string;
  stage: Stage;
  status?: string;
  error?: string;
  noCredit?: boolean;
  posted?: boolean;
  questions?: number;
  limit?: number;
  testId?: string;
};

type Step = 'which' | 'papers' | 'times' | 'work';

/** Everything the tutor has put into Make tests, kept while AnyTutor is open in this tab. */
class MakeSession {
  constructor(public target: Target | null) {}
  step: Step = 'which';
  /** The tutor chose the class here, so Back from the papers goes there. */
  asked = false;
  items: Item[] = [];
  limit: number | null = null;
  shuffle = true;
  running = false;
  posting = false;
  stopped = false;
  postProblem: string | null = null;
  private keys = 0;

  private watched = new Set<string>();
  changed = () => bump();

  newItem(o: Pick<Item, 'name' | 'named' | 'pages' | 'pdf' | 'photos' | 'note'>): Item {
    return { key: this.keys++, opens: '', closes: toLocalInput(defaultClosing()), stage: 'waiting', ...o };
  }

  runner(it: Item) {
    if (!it.id) return null;
    const r = runnerFor(it.id);
    if (!this.watched.has(it.id)) {
      this.watched.add(it.id);
      r.subscribe(this.changed);
    }
    return r;
  }

  statusOf(it: Item): Status {
    const facts = this.runner(it)?.facts;
    if (it.posted || facts?.posted) return 'posted';
    switch (it.stage) {
      case 'failed':
        return 'failed';
      case 'read':
        if (!facts?.loaded) return 'working';
        if (facts.postable) return 'ready';
        if (facts.toCheck > 0 || facts.workLeft) return 'check';
        return 'empty';
      default:
        return 'working';
    }
  }

  get phase(): 'reading' | 'check' | 'ready' | 'done' {
    if (this.running) return 'reading';
    const open = this.items.filter((i) => this.statusOf(i) !== 'posted');
    if (!open.length) return 'done';
    if (open.every((i) => this.statusOf(i) === 'ready')) return 'ready';
    return 'check';
  }

  /** The paper's name as AI or the tutor gave it. */
  label(it: Item) {
    return this.runner(it)?.facts.paper?.exam_name || it.name;
  }
}

// The one Make tests session of this tab, and a count that goes up whenever it (or which session it is) changes.
let current: MakeSession | null = null;
let version = 0;
const listeners = new Set<() => void>();
function bump() {
  version++;
  for (const fn of listeners) fn();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function setCurrent(s: MakeSession | null) {
  current = s;
  bump();
}

function useMakeSession(): MakeSession | null {
  useSyncExternalStore(subscribe, () => version);
  return current;
}

// ---------------------------------------------------------------- the work

/** Draws a PDF's pages, makes the paper with its plan and sends every page. A paper that did not arrive whole is taken back. */
async function send(s: MakeSession, it: Item) {
  const t = s.target!;
  it.stage = 'preparing';
  it.status = 'Getting the pages ready';
  s.changed();
  const pages = it.photos
    ? it.photos
    : await renderPdfPages(it.pdf!, MAX_PAPER_PAGES, (i, n) => {
        it.status = `Getting page ${i} of ${n} ready`;
        s.changed();
      });
  if (!pages.length) throw new ApiError(0, 'pdf', 'This PDF could not be opened. Try photos of the pages instead.');
  try {
    const r = await api.post<{ paper: { id: string }; uploads: PageUpload[] }>('/teacher/papers', {
      pages: pages.length,
      // Each page's size, so storage takes exactly that many bytes for it.
      sizes: pages.map((p) => p.size),
      ...(it.named ? { exam_name: it.name.trim().slice(0, 80) } : {}),
      ...(t.kind === 'course' ? { course_id: t.courseId } : { class_level: t.classLevel, subject_id: t.subjectId }),
      plan: planJson(it.planned!),
    });
    it.id = r.paper.id;
    it.stage = 'uploading';
    it.status = `Sending page 1 of ${pages.length}`;
    s.changed();
    await uploadPages(it.id, r.uploads, pages, (done, of) => {
      it.status = `Sending page ${Math.min(done + 1, of)} of ${of}`;
      s.changed();
    });
  } catch (e) {
    const half = it.id;
    it.id = undefined;
    if (half) void api.del(`/teacher/papers/${half}`).catch(() => {});
    throw e;
  }
}

async function work(s: MakeSession, it: Item) {
  it.error = undefined;
  try {
    if (!it.id) await send(s, it);
    if (s.stopped) return;
    it.stage = 'reading';
    it.status = undefined;
    s.changed();
    const r = s.runner(it)!;
    await r.run();
    if (r.problem) {
      it.stage = 'failed';
      it.error = r.problem;
      it.noCredit = r.noCredit;
    } else it.stage = 'read';
  } catch (e) {
    it.stage = 'failed';
    it.error = e instanceof ApiError ? e.message : 'Something went wrong. Try again.';
  }
  s.changed();
}

async function runAll(s: MakeSession) {
  if (s.running) return;
  s.running = true;
  s.stopped = false;
  s.changed();
  try {
    for (const it of [...s.items]) {
      if (s.stopped || current !== s) break;
      if (it.stage === 'read' || s.statusOf(it) === 'posted') continue;
      await work(s, it);
    }
  } finally {
    s.running = false;
    s.changed();
  }
}

/** The times of paper [i] as a plan; null when they cannot be used. */
function planOf(s: MakeSession, it: Item): Planned | null {
  const closes = it.closes ? new Date(it.closes) : null;
  if (!closes || Number.isNaN(closes.getTime())) return null;
  const opens = it.opens ? new Date(it.opens) : null;
  return { opens: opens && opens.getTime() > Date.now() ? opens : null, closes, limit: s.limit, shuffle: s.shuffle };
}

/** Why the papers cannot be read yet, in words for the tutor; null when they can. */
function whenReason(s: MakeSession): string | null {
  for (const [i, it] of s.items.entries()) {
    const who = s.items.length === 1 ? 'The test' : `Test ${i + 1}`;
    const closes = it.closes ? new Date(it.closes) : null;
    if (!closes || Number.isNaN(closes.getTime())) return `Choose when ${who.toLowerCase()} closes.`;
    const opens = it.opens ? new Date(it.opens) : null;
    if (opens && !Number.isNaN(opens.getTime()) && closes <= opens) return `${who} has to close after it opens.`;
    if (closes.getTime() < Date.now() + 5 * 60_000) return `The closing time of ${who.toLowerCase()} has already passed. Choose a later one.`;
    if (!it.name.trim()) return `Give ${who.toLowerCase()} a name.`;
  }
  return null;
}

// ---------------------------------------------------------------- the page

export function MakeTestsPage() {
  useTitle('Make tests');
  const [params] = useSearchParams();
  const home = useTeacherHome();
  const s = useMakeSession();
  const { levels } = useSession();

  // The groups and courses, as targets.
  const targets: Target[] = [
    ...(home.data?.groups ?? []).map((g) => ({ kind: 'group' as const, classLevel: g.class_level, subjectId: g.subject_id, name: groupName(g.class_level, g.subject, levels), size: g.students })),
    ...(home.data?.courses ?? []).map((c) => ({ kind: 'course' as const, courseId: c.id, name: c.name, size: c.people })),
  ];

  // Opened for one group or course (?group=10:<subject> or ?course=<id>), or to choose one.
  const asked = params.get('group') ? `g:${params.get('group')}` : params.get('course') ? `c:${params.get('course')}` : null;
  const ready = home.isSuccess;
  useEffect(() => {
    if (!ready) return;
    const busy = current && current.step === 'work' && current.phase !== 'done';
    // Work under way is never thrown away by opening the page again: it is shown until it is done.
    if (busy) return;
    if (current && current.step !== 'work' && asked && current.target && targetKey(current.target) === asked) return;
    if (current && !asked && current.step !== 'work' && current.items.length) return;
    const t = asked ? (targets.find((x) => targetKey(x) === asked) ?? null) : targets.length === 1 ? targets[0]! : null;
    const fresh = new MakeSession(t);
    fresh.step = t ? 'papers' : 'which';
    fresh.asked = !t;
    setCurrent(fresh);
    // The targets come from Home's data, rebuilt on every render: the session is made once that data is in.
  }, [ready, asked]);

  if (home.isPending || !s) {
    return (
      <Page className="max-w-3xl">
        <PageHead title="Make tests" />
        <Card>{home.isError ? <ErrorState error={home.error} onRetry={() => void home.refetch()} /> : <LoadingRows rows={3} />}</Card>
      </Page>
    );
  }
  if (!targets.length) {
    return (
      <Page className="max-w-3xl">
        <PageHead title="Make tests" back={{ to: '/t', label: 'Home' }} />
        <Notice tone="info" action={<Link to="/t/classes" className={buttonVariants({ size: 'sm', variant: 'outline' })}>Add a group</Link>}>
          Add a group or a course first. Tests are made for one of them.
        </Notice>
      </Page>
    );
  }
  switch (s.step) {
    case 'which':
      return <Which s={s} targets={targets} />;
    case 'papers':
      return <Papers s={s} />;
    case 'times':
      return <Times s={s} />;
    case 'work':
      return <Work s={s} />;
  }
}

function Which({ s, targets }: { s: MakeSession; targets: Target[] }) {
  const [picked, setPicked] = useState(s.target ? targetKey(s.target) : targetKey(targets[0]!));
  return (
    <Page className="max-w-3xl">
      <PageHead title="Make tests" lead="Which group or course are the tests for?" back={{ to: '/t', label: 'Home' }} />
      <Card>
        <fieldset>
          <legend className="sr-only">Group or course</legend>
          <ul>
            {targets.map((t, i) => {
              const k = targetKey(t);
              return (
                <li key={k} className={cn(i > 0 && 'border-t border-border')}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-accent has-[:checked]:bg-accent">
                    <input type="radio" name="target" value={k} checked={picked === k} onChange={() => setPicked(k)} className="size-4 accent-[var(--primary)]" />
                    <Icon name={t.kind === 'course' ? 'book-line' : 'group-line'} className="size-4.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-[550]">{t.name}</span>
                      <span className="block text-[0.875rem] text-muted-foreground">{sizeLabel(t)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      </Card>
      <Button
        size="lg"
        className="w-fit"
        onClick={() => {
          s.target = targets.find((t) => targetKey(t) === picked) ?? null;
          s.step = 'papers';
          s.changed();
        }}
      >
        Next
        <Icon name="arrow-right-line" className="size-4" />
      </Button>
    </Page>
  );
}

// ---------------------------------------------------------------- adding papers

function Papers({ s }: { s: MakeSession }) {
  const pdfInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[] | null>(null);
  const t = s.target!;
  const full = s.items.length >= MAX_PAPERS;

  async function addPdfs(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length) return;
    setAdding(true);
    setProblem(null);
    const unreadable: string[] = [];
    let skipped = 0;
    for (const f of files) {
      if (s.items.length >= MAX_PAPERS) {
        skipped++;
        continue;
      }
      try {
        const pages = await pdfPageCount(f);
        if (pages < 1) throw new Error('no pages');
        s.items.push(
          s.newItem({
            name: testNameFromFile(f.name),
            named: true,
            pages: Math.min(pages, MAX_PAPER_PAGES),
            pdf: f,
            note: pages > MAX_PAPER_PAGES ? `first ${MAX_PAPER_PAGES} of ${pages} pages` : undefined,
          }),
        );
        s.changed();
      } catch {
        unreadable.push(f.name);
      }
    }
    setAdding(false);
    const said = [
      ...(unreadable.length ? [`${unreadable.length === 1 ? `"${unreadable[0]}"` : `${unreadable.length} of the PDFs`} could not be opened. Try photos of the pages instead.`] : []),
      ...(skipped ? [`Ten papers at a time is the most, so ${count(skipped, 'PDF')} ${skipped === 1 ? 'was' : 'were'} left out. Make those in a second go.`] : []),
    ];
    if (said.length) setProblem(said.join(' '));
  }

  function pickPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    // A phone names its photos by the time they were taken, so the names give the order the pages were photographed in.
    if (files.length) setPhotos(files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
  }

  return (
    <Page className="max-w-3xl">
      <PageHead
        title="Add the papers"
        lead={`Every paper you add becomes a test for ${t.name}. Put the answer key at the end of a paper if it has one.`}
        back={s.asked ? undefined : { to: targetPath(t), label: t.name }}
      />
      {s.asked && (
        <button type="button" className="-mt-2 flex w-fit cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground" onClick={() => ((s.step = 'which'), s.changed())}>
          <Icon name="left-line" className="size-4" />
          Choose another group or course
        </button>
      )}
      <input ref={pdfInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => void addPdfs(e)} />
      <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={pickPhotos} />
      <div className="grid gap-3 desk:grid-cols-2">
        <SourceButton icon="pdf-line" title="Choose PDFs" meta="One PDF is one test. Choose several at once." disabled={full || adding} onClick={() => pdfInput.current?.click()} />
        <SourceButton icon="camera-line" title="Photos of a paper" meta="Every photo is one page, in order." disabled={full || adding} onClick={() => photoInput.current?.click()} />
      </div>
      {adding && <Notice tone="info">Opening the PDFs…</Notice>}
      {problem && <Notice>{problem}</Notice>}
      {full && <Notice tone="info">Ten papers at a time is the most.</Notice>}
      {s.items.length === 0 && (
        // The other ways to a test, as on the phone: AI writes one, or it is made from questions the tuition has, or an old one again.
        <div className="flex flex-col gap-2.5 border-t border-border pt-5">
          <span className="text-sm font-medium">No paper?</span>
          <div className="flex flex-wrap gap-2">
            <Link
              to={t.kind === 'group' ? `/t/groups/${t.classLevel}/${t.subjectId}/chat` : `/t/courses/${t.courseId}/chat`}
              className={buttonVariants({ variant: 'outline' })}
            >
              <Icon name="sparkles-line" className="size-4" />
              Let AI write a test
            </Link>
            <Link
              to={t.kind === 'group' ? `/t/tests/new?class=${t.classLevel}&subject=${t.subjectId}` : `/t/tests/new?course=${t.courseId}`}
              className={buttonVariants({ variant: 'outline' })}
            >
              <Icon name="list-check-line" className="size-4" />
              Choose questions you have
            </Link>
            <Link to="/t/bank" className={buttonVariants({ variant: 'ghost' })}>
              <Icon name="book-2-line" className="size-4" />
              Post a test again
            </Link>
          </div>
        </div>
      )}
      {s.items.length > 0 && (
        <Card aria-label="Papers">
          <CardHead title="Papers">
            <Count n={s.items.length} />
          </CardHead>
          <ul>
            {s.items.map((it) => (
              <li key={it.key} className="flex items-center gap-3 border-t border-border px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                  <Icon name={it.pdf ? 'pdf-line' : 'pic-line'} className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-[550]">{it.name}</span>
                  <span className="block text-[0.875rem] text-muted-foreground">
                    {count(it.pages, 'page')}
                    {it.note ? ` · ${it.note}` : ''}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${it.name}`}
                  onClick={() => {
                    s.items = s.items.filter((x) => x !== it);
                    s.changed();
                  }}
                >
                  <Icon name="close-line" className="size-4.5" />
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="lg"
          disabled={!s.items.length || adding}
          onClick={() => {
            s.step = 'times';
            s.changed();
          }}
        >
          Next: choose the times
          <Icon name="arrow-right-line" className="size-4" />
        </Button>
        {!s.items.length && <span className="text-sm text-muted-foreground">Add at least one paper.</span>}
      </div>
      <PhotoPages
        files={photos}
        onClose={() => setPhotos(null)}
        onAdd={(pages) => {
          const n = s.items.filter((i) => i.photos).length + 1;
          s.items.push(s.newItem({ name: `Paper from photos ${n}`, named: false, pages: pages.length, photos: pages }));
          s.changed();
          setPhotos(null);
        }}
      />
    </Page>
  );
}

function SourceButton({ icon, title, meta, disabled, onClick }: { icon: 'pdf-line' | 'camera-line'; title: string; meta: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3.5 rounded-lg border border-border bg-card px-4 py-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-muted">
        <Icon name={icon} className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-[550]">{title}</span>
        <span className="block text-[0.875rem] text-muted-foreground">{meta}</span>
      </span>
      <Icon name="add-line" className="ml-auto size-4.5 text-muted-foreground" />
    </button>
  );
}

/** The photos of one paper, in page order: the tutor checks the order, moves or drops a page, then adds them as one paper. */
function PhotoPages({ files, onClose, onAdd }: { files: File[] | null; onClose: () => void; onAdd: (pages: Blob[]) => void }) {
  const [order, setOrder] = useState<File[]>([]);
  const [urls, setUrls] = useState<Map<File, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!files) return;
    setOrder(files.slice(0, MAX_PAPER_PAGES));
    setError(files.length > MAX_PAPER_PAGES ? `A paper has ${MAX_PAPER_PAGES} pages at most, so the first ${MAX_PAPER_PAGES} photos are used.` : null);
    const made = new Map(files.map((f) => [f, URL.createObjectURL(f)]));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const move = (i: number, by: number) => {
    const next = [...order];
    const [f] = next.splice(i, 1);
    next.splice(i + by, 0, f!);
    setOrder(next);
  };

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const pages: Blob[] = [];
      for (const f of order) pages.push(await photoPage(f));
      onAdd(pages);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!files} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title="The pages of this paper" description="Page 1 first. Move a page if it is out of place." className="w-[min(44rem,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4">
        <ol className="grid max-h-[55dvh] grid-cols-2 gap-3 overflow-y-auto pr-1 desk:grid-cols-3">
          {order.map((f, i) => (
            <li key={urls.get(f) ?? f.name} className="flex flex-col gap-1.5 rounded-md border border-border p-2">
              <img src={urls.get(f)} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full rounded-sm bg-white object-contain" />
              <span className="flex items-center gap-1">
                <span className="flex-1 text-[0.875rem] font-medium">Page {i + 1}</span>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`Move page ${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <Icon name="left-line" className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`Move page ${i + 1} later`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                  <Icon name="right-line" className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`Leave out page ${i + 1}`} onClick={() => setOrder(order.filter((x) => x !== f))}>
                  <Icon name="close-line" className="size-4" />
                </Button>
              </span>
            </li>
          ))}
        </ol>
        {error && <Notice tone={busy ? 'info' : 'danger'}>{error}</Notice>}
        <Button size="lg" busy={busy} disabled={!order.length} onClick={() => void add()}>
          {busy ? 'Getting the pages ready…' : `Add this paper · ${count(order.length, 'page')}`}
        </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- times

function Times({ s }: { s: MakeSession }) {
  const many = s.items.length > 1;
  const reason = whenReason(s);
  const [tried, setTried] = useState(false);
  const home = useTeacherHome();
  const plan = usePlan();
  // The credit as it is now, not as Home last had it, so a plan bought a minute ago counts.
  useEffect(() => void home.refetch(), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The price of every page before AI reads any. A credit that does not cover them all is said, with how far it goes: AI reads until
  // it runs out and the pages left wait, as before (the phone app refuses here instead). Only a credit that pays for no page keeps the
  // button off; with no credit known the button stays, and the server still refuses pages the credit does not cover.
  const price = readingPrice(
    s.items.reduce((n, it) => n + it.pages, 0),
    home.data?.credit,
  );
  const more = price?.short ? moreAi(plan.data) : null;
  return (
    <Page className="max-w-3xl">
      <PageHead
        title={many ? 'When do they open and close?' : 'When does it open and close?'}
        lead={many ? 'Students can start each test once it opens and hand it in until it closes.' : 'Students can start the test once it opens and hand it in until it closes.'}
      />
      <button type="button" className="-mt-2 flex w-fit cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground" onClick={() => ((s.step = 'papers'), s.changed())}>
        <Icon name="left-line" className="size-4" />
        Back to the papers
      </button>
      {s.items.map((it, i) => (
        <Card key={it.key} aria-label={many ? `Test ${i + 1} of ${s.items.length}` : 'The test'} className="flex flex-col gap-4 p-4 desk:p-5">
          {many && (
            <span className="text-[0.875rem] font-medium text-muted-foreground">
              Test {i + 1} of {s.items.length} · {count(it.pages, 'page')}
            </span>
          )}
          <Field id={`name-${it.key}`} label="Name of the test" hint={it.named ? undefined : 'AI names it from the paper if you leave this as it is'}>
            <Input
              id={`name-${it.key}`}
              maxLength={80}
              value={it.name}
              aria-describedby={it.named ? undefined : `name-${it.key}-hint`}
              onChange={(e) => {
                it.name = e.target.value;
                it.named = true;
                s.changed();
              }}
            />
          </Field>
          <div className="grid gap-4 desk:grid-cols-2">
            <Field id={`opens-${it.key}`} label="Opens" hint="Leave empty to open it as soon as you post it">
              <Input
                id={`opens-${it.key}`}
                type="datetime-local"
                value={it.opens}
                aria-describedby={`opens-${it.key}-hint`}
                onChange={(e) => {
                  it.opens = e.target.value;
                  s.changed();
                }}
              />
            </Field>
            <Field id={`closes-${it.key}`} label="Closes">
              <Input
                id={`closes-${it.key}`}
                type="datetime-local"
                value={it.closes}
                aria-invalid={tried && !it.closes ? true : undefined}
                onChange={(e) => {
                  it.closes = e.target.value;
                  s.changed();
                }}
              />
            </Field>
          </div>
        </Card>
      ))}
      <Card aria-label="Every test" className="grid gap-4 p-4 desk:grid-cols-2 desk:p-5">
        <Field id="limit" label={many ? 'Time limit, for every test' : 'Time limit'}>
          <Select id="limit" value={s.limit ?? ''} onChange={(e) => ((s.limit = e.target.value ? Number(e.target.value) : null), s.changed())}>
            <option value="">Auto · 1½ minutes a question</option>
            {LIMITS.map((m) => (
              <option key={m} value={m}>
                {duration(m * 60)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="order" label={many ? 'Order of the questions, for every test' : 'Order of the questions'}>
          <Select id="order" value={s.shuffle ? 'shuffled' : 'same'} onChange={(e) => ((s.shuffle = e.target.value === 'shuffled'), s.changed())}>
            <option value="shuffled">Shuffled for each student</option>
            <option value="same">Same for all</option>
          </Select>
        </Field>
      </Card>
      {tried && reason && <Notice>{reason}</Notice>}
      {price?.short && (
        <Notice tone="warning" action={more?.plans ? <Link to="/t/plan" className={buttonVariants({ size: 'sm', variant: 'outline' })}>See plans</Link> : undefined}>
          {price.pages === 1 ? 'The page costs' : `The ${count(price.pages, 'page')} cost`} {inr(price.price)}. {creditWords(price)}{' '}
          {price.affordable > 0 ? 'AI reads until it runs out, and the pages left wait until there is more.' : 'AI can read them once there is more.'}
          {more && ` ${more.words}`}
        </Notice>
      )}
      <div className="flex flex-col gap-2">
        {price && !price.short && (
          <p className="text-sm">
            {count(price.pages, 'page')} {price.pages === 1 ? 'costs' : 'cost'} <span className="font-semibold tabular-nums">{inr(price.price)}</span>
            {price.pages > 1 && <span className="text-muted-foreground"> ({inr(price.pagePaise)} a page)</span>}.{' '}
            <span className="text-muted-foreground">{creditWords(price)}</span>
          </p>
        )}
        <Button
          size="lg"
          className="w-fit"
          disabled={price?.affordable === 0}
          onClick={() => {
            setTried(true);
            if (whenReason(s)) return;
            for (const it of s.items) {
              it.planned = planOf(s, it)!;
              it.name = it.name.trim();
              it.stage = 'waiting';
              it.error = undefined;
            }
            s.step = 'work';
            s.changed();
            void runAll(s);
          }}
        >
          <Icon name="sparkles-line" className="size-4" />
          {many ? `Read the ${s.items.length} papers with AI` : 'Read the paper with AI'}
        </Button>
        <span className="text-sm text-muted-foreground">{many ? 'AI reads each paper and looks for the answers.' : 'AI reads the paper and looks for the answers.'}</span>
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- the work, and posting

function Work({ s }: { s: MakeSession }) {
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const t = s.target!;
  const phase = s.phase;
  const ready = s.items.filter((i) => s.statusOf(i) === 'ready');
  const waiting = s.items.filter((i) => ['check', 'failed', 'empty'].includes(s.statusOf(i)));
  const posted = s.items.filter((i) => s.statusOf(i) === 'posted');
  const busyUntil = Math.max(0, ...s.items.map((i) => s.runner(i)?.busyUntil ?? 0));

  // Closing the tab while pages are on their way loses them: the browser asks first.
  useEffect(() => {
    if (!s.running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [s.running]);

  async function post() {
    s.posting = true;
    s.postProblem = null;
    s.changed();
    const failed: string[] = [];
    for (const it of s.items.filter((i) => s.statusOf(i) === 'ready')) {
      try {
        const r = await postPaper(it.id!, it.planned!);
        Object.assign(it, { posted: true, questions: r.questions, limit: r.limit, testId: r.testId });
        await s.runner(it)?.load().catch(() => {});
      } catch (e) {
        failed.push(`${s.label(it)}: ${messageOf(e)}`);
      }
      s.changed();
    }
    s.posting = false;
    s.postProblem = failed.length ? failed.join(' ') : null;
    s.changed();
    void refresh();
  }

  const who =
    t.kind === 'course'
      ? t.size === 1
        ? `the 1 person in ${t.name}`
        : `the ${t.size} people in ${t.name}`
      : t.size === 1
        ? `the 1 student in ${t.name}`
        : `the ${t.size} students in ${t.name}`;

  return (
    <Page className="max-w-3xl">
      <PageHead
        title={phase === 'reading' ? 'Reading your papers' : phase === 'done' ? (posted.length === 1 ? 'The test is posted' : 'The tests are posted') : 'Post the tests'}
        lead={
          phase === 'reading'
            ? 'AI reads one paper after another. You can use the rest of AnyTutor meanwhile: AI carries on while AnyTutor is open in this tab.'
            : phase === 'done'
              ? `${posted.length === 1 ? 'It goes' : 'They go'} to ${who}. Students see their marks and the right answers as soon as they hand a test in.`
              : 'Post the papers that are ready. A paper that needs checking waits on Home, under Needs you.'
        }
      />
      {busyUntil > Date.now() && <Notice tone="info">AI has used its limit for a minute. It carries on by itself.</Notice>}
      <Card aria-label="Papers">
        <ul>
          {s.items.map((it, i) => (
            <PaperRow key={it.key} s={s} it={it} first={i === 0} />
          ))}
        </ul>
      </Card>
      {s.postProblem && <Notice>{s.postProblem}</Notice>}
      {phase !== 'reading' && phase !== 'done' && ready.length > 0 && (
        <Card aria-label="Ready to post" className="flex flex-col gap-3 p-4 desk:p-5">
          <span className="font-[550]">Ready to post</span>
          <p className="text-sm text-muted-foreground">
            {ready.length === 1 ? 'It goes' : 'They go'} to {who}. Each test opens and closes at the times you chose.
            {waiting.length > 0 && ` The other ${waiting.length === 1 ? 'paper waits' : `${waiting.length} wait`} until you check ${waiting.length === 1 ? 'it' : 'them'}.`}
          </p>
          {t.size === 0 && (
            <Notice tone="warning">
              {t.kind === 'course'
                ? `No one is in ${t.name} yet, so nobody would see these. Add people to the course first.`
                : `No student is in ${t.name} yet, so nobody would see these. Add students to the group first.`}
            </Notice>
          )}
          <Button size="lg" className="w-fit" busy={s.posting} onClick={() => void post()}>
            <Icon name="send-plane-line" className="size-4" />
            {s.posting ? 'Posting…' : waiting.length ? `Post the ${ready.length === 1 ? 'paper' : `${ready.length}`} that ${ready.length === 1 ? 'is' : 'are'} ready` : ready.length === 1 ? 'Post 1 test' : `Post ${ready.length} tests`}
          </Button>
        </Card>
      )}
      {phase !== 'reading' && (
        <div className="flex flex-wrap gap-3">
          {phase === 'done' ? (
            <Button
              size="lg"
              onClick={() => {
                setCurrent(null);
                navigate(targetPath(t));
              }}
            >
              Back to {t.name}
            </Button>
          ) : (
            <Link to="/t" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              Back to Home
            </Link>
          )}
          {phase === 'done' && (
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                const fresh = new MakeSession(t);
                fresh.step = 'papers';
                setCurrent(fresh);
              }}
            >
              Make more tests
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}

function PaperRow({ s, it, first }: { s: MakeSession; it: Item; first: boolean }) {
  const home = useTeacherHome();
  const status = s.statusOf(it);
  const r = s.runner(it);
  const f = r?.facts;
  const label = s.label(it);
  let line: ReactNode;
  let badge: ReactNode = null;
  let actions: ReactNode = null;
  switch (status) {
    case 'working': {
      if (it.stage === 'waiting') line = 'Waiting for the paper before it';
      else if (it.stage === 'preparing' || it.stage === 'uploading') line = it.status;
      else if (f?.loaded && f.pages.length) {
        const pagesDone = f.pagesRead;
        line =
          pagesDone < f.pages.length
            ? `Reading: ${pagesDone} of ${count(f.pages.length, 'page')} read · ${count(f.questions.length, 'question')} found`
            : `Looking for the answers: ${f.answered} of ${count(f.questions.length, 'question')}`;
      } else line = 'Reading';
      badge = <Badge tone="info">Working</Badge>;
      break;
    }
    case 'ready':
      line = `${count(f!.ready + f!.saved, 'question')} · ${it.planned?.opens ? `opens ${whenDate(it.planned.opens)} · ` : ''}closes ${whenDate(it.planned!.closes)}`;
      badge = <Badge tone="success">Ready</Badge>;
      actions = (
        <Link to={`/t/papers/${it.id}?from=make`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          See it
        </Link>
      );
      break;
    case 'check':
      line = f && f.toCheck > 0 ? `${count(f.toCheck, 'question')} ${f.toCheck === 1 ? 'needs' : 'need'} you · ${count(f.ready, 'question')} ready` : 'AI has more to do on this paper';
      badge = <Badge tone="warning">Check it</Badge>;
      actions = (
        <Link to={`/t/papers/${it.id}?from=make`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Check it
        </Link>
      );
      break;
    case 'empty':
      line = 'AI found no multiple-choice questions on it.';
      badge = <Badge>Nothing found</Badge>;
      actions = <LeaveOut s={s} it={it} />;
      break;
    case 'failed': {
      // Trying again reads the pages still unread, so their price comes before the button.
      const left = readingPrice(f?.loaded ? f.pages.filter((p) => p.ai_status !== 'done' && p.uploaded !== false).length : 0, home.data?.credit);
      line = left ? (
        <>
          {it.error} <span className="text-muted-foreground">{`${leftWords(left)} ${creditWords(left)}`}</span>
        </>
      ) : (
        it.error
      );
      badge = <Badge tone="danger">Stopped</Badge>;
      actions = (
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={s.running}
            onClick={() => {
              it.stage = 'waiting';
              it.error = undefined;
              it.noCredit = false;
              s.changed();
              void runAll(s);
            }}
          >
            <Icon name="refresh-1-line" className="size-4" />
            Try again
          </Button>
          <LeaveOut s={s} it={it} />
        </>
      );
      break;
    }
    case 'posted':
      line = it.testId
        ? `Posted · ${count(it.questions ?? 0, 'question')} · ${it.limit ?? ''} min · ${it.planned?.opens ? `opens ${whenDate(it.planned.opens)}, ` : ''}closes ${whenDate(it.planned!.closes)}`
        : 'Posted';
      badge = <Badge tone="success">Posted</Badge>;
      actions = it.testId ? (
        <Link to={`/t/tests/${it.testId}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          Open
        </Link>
      ) : null;
      break;
  }
  return (
    <li className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3', !first && 'border-t border-border')}>
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
        <Icon name={status === 'posted' ? 'check-line' : it.pdf ? 'pdf-line' : 'pic-line'} className="size-4.5" />
      </span>
      {/* At least 12rem for the words: on a phone, two buttons move under them rather than squeeze them into a column. */}
      <span className="min-w-0 flex-1 basis-48">
        <span className="flex items-center gap-2">
          <span className="truncate font-[550]">{label}</span>
          {badge}
        </span>
        <span className={cn('block text-[0.875rem]', status === 'failed' ? 'text-destructive-text' : 'text-muted-foreground')}>{line}</span>
      </span>
      {actions && <span className="flex shrink-0 items-center gap-2">{actions}</span>}
    </li>
  );
}

/** Takes a paper out of the list, and off the server, when it cannot be used. */
function LeaveOut({ s, it }: { s: MakeSession; it: Item }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={s.running && it.stage !== 'failed'}
      onClick={() => {
        const id = it.id;
        if (id) runnerFor(id).stop();
        s.items = s.items.filter((x) => x !== it);
        s.changed();
        if (id) void api.del(`/teacher/papers/${id}`).catch(() => {});
      }}
    >
      Leave it out
    </Button>
  );
}
