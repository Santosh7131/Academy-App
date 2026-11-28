// One question paper, for the tutor to check: how far AI has read it, every question it found with what each still needs (an answer to
// mark, a figure to add, a question to fix or skip), then saving the ready ones and posting them as a test. The web app's copy of
// PaperReviewScreen and _DraftCard in app/lib/features/teacher/papers_screens.dart. AI's work is the shared PaperRunner, so a paper
// that Make tests is reading shows its progress here, and a paper opened with work left carries on by itself.
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice, Progress } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Tab, TabList, TabPanel, Tabs } from '@/components/ui/overlays';
import { api, ApiError, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { count, defaultClosing, inr, suggestedLimit, whenDate } from '@/lib/format';
import {
  candidates,
  chipsFor,
  draftTag,
  draftWhy,
  hasBox,
  isCut,
  isProblem,
  isReady,
  letter,
  needsFigure,
  needsYou,
  numberOf,
  paperGroup,
  placedOf,
  planHasPassed,
  plannedTest,
  postPaper,
  questionParts,
  runnerFor,
  waitingSecond,
  type Draft,
  type PaperData,
  type PaperPage,
  type PaperRunner,
  type Placed,
} from '@/lib/papers';
import { cutOut, figureFromFile, loadImage, uploadFigure } from '@/lib/pictures';
import { creditWords, leftWords, readingPrice } from '@/lib/price';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, useRefreshTeacher, useTeacherHome } from '@/lib/teacher';
import { questionLink } from './question';

type Filter = 'check' | 'ready' | 'other' | 'saved' | 'skipped';

const matches = (f: Filter, d: Draft) =>
  f === 'check'
    ? needsYou(d)
    : f === 'ready'
      ? isReady(d)
      : f === 'other'
        ? d.status === 'draft' && d.kind === 'other' && !isCut(d)
        : f === 'saved'
          ? d.status === 'saved'
          : d.status === 'discarded';

function useRunner(id: string): PaperRunner {
  const r = runnerFor(id);
  useSyncExternalStore(r.subscribe, () => r.version);
  return r;
}

/** A draft as the server now has it, put in place of the one the page shows. */
function replaceDraft(r: PaperRunner, d: Draft) {
  if (!r.data) return;
  r.take({ ...r.data, drafts: r.data.drafts.map((x) => (x.id === d.id ? d : x)) });
}

export function PaperPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const fromMake = params.get('from') === 'make';
  const r = useRunner(id);
  const navigate = useNavigate();
  const refreshTeacher = useRefreshTeacher();
  const { levels } = useSession();
  const home = useTeacherHome();
  const [loadError, setLoadError] = useState<unknown>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'danger' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [cutting, setCutting] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Draft | null>(null);
  const [figureFor, setFigureFor] = useState<Draft | null>(null);
  const [skipping, setSkipping] = useState<Draft | null>(null);
  const [wholePage, setWholePage] = useState<number | null>(null);
  const [posting, setPosting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [review, setReview] = useState(false);
  const marks = useRef(new Map<string, number>());

  const tried = useRef(new Set<string>());
  const data = r.data?.paper.id === id ? r.data : null;
  const f = r.facts;
  useTitle(data ? data.paper.exam_name : 'Paper');

  /** Cuts a figure out where AI saw it on the page, for a question AI says needs it (the tutor can cut it again). */
  async function autoCut(d: Draft, at: Placed, url: string) {
    setCutting((s) => new Set(s).add(d.id));
    try {
      const img = await loadImage(url);
      const key = await uploadFigure(await cutOut(img, at.box, 0.01));
      const res = await api.patch<{ draft: Draft }>(`/teacher/drafts/${d.id}`, { image_key: key });
      replaceDraft(r, res.draft);
    } catch {
      // The card asks for the figure again.
    } finally {
      setCutting((s) => {
        const n = new Set(s);
        n.delete(d.id);
        return n;
      });
    }
  }

  // Figures AI placed on the page are cut out once, by themselves, as the Android app does.
  useEffect(() => {
    const now = r.data;
    if (!now || now.paper.id !== id) return;
    for (const d of now.drafts) {
      if (d.status !== 'draft' || !d.needs_diagram || d.image_key || tried.current.has(d.id)) continue;
      const at = placedOf(d.figure_box);
      const url = at ? now.pages.find((x) => x.page_no === at.page)?.image_url : null;
      if (!at || !url) continue;
      tried.current.add(d.id);
      void autoCut(d, at, url);
    }
  });

  // Load it, and carry on with whatever AI has left to do (a page not read, an answer not looked for).
  useEffect(() => {
    let live = true;
    setLoadError(null);
    r.load()
      .then(() => {
        if (live && !r.running && (r.facts.workLeft || params.get('read') === '1')) void r.run();
      })
      .catch((e) => live && setLoadError(e));
    // The page pictures' addresses last an hour: read them again now and then while the page is open.
    const t = setInterval(() => !r.running && void r.load().catch(() => {}), 30 * 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) {
    return (
      <Page className="max-w-4xl">
        <PageHead title="Paper" back={{ to: fromMake ? '/t/make' : '/t', label: fromMake ? 'Make tests' : 'Home' }} />
        <Card>{loadError ? <ErrorState error={loadError} onRetry={() => void r.load().catch(setLoadError)} /> : <LoadingRows rows={4} />}</Card>
      </Page>
    );
  }

  const p = data.paper;
  const group = paperGroup(p, levels);
  const pages = data.pages;
  const drafts = data.drafts;
  const live = drafts.filter((d) => d.status !== 'discarded');
  const ready = live.filter(isReady).length;
  const toCheck = live.filter(needsYou).length;
  const counts: Record<Filter, number> = {
    check: toCheck,
    ready,
    other: live.filter((d) => matches('other', d)).length,
    saved: live.filter((d) => d.status === 'saved').length,
    skipped: drafts.filter((d) => d.status === 'discarded').length,
  };
  const unread = pages.filter((x) => x.ai_status !== 'done' && x.uploaded !== false).length;
  // What reading the pages left costs, shown before the tutor starts it (Read with AI, or Try again).
  const readPrice = readingPrice(unread, home.data?.credit);
  const missing = f.missingPages;
  const reading = r.running && (r.stage === 'reading' || r.stage === 'answers');
  const noAnswer = live.filter((d) => d.status === 'draft' && d.kind === 'mcq' && d.correct_option == null).length;
  const unanswered = live.filter((d) => d.status === 'draft' && d.kind === 'mcq' && d.correct_option == null && !d.answer_checked).length;
  const asSet = unread === 0 && !r.running && toCheck === 0 && ready === 0 && data.questions.length > 0 && !review;
  // What needs the tutor first, or the ready questions when nothing does.
  const shownFilter: Filter = filter ?? (toCheck > 0 || !ready ? 'check' : 'ready');
  const back = fromMake ? { to: '/t/make', label: 'Make tests' } : p.course_id ? { to: coursePath(p.course_id), label: group } : p.class_level != null && p.subject_id ? { to: groupPath(p.class_level, p.subject_id), label: group } : { to: '/t', label: 'Home' };
  const pageUrl = (n: number) => pages.find((x) => x.page_no === n)?.image_url ?? null;

  const size = p.course_id
    ? (home.data?.courses ?? []).find((c) => c.id === p.course_id)?.people
    : (home.data?.groups ?? []).find((g) => g.class_level === p.class_level && g.subject_id === p.subject_id)?.students;

  async function patch(d: Draft, body: Record<string, unknown>): Promise<Draft | null> {
    try {
      const res = await api.patch<{ draft: Draft }>(`/teacher/drafts/${d.id}`, body);
      replaceDraft(r, res.draft);
      return res.draft;
    } catch (e) {
      setMessage({ text: messageOf(e), tone: 'danger' });
      return null;
    }
  }

  /** Marks the right option at once, then tells the server; a failure puts it back. */
  async function mark(d: Draft, option: number) {
    const seq = (marks.current.get(d.id) ?? 0) + 1;
    marks.current.set(d.id, seq);
    replaceDraft(r, { ...d, correct_option: option, answer_source: 'teacher', ai_confidence: null });
    try {
      const res = await api.patch<{ draft: Draft }>(`/teacher/drafts/${d.id}`, { correct_option: option });
      if (marks.current.get(d.id) === seq) replaceDraft(r, res.draft);
    } catch (e) {
      if (marks.current.get(d.id) !== seq) return;
      replaceDraft(r, d);
      setMessage({ text: messageOf(e), tone: 'danger' });
    }
  }

  /** After the tutor fixes a question that still has no answer, AI looks for it again. */
  function answerAgain(now: Draft | null) {
    if (now && now.kind === 'mcq' && now.correct_option == null && !now.answer_checked && !r.running) void r.run();
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.post<{ saved: number; already_in_bank: number; still_to_check: number }>(`/teacher/papers/${id}/save`);
      const already = res.already_in_bank;
      setMessage({
        tone: 'success',
        text: `Saved ${count(res.saved, 'question')}.${already > 0 ? ` ${count(already, 'question')} ${already === 1 ? 'was' : 'were'} saved before, so ${already === 1 ? 'it was' : 'they were'} skipped.` : ''}`,
      });
      await r.load();
      void refreshTeacher();
      if (res.still_to_check === 0 && !(r.data?.tests ?? []).length && (r.data?.questions ?? []).length) setPosting(true);
    } catch (e) {
      setMessage({ text: messageOf(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

  if (asSet) {
    return (
      <Page className="max-w-4xl">
        <PageHead back={back} title={p.exam_name} lead={`${group} · ${count(data.questions.length, 'question')}`} actions={<PaperMenu onDelete={() => setDeleting(true)} />} />
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {data.tests.length > 0 && (
          <Card aria-label="Tests from this paper">
            <CardHead title="Tests from this paper">
              <Count n={data.tests.length} />
            </CardHead>
            <ul>
              {data.tests.map((t) => (
                <li key={t.id} className="flex items-center gap-3 border-t border-border px-4 py-3">
                  <Icon name="task-line" className={cn('size-4.5', t.status === 'published' ? 'text-success-text' : 'text-muted-foreground')} />
                  <span className="min-w-0 flex-1">
                    <Link to={`/t/tests/${t.id}`} className="block truncate font-[550] text-foreground no-underline hover:underline">
                      {t.title}
                    </Link>
                    <span className="block text-[0.875rem] text-muted-foreground">
                      {t.status === 'published' ? 'Posted' : 'Not posted yet'} · {count(t.question_count, 'question')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <div className="flex flex-wrap gap-3">
          <Button size="lg" onClick={() => setPosting(true)}>
            <Icon name="send-plane-line" className="size-4" />
            {data.tests.length ? 'Make another test from it' : 'Post as a test'}
          </Button>
        </div>
        <Card aria-label="Questions">
          <CardHead title="Questions">
            <Count n={data.questions.length} />
          </CardHead>
          <ol>
            {data.questions.map((q, i) => (
              <li key={q.id} className="border-t border-border">
                {/* A saved question opens to be put right, as on the phone. */}
                <Link
                  {...questionLink(q.id, { to: `/t/papers/${id}`, label: p.exam_name })}
                  className="flex gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent"
                >
                  <span className="w-6 shrink-0 pt-0.5 text-[0.875rem] tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <MathText source={q.text} className="text-[1rem]" preview />
                    <span className="mt-1 block text-[0.875rem] text-muted-foreground">Answer {letter(q.correct_option)}</span>
                  </span>
                  <Icon name="right-line" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ol>
        </Card>
        <button type="button" className="w-fit cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => (setReview(true), setFilter('saved'))}>
          See the questions as AI read them
        </button>
        <PostDialog open={posting} onOpenChange={setPosting} data={data} group={group} size={size} onPosted={(text) => setMessage({ text, tone: 'success' })} />
        <DeletePaper id={id} name={p.exam_name} open={deleting} onOpenChange={setDeleting} onDone={() => navigate(back.to)} />
      </Page>
    );
  }

  const shown = (shownFilter === 'skipped' ? drafts : live).filter((d) => matches(shownFilter, d));
  const tabs: [Filter, string][] = [
    ['check', 'Needs you'],
    ['ready', 'Ready'],
    ['skipped', 'Skipped'],
    ...(counts.saved > 0 ? ([['saved', 'Saved']] as [Filter, string][]) : []),
    ...(counts.other > 0 ? ([['other', 'Other']] as [Filter, string][]) : []),
  ];
  const issues = new Map<number, number>();
  for (const d of live) if (needsYou(d)) issues.set(d.page_no, (issues.get(d.page_no) ?? 0) + 1);
  const why = r.running ? 'AI is still working' : noAnswer > 0 ? `${noAnswer} still ${noAnswer === 1 ? 'needs' : 'need'} the right option marked` : toCheck > 0 ? `${toCheck} still ${toCheck === 1 ? 'needs its' : 'need their'} figure` : live.length ? 'Everything here is saved or skipped' : 'Nothing to save yet';

  return (
    <Page className="max-w-4xl">
      <PageHead
        back={back}
        title={p.exam_name}
        lead={`Question paper · ${group} · ${count(pages.length, 'page')}`}
        actions={<PaperMenu onDelete={() => setDeleting(true)} />}
      />

      {reading ? (
        <AiProgress r={r} />
      ) : missing.length > 0 ? (
        <Notice tone="warning" action={<Button size="sm" variant="outline" onClick={() => setDeleting(true)}>Delete the paper</Button>}>
          {missing.length === 1 ? `Page ${missing[0]} did not finish uploading` : `${missing.length} pages did not finish uploading`}, so AI cannot read {missing.length === 1 ? 'it' : 'them'}. Delete this paper and add it again.
        </Notice>
      ) : r.problem ? (
        <Notice tone={r.noCredit ? 'warning' : 'danger'} action={<Button size="sm" variant="outline" onClick={() => void r.run()}><Icon name="refresh-1-line" className="size-4" />Try again</Button>}>
          {r.noCredit ? 'The AI credit ran out before every page was read. When there is more, try again.' : r.problem}
          {readPrice && ` ${leftWords(readPrice)} ${creditWords(readPrice)}`}
        </Notice>
      ) : unread > 0 && !r.running ? (
        <Notice tone={readPrice?.short ? 'warning' : 'info'} action={<Button size="sm" variant="outline" onClick={() => void r.run()}><Icon name="sparkles-line" className="size-4" />Read with AI</Button>}>
          {count(unread, 'page')} not read yet.
          {readPrice && ` Reading ${unread === 1 ? 'it' : 'them'} costs ${inr(readPrice.price)}. ${creditWords(readPrice)}`}
        </Notice>
      ) : unanswered > 0 && !r.running ? (
        <Notice tone="info" action={<Button size="sm" variant="outline" onClick={() => void r.run()}><Icon name="sparkles-line" className="size-4" />Find answers with AI</Button>}>
          AI has not looked for {count(unanswered, 'answer')} yet.
        </Notice>
      ) : r.running ? (
        <Notice tone="info">{r.stage === 'second' ? `AI is taking a second look at ${count(f.secondPending, 'question')}. You can carry on meanwhile.` : 'AI is looking for the answers.'}</Notice>
      ) : null}
      {p.missing.length > 0 && <Notice tone="warning">This paper has no class or subject yet, so its questions cannot be saved here.</Notice>}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {!reading && pages.length > 0 && <PagesStrip pages={pages} issues={issues} onOpen={setWholePage} />}

      {!reading && (
        <Tabs value={shownFilter} onValueChange={(v) => setFilter(v as Filter)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabList aria-label="Questions">
              {tabs.map(([k, name]) => (
                <Tab key={k} value={k}>
                  {name}
                  <span className="ml-1.5 tabular-nums text-muted-foreground">{counts[k]}</span>
                </Tab>
              ))}
            </TabList>
            <div className="flex items-center gap-3">
              {ready === 0 && !saving && <span className="text-[0.875rem] text-muted-foreground">{why}</span>}
              <Button busy={saving} disabled={ready === 0 || r.running || p.missing.length > 0} onClick={() => void save()}>
                {saving ? 'Saving…' : ready === 0 ? 'Save ready questions' : `Save ${count(ready, 'ready question')}`}
              </Button>
            </div>
          </div>
          <TabPanel value={shownFilter} className="mt-4 flex flex-col gap-4 outline-none">
          {shown.length === 0 ? (
            <Card>
              <EmptyState
                icon="list-check-line"
                title={
                  shownFilter === 'check'
                    ? live.length === 0
                      ? 'No questions yet'
                      : 'Nothing needs you'
                    : shownFilter === 'ready'
                      ? 'Nothing ready yet'
                      : shownFilter === 'skipped'
                        ? 'No skipped questions'
                        : shownFilter === 'saved'
                          ? 'Nothing saved yet'
                          : 'No written-answer questions'
                }
              >
                {shownFilter === 'check'
                  ? live.length === 0
                    ? 'Questions appear here once AI has read the pages.'
                    : 'Save the ready questions, then post them as a test.'
                  : shownFilter === 'ready'
                    ? 'Questions with their answer marked appear here.'
                    : null}
              </EmptyState>
            </Card>
          ) : (
            shown.map((d) => (
              <DraftCard
                key={d.id}
                d={d}
                pageUrl={pageUrl}
                cutting={cutting.has(d.id)}
                repeatOf={(() => {
                  const of = drafts.find((x) => x.id === d.duplicate_of);
                  return of ? `${numberOf(of) === 'Q' ? 'a question' : numberOf(of)} on page ${of.page_no}` : null;
                })()}
                onMark={(o) => void mark(d, o)}
                onEdit={() => setEditing(d)}
                onFigure={() => setFigureFor(d)}
                onSkip={() => setSkipping(d)}
                onRestore={() => void patch(d, { status: 'draft' })}
                onConfirm={async () => answerAgain(await patch(d, { confirmed: true }))}
                onNoFigure={async () => answerAgain(await patch(d, { needs_diagram: false }))}
                onRemoveFigure={async () => answerAgain(await patch(d, { image_key: null, needs_diagram: false, figure_box: null }))}
                onUnjoin={async () => {
                  try {
                    await api.post(`/teacher/drafts/${d.id}/unjoin`);
                    await r.load();
                  } catch (e) {
                    setMessage({ text: messageOf(e), tone: 'danger' });
                  }
                }}
                onWholePage={setWholePage}
              />
            ))
          )}
          </TabPanel>
        </Tabs>
      )}

      <DraftEditor
        d={editing}
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          const now = await patch(editing!, body);
          if (now) {
            setEditing(null);
            answerAgain(now);
          }
        }}
      />
      <FigureDialog
        d={figureFor}
        pages={pages}
        onClose={() => setFigureFor(null)}
        onDone={async (key, at) => {
          const d = figureFor!;
          setFigureFor(null);
          await patch(d, { image_key: key, figure_box: at });
        }}
      />
      <ConfirmDialog
        open={!!skipping}
        onOpenChange={(o) => !o && setSkipping(null)}
        title="Skip this question?"
        confirm="Skip it"
        destructive
        onConfirm={async () => {
          const d = skipping!;
          setSkipping(null);
          await patch(d, { status: 'discarded' });
        }}
      >
        <p>It is left out of the test. You can bring it back from Skipped.</p>
      </ConfirmDialog>
      <WholePage n={wholePage} url={wholePage ? pageUrl(wholePage) : null} onClose={() => setWholePage(null)} />
      <PostDialog open={posting} onOpenChange={setPosting} data={data} group={group} size={size} onPosted={(text) => setMessage({ text, tone: 'success' })} />
      <DeletePaper id={id} name={p.exam_name} open={deleting} onOpenChange={setDeleting} onDone={() => navigate(back.to)} />
    </Page>
  );
}

function PaperMenu({ onDelete }: { onDelete: () => void }) {
  return (
    <Button variant="ghost" onClick={onDelete}>
      <Icon name="delete-line" className="size-4" />
      Delete
    </Button>
  );
}

function DeletePaper({ id, name, open, onOpenChange, onDone }: { id: string; name: string; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useRefreshTeacher();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => (onOpenChange(o), setError(null))}
      title={`Delete "${name}"?`}
      confirm="Delete the paper"
      destructive
      busy={busy}
      error={error}
      onConfirm={async () => {
        setBusy(true);
        try {
          runnerFor(id).stop();
          await api.del(`/teacher/papers/${id}`);
          onOpenChange(false);
          void refresh();
          onDone();
        } catch (e) {
          setError(messageOf(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>Its pages go, and so do the questions saved from it, except the ones a test uses.</p>
    </ConfirmDialog>
  );
}

/** How far AI has got: pages first, then the answers. */
function AiProgress({ r }: { r: PaperRunner }) {
  const f = r.facts;
  const pages = f.pages.length;
  const read = f.pagesRead;
  const qs = f.questions;
  const busy = r.busyUntil != null && r.busyUntil > Date.now();
  const onPages = read < pages;
  const answered = qs.filter((d) => d.correct_option != null || d.answer_checked).length;
  const done = onPages ? read : answered;
  const total = onPages ? pages : qs.length;
  return (
    <Card aria-label="AI at work" className="flex flex-col gap-3 p-4 desk:p-5">
      <span className="flex items-center gap-2 font-[550]">
        <Icon name="sparkles-line" className="size-4.5" />
        {onPages ? (pages === 1 ? 'Reading the page' : `Reading the pages: ${read} of ${pages} done`) : 'Looking for the answers'}
      </span>
      <Progress value={total ? done / total : 0} label={onPages ? 'Pages read' : 'Answers worked out'} />
      <span className="text-[0.875rem] text-muted-foreground">
        {busy
          ? 'AI has used its limit for this minute. It carries on by itself.'
          : onPages
            ? qs.length
              ? `${count(qs.length, 'question')} found so far, ${count(qs.filter((d) => d.correct_option != null).length, 'answer')} worked out.`
              : 'Reading the first page.'
            : `${count(qs.length, 'question')} found.`}
      </span>
    </Card>
  );
}

/** The paper's pages, small: a number on a page that has questions needing the tutor. */
function PagesStrip({ pages, issues, onOpen }: { pages: PaperPage[]; issues: Map<number, number>; onOpen: (n: number) => void }) {
  return (
    <ul aria-label="Pages" className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {pages.map((pg) => (
        <li key={pg.page_no} className="shrink-0">
          <button
            type="button"
            onClick={() => onOpen(pg.page_no)}
            disabled={!pg.image_url}
            aria-label={`Page ${pg.page_no}${issues.get(pg.page_no) ? `, ${count(issues.get(pg.page_no)!, 'question')} need you` : ''}`}
            className="relative block w-20 cursor-pointer overflow-hidden rounded-md border border-border bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-default"
          >
            {pg.image_url ? <img src={pg.image_url} alt="" className="aspect-[3/4] w-full object-cover object-top" /> : <span className="block aspect-[3/4] w-full bg-muted" />}
            <span className="absolute bottom-1 left-1 rounded-sm bg-background/90 px-1 text-[0.6875rem] font-medium tabular-nums text-foreground">{pg.page_no}</span>
            {(issues.get(pg.page_no) ?? 0) > 0 && (
              <span className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-warning px-1 text-[0.6875rem] font-semibold text-warning-foreground">{issues.get(pg.page_no)}</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function WholePage({ n, url, onClose }: { n: number | null; url: string | null; onClose: () => void }) {
  return (
    <Dialog open={n != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Page ${n ?? ''}`} className="w-[min(52rem,calc(100vw-2rem))]">
        {url ? <img src={url} alt={`Page ${n} of the paper`} className="mx-auto block max-h-[75dvh] max-w-full rounded-sm bg-white" /> : <p className="text-sm text-muted-foreground">This page is not here.</p>}
      </DialogContent>
    </Dialog>
  );
}

/** A part of a page picture, drawn from the whole page: the box is scaled to fill the frame. */
function PagePiece({ url, box, label }: { url: string; box: Placed['box']; label: string }) {
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  return (
    <div
      role="img"
      aria-label={label}
      className="w-full max-w-xl rounded-md border border-border bg-white bg-no-repeat"
      style={{
        aspectRatio: `${w} / ${h * 1.414}`,
        backgroundImage: `url("${url}")`,
        backgroundSize: `${100 / w}% ${100 / h}%`,
        backgroundPosition: `${w >= 1 ? 0 : (box[0] / (1 - w)) * 100}% ${h >= 1 ? 0 : (box[1] / (1 - h)) * 100}%`,
      }}
    />
  );
}

// ---------------------------------------------------------------- one question

function DraftCard({
  d,
  pageUrl,
  cutting,
  repeatOf,
  onMark,
  onEdit,
  onFigure,
  onSkip,
  onRestore,
  onConfirm,
  onNoFigure,
  onRemoveFigure,
  onUnjoin,
  onWholePage,
}: {
  d: Draft;
  pageUrl: (n: number) => string | null;
  cutting: boolean;
  repeatOf: string | null;
  onMark: (option: number) => void;
  onEdit: () => void;
  onFigure: () => void;
  onSkip: () => void;
  onRestore: () => void;
  onConfirm: () => void;
  onNoFigure: () => void;
  onRemoveFigure: () => void;
  onUnjoin: () => void;
  onWholePage: (n: number) => void;
}) {
  const options = d.options ?? [];
  const draft = d.status === 'draft';
  const mcq = d.kind === 'mcq';
  const problem = isProblem(d);
  const parts = questionParts(d);
  const firstPage = parts[0]?.page ?? d.page_no;
  const pictureShown = problem && parts.length > 0 && !!pageUrl(parts[0]!.page);
  const tag = draftTag(d, cutting);
  const why = draftWhy(d, { cutting, repeatOf, against: pictureShown ? 'the picture' : 'the page' });
  const showChips = d.status !== 'saved' && mcq && !problem && (d.correct_option == null || d.ai_note === 'writer_differs');
  const sure = typeof d.ai_confidence === 'number' ? Math.round(d.ai_confidence * 100) : null;
  const figure = placedOf(d.figure_box);
  const pagesLabel = (() => {
    const set = new Set([...parts.map((x) => x.page), d.page_no]);
    const list = [...set].sort((a, b) => a - b);
    return list.length === 1 ? `page ${list[0]}` : `pages ${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
  })();

  // The buttons that settle a question that needs the tutor.
  const actions: { label: string; primary: boolean; run: () => void }[] = [];
  if (draft && !cutting) {
    if (isCut(d) || (mcq && d.correct_option == null && !needsFigure(d) && (d.ai_note === 'no_option' || (d.ai_note === 'unclear' && hasBox(d))))) {
      actions.push({ label: 'Fix it', primary: true, run: onEdit }, { label: 'Skip', primary: false, run: onSkip });
    } else if (mcq && needsFigure(d)) {
      actions.push({ label: 'Add the figure', primary: true, run: onFigure }, { label: 'No figure needed', primary: false, run: onNoFigure });
    } else if (mcq && d.correct_option == null) {
      if (d.ai_note === 'unclear') actions.push({ label: 'Looks right', primary: true, run: onConfirm }, { label: 'Fix it', primary: false, run: onEdit });
      else if (!waitingSecond(d)) candidates(d).slice(0, 3).forEach((c, i) => actions.push({ label: `Use ${letter(c)}`, primary: i === 0, run: () => onMark(c) }));
    }
    if (d.joined) actions.push({ label: 'Undo the join', primary: false, run: onUnjoin });
  }

  return (
    <Card className={cn('flex flex-col gap-3 p-4 desk:p-5', d.status === 'discarded' && 'opacity-75')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[0.875rem] font-medium text-muted-foreground">
          {numberOf(d)} · {pagesLabel}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {mcq && d.difficulty && <Badge tone="outline">{d.difficulty[0]!.toUpperCase() + d.difficulty.slice(1)}</Badge>}
          <Badge tone={tag.tone}>{tag.label}</Badge>
        </span>
      </div>

      {problem ? (
        <>
          {pictureShown ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">From your paper</span>
              {parts.map((x, i) => (
                <PagePiece key={i} url={pageUrl(x.page)!} box={x.box} label={`The question as printed on page ${x.page}`} />
              ))}
            </div>
          ) : null}
          {pageUrl(firstPage) && (
            <button type="button" className="flex w-fit cursor-pointer items-center gap-1.5 text-[0.875rem] font-medium text-muted-foreground hover:text-foreground" onClick={() => onWholePage(firstPage)}>
              <Icon name="eye-line" className="size-4" />
              See page {firstPage}
            </button>
          )}
          <div className="flex flex-col gap-1.5 rounded-md bg-muted px-3 py-2.5">
            <span className="text-xs font-semibold">What AI typed</span>
            {/* Its formulas drawn as on paper, as the phone app writes them plainly: the tutor never meets a dollar sign or a backslash. */}
            {d.text && <MathText source={d.text} className="text-[1rem] font-[550]" />}
            {options.map((o, i) => (
              <div key={i} className="flex gap-2 text-sm">
                <span className="w-4 shrink-0 text-muted-foreground">{letter(i)}</span>
                <MathText source={o} className="min-w-0" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <MathText source={d.text} className="text-[1rem] font-[550] leading-relaxed" />
      )}

      {d.image_url ? (
        <figure className="flex flex-col gap-1.5">
          <img src={d.image_url} alt={`The figure for ${numberOf(d)}`} className="max-h-64 w-fit max-w-full rounded-md border border-border bg-white object-contain" />
          <figcaption className="flex flex-wrap items-center gap-3 text-[0.875rem] text-muted-foreground">
            {figure ? `From page ${figure.page}` : 'Your picture'}
            {draft && !cutting && (
              <>
                <button type="button" className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline" onClick={onFigure}>
                  {figure ? 'Cut it again' : 'Change it'}
                </button>
                <button type="button" className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline" onClick={onRemoveFigure}>
                  Remove it
                </button>
              </>
            )}
          </figcaption>
        </figure>
      ) : cutting ? (
        <span className="text-[0.875rem] font-medium text-info-text">Cutting the figure out of the page…</span>
      ) : null}

      {mcq && !problem && (
        <ul className="flex flex-col gap-1.5" aria-label="Options">
          {options.map((o, i) => {
            const on = d.correct_option === i;
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={!draft}
                  aria-pressed={on}
                  aria-label={`Mark option ${letter(i)} as right`}
                  onClick={() => onMark(i)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-default',
                    on ? 'border-success bg-success-soft' : 'border-border hover:bg-accent disabled:hover:bg-transparent',
                  )}
                >
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold', on ? 'border-success bg-success text-[#fff]' : 'border-input')} aria-hidden>
                    {on ? <Icon name="check-line" className="size-3.5" /> : letter(i)}
                  </span>
                  <MathText source={o} className="min-w-0 flex-1 pt-0.5 text-sm" />
                  {showChips && chipsFor(d, i).map((c) => <Badge key={c} tone="info">{c}</Badge>)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {mcq && !problem && d.correct_option != null && d.status !== 'saved' && (d.answer_source === 'key' || d.answer_source === 'ai') && (
        <span className="text-[0.875rem] text-muted-foreground">{d.answer_source === 'key' ? "From the paper's answer key" : `Worked out by AI${sure == null ? '' : `, ${sure}% sure`}`}</span>
      )}

      {why && (
        <p className={cn('flex items-start gap-2 text-[0.875rem]', why.act ? 'text-warning-text' : 'text-muted-foreground')}>
          <Icon name={why.act ? 'warning-line' : 'information-line'} className="mt-0.5 size-4 shrink-0" />
          {why.text}
        </p>
      )}

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a.label} size="sm" variant={a.primary ? 'primary' : 'outline'} onClick={a.run}>
              {a.label}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {d.chapter && <Badge tone="outline">{d.chapter}</Badge>}
        <span className="flex-1" />
        {draft && mcq && !d.image_url && !needsFigure(d) && !cutting && (
          <Button size="sm" variant="ghost" onClick={onFigure}>
            <Icon name="pic-line" className="size-4" />
            Add a figure
          </Button>
        )}
        {draft && (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Icon name="edit-line" className="size-4" />
            Edit
          </Button>
        )}
        {draft && (
          <Button size="sm" variant="ghost" onClick={onSkip}>
            <Icon name="delete-line" className="size-4" />
            Skip
          </Button>
        )}
        {d.status === 'discarded' && (
          <Button size="sm" variant="outline" onClick={onRestore}>
            Bring it back
          </Button>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- fixing a question

/** The question as AI typed it, to put right: its words, its options and whether it is multiple choice. */
function DraftEditor({ d, onClose, onSave }: { d: Draft | null; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<void> }) {
  const [text, setText] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const [mcq, setMcq] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!d) return;
    setText(d.text);
    const o = d.options ?? [];
    setOptions(o.length >= 4 ? o.slice(0, 6) : [...o, ...Array(4 - o.length).fill('')]);
    setMcq(d.kind === 'mcq');
    setError(null);
  }, [d]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!text.trim()) return setError('The question needs its words.');
    const kept = options.map((o) => o.trim());
    if (mcq && kept.some((o) => !o)) return setError('Fill in every option, or remove the empty one.');
    setBusy(true);
    setError(null);
    try {
      await onSave({ text: text.trim(), kind: mcq ? 'mcq' : 'other', ...(mcq ? { options: kept } : {}) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title="Fix the question" description="Type it as it is printed. Write maths between $ signs, like $x^2$." className="w-[min(40rem,calc(100vw-2rem))]">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="q-text" label="Question">
            <Textarea id="q-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <input type="checkbox" checked={mcq} onChange={(e) => setMcq(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Multiple choice
          </label>
          {mcq && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-[0.875rem] font-medium">Options</legend>
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-sm font-medium text-muted-foreground">{letter(i)}</span>
                  <Input aria-label={`Option ${letter(i)}`} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
                  <Button variant="ghost" size="icon" aria-label={`Remove option ${letter(i)}`} disabled={options.length <= 4} onClick={() => setOptions(options.filter((_, j) => j !== i))}>
                    <Icon name="close-line" className="size-4" />
                  </Button>
                </div>
              ))}
              {options.length < 6 && (
                <Button variant="outline" size="sm" className="w-fit" onClick={() => setOptions([...options, ''])}>
                  <Icon name="add-line" className="size-4" />
                  Add an option
                </Button>
              )}
              <span className="text-[0.875rem] text-muted-foreground">A question has 4 to 6 options. Mark the right one on the question once it is saved here.</span>
            </fieldset>
          )}
          {error && <Notice>{error}</Notice>}
          <Button type="submit" size="lg" busy={busy}>
            {busy ? 'Saving…' : 'Save the question'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- the figure

/**
 * A question's figure: cut out of a page of the paper (the tutor draws a box round it, starting where AI saw it), or a picture chosen
 * from the computer. Ends with the figure's key in storage, and where on the page it was cut.
 */
function FigureDialog({ d, pages, onClose, onDone }: { d: Draft | null; pages: PaperPage[]; onClose: () => void; onDone: (key: string, at: Placed | null) => Promise<void> }) {
  const withPictures = pages.filter((p) => p.image_url);
  const [page, setPage] = useState(1);
  const [box, setBox] = useState<Placed['box']>([0.1, 0.25, 0.9, 0.55]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!d) return;
    const start = placedOf(d.figure_box) ?? questionParts(d)[0] ?? { page: d.page_no, box: [0.1, 0.25, 0.9, 0.55] as Placed['box'] };
    setPage(withPictures.some((p) => p.page_no === start.page) ? start.page : (withPictures[0]?.page_no ?? 1));
    setBox(start.box);
    setError(null);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const url = pages.find((p) => p.page_no === page)?.image_url ?? null;

  const at = (e: ReactPointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), y: Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1) };
  };

  async function useCut() {
    if (!url) return;
    setBusy(true);
    setError(null);
    try {
      const img = await loadImage(url);
      const key = await uploadFigure(await cutOut(img, box));
      await onDone(key, { page, box });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The figure could not be cut. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function usePicture(f: File) {
    setBusy(true);
    setError(null);
    try {
      const key = await uploadFigure(await figureFromFile(f));
      await onDone(key, null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  // The box, nudged from the keyboard: arrows move it, with Shift they make it bigger or smaller.
  const nudge = (dx: number, dy: number, grow: boolean) =>
    setBox(([x0, y0, x1, y1]) => {
      const c = (v: number) => Math.min(Math.max(v, 0), 1);
      if (grow) return [x0, y0, c(Math.max(x1 + dx, x0 + 0.02)), c(Math.max(y1 + dy, y0 + 0.02))];
      const w = x1 - x0;
      const h = y1 - y0;
      const nx = c(Math.min(x0 + dx, 1 - w));
      const ny = c(Math.min(y0 + dy, 1 - h));
      return [nx, ny, nx + w, ny + h];
    });

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title="Add the figure" description={url ? 'Draw a box round just the figure, then use the cut. Or choose a picture of it.' : 'Choose a picture of just the figure.'} className="w-[min(52rem,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4">
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void usePicture(f);
          }}
        />
        {url && (
          <>
            {withPictures.length > 1 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= withPictures[0]!.page_no} onClick={() => setPage(page - 1)} aria-label="Page before">
                  <Icon name="left-line" className="size-4" />
                </Button>
                <span className="text-sm tabular-nums">
                  Page {page} of {pages.length}
                </span>
                <Button variant="outline" size="sm" disabled={page >= withPictures.at(-1)!.page_no} onClick={() => setPage(page + 1)} aria-label="Next page">
                  <Icon name="right-line" className="size-4" />
                </Button>
              </div>
            )}
            <div className="flex justify-center rounded-md bg-muted p-2">
              <div
                ref={frame}
                className="relative w-fit cursor-crosshair touch-none select-none bg-white"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const p = at(e);
                  drag.current = p;
                  setBox([p.x, p.y, p.x, p.y]);
                }}
                onPointerMove={(e) => {
                  if (!drag.current) return;
                  const p = at(e);
                  const s = drag.current;
                  setBox([Math.min(s.x, p.x), Math.min(s.y, p.y), Math.max(s.x, p.x), Math.max(s.y, p.y)]);
                }}
                onPointerUp={() => (drag.current = null)}
              >
                <img src={url} alt={`Page ${page} of the paper`} draggable={false} className="block max-h-[58dvh] max-w-full" />
                <div
                  tabIndex={0}
                  role="group"
                  aria-label="The cut. Arrow keys move it; with Shift they change its size."
                  onKeyDown={(e) => {
                    const step = 0.01;
                    const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
                    if (!k) return;
                    e.preventDefault();
                    nudge(k[0]!, k[1]!, e.shiftKey);
                  }}
                  className="absolute border-2 border-[#2563eb] bg-[#2563eb]/10 outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-1"
                  style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%` }}
                />
              </div>
            </div>
          </>
        )}
        {error && <Notice>{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          {url && (
            <Button size="lg" busy={busy} onClick={() => void useCut()}>
              {busy ? 'Saving the figure…' : 'Use this cut'}
            </Button>
          )}
          <Button size="lg" variant="outline" disabled={busy} onClick={() => file.current?.click()}>
            <Icon name="upload-line" className="size-4" />
            Choose a picture
          </Button>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- posting

/** After the paper is saved: post its questions as a test, make it a draft to set up first, or not yet. */
function PostDialog({
  open,
  onOpenChange,
  data,
  group,
  size,
  onPosted,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: PaperData;
  group: string;
  size: number | undefined;
  onPosted: (text: string) => void;
}) {
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const [busy, setBusy] = useState<'post' | 'draft' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = data.paper;
  const n = data.questions.length;
  const planned = plannedTest(p);
  const closes = planned?.closes ?? defaultClosing();
  const opens = planned?.opens ?? null;
  const course = !!p.course_id;
  const who =
    size == null
      ? course
        ? `the people in ${group}`
        : `the students in ${group}`
      : course
        ? size === 1
          ? `the 1 person in ${group}`
          : `the ${size} people in ${group}`
        : size === 1
          ? `the 1 student in ${group}`
          : `the ${size} students in ${group}`;

  async function go(publish: boolean) {
    setBusy(publish ? 'post' : 'draft');
    setError(null);
    try {
      const r = await postPaper(p.id, planned, { publish });
      await runnerFor(p.id).load().catch(() => {});
      void refresh();
      onOpenChange(false);
      if (publish) onPosted(`Posted "${p.exam_name}" for ${group}. ${opens ? `It opens ${whenDate(opens)}` : 'It is open now'} and closes ${whenDate(closes)}.`);
      else navigate(`/t/tests/${r.testId}`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent title="Post it as a test?">
        <div className="flex flex-col gap-3 text-sm">
          <p className="font-medium tabular-nums">
            {count(n, 'question')} · {planned?.limit ?? suggestedLimit(n)} min · {opens ? `opens ${whenDate(opens)} · ` : ''}closes {whenDate(closes)}
          </p>
          <p className="text-muted-foreground">Goes to {who}. Students see their marks and the right answers as soon as they hand it in.</p>
          {planHasPassed(p) && <Notice tone="warning">The closing time you planned for this paper has passed, so it closes at the usual time instead. You can change it in the test.</Notice>}
          {size === 0 && (
            <Notice tone="warning">
              {course ? `No one is in ${group} yet, so nobody would see it. Add people to the course first.` : `No student is in ${group} yet, so nobody would see it. Add students to the group first.`}
            </Notice>
          )}
          {error && <Notice>{error}</Notice>}
          <div className="mt-1 flex flex-col gap-2">
            <Button size="lg" busy={busy === 'post'} disabled={!!busy} onClick={() => void go(true)}>
              <Icon name="send-plane-line" className="size-4" />
              {busy === 'post' ? 'Posting…' : `Post for all of ${group}`}
            </Button>
            <Button size="lg" variant="outline" busy={busy === 'draft'} disabled={!!busy} onClick={() => void go(false)}>
              Set the times first
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- the list

/** Papers the tutor has yet to finish: AI still reading, questions to check, or saved questions with no test yet. */
export function PapersPage() {
  useTitle('Papers to finish');
  const home = useTeacherHome();
  const { levels } = useSession();
  const papers = home.data?.papers ?? [];
  let body: ReactNode;
  if (home.isPending) body = <LoadingRows rows={3} />;
  else if (home.isError) body = <ErrorState error={home.error} onRetry={() => void home.refetch()} />;
  else if (!papers.length)
    body = (
      <EmptyState icon="check-circle-line" title="Nothing to finish" action={<Link to="/t/make" className={buttonVariants({ variant: 'outline' })}>Make tests</Link>}>
        Every paper is read, checked and posted.
      </EmptyState>
    );
  else
    body = (
      <ul>
        {papers.map((p, i) => (
          <li key={p.id} className={cn(i > 0 && 'border-t border-border')}>
            <Link to={`/t/papers/${p.id}`} className="flex items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent">
              <Icon name="file-line" className="size-4.5 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-[550]">{p.exam_name}</span>
                <span className="block text-[0.875rem] text-muted-foreground">
                  {paperGroup(p, levels)} ·{' '}
                  {p.pages_read < p.page_count
                    ? `${p.pages_read} of ${count(p.page_count, 'page')} read`
                    : p.to_check > 0
                      ? `${count(p.to_check, 'question')} to check`
                      : `${count(p.saved, 'question')} saved, not posted yet`}
                </span>
              </span>
              <Icon name="right-line" className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    );
  return (
    <Page className="max-w-3xl">
      <PageHead title="Papers to finish" lead="Papers AI is reading, or that have questions for you to check before they are posted." back={{ to: '/t', label: 'Home' }} />
      <Card>{body}</Card>
    </Page>
  );
}
