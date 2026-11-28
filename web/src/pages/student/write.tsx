// Writing a test. The question owns the page: the time and how far the student has got sit on one slim bar at the top, the question
// and its options below, every question a click away beside it. No right or wrong until it is handed in; every choice is saved at
// once, and kept in this browser until the server has it. The web app's copy of app/lib/features/student/test_screen.dart, with
// the keyboard as well: A to F choose, the arrow keys move between questions.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText } from '@/components/math';
import { BrandMark, useTitle } from '@/components/page';
import { Notice, Progress } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, ApiError, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { clock, count } from '@/lib/format';
import { forEachSettled } from '@/lib/pool';
import { cameFrom, pendingAnswers, useRefreshStudent, useStudentHome, type Pending } from '@/lib/student';

const LETTERS = 'ABCDEF';

type Question = { id: string; n: number; text: string; image_url: string | null; options: string[]; chosen: number | null; flagged: boolean };

type Started = {
  attempt: { id: string; test_id: string; title: string; time_limit_min: number | null; started_at: string; deadline_at: string | null; server_now: string };
  questions: Question[];
};

// One start at a time per test: opening the page twice at once (React does in development) must not begin two attempts. A start that
// failed is forgotten at once, so trying again asks the server again.
const starting = new Map<string, Promise<Started>>();
function start(testId: string): Promise<Started> {
  let p = starting.get(testId);
  if (!p) {
    p = api.post<Started>(`/student/tests/${testId}/start`).then(
      (r) => (setTimeout(() => starting.delete(testId), 1000), r),
      (e) => {
        starting.delete(testId);
        throw e;
      },
    );
    starting.set(testId, p);
  }
  return p;
}

/** The time left, redrawn every second on its own so nothing else on the page is. Calls [onUp] once when it runs out. */
function Clock({ deadline, skew, onUp }: { deadline: number; skew: number; onUp: () => void }) {
  const [now, setNow] = useState(() => Date.now() + skew);
  const fired = useRef(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(t);
  }, [skew]);
  const ms = deadline - now;
  useEffect(() => {
    if (ms <= 0 && !fired.current) {
      fired.current = true;
      onUp();
    }
  }, [ms, onUp]);
  const low = ms < 5 * 60_000;
  return (
    <span
      role="timer"
      aria-label={`Time left ${clock(ms)}`}
      className={cn('rounded-md px-2.5 py-1 font-mono text-sm font-semibold tabular-nums', low ? 'bg-warning-soft text-warning-text' : 'bg-muted text-foreground')}
    >
      {clock(ms)}
    </span>
  );
}

export function WritePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  // A test started from a course's page goes back there, and its result leads back there too.
  const from = cameFrom(useLocation().state);
  const refresh = useRefreshStudent();
  const [data, setData] = useState<Started | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [qs, setQs] = useState<Question[]>([]);
  const [i, setI] = useState(0);
  const [offline, setOffline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [tries, setTries] = useState(0);
  // How far this computer's clock is from the server's, taken once when the test opens: the time left follows the server.
  const [skew, setSkew] = useState(0);
  const pending = useRef<Record<string, Pending>>({});
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  const done = useRef(false);
  const mounted = useRef(true);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const attemptId = data?.attempt.id ?? null;
  useTitle(data ? data.attempt.title : 'Test');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    setError(null);
    start(id)
      .then((r) => {
        if (!live) return;
        setSkew(new Date(r.attempt.server_now).getTime() - Date.now());
        // Answers this browser kept that the server may not have are newer than what it sent.
        const kept = pendingAnswers.load(r.attempt.id);
        pending.current = kept;
        const merged = r.questions.map((q) => (kept[q.id] ? { ...q, chosen: kept[q.id]!.choice, flagged: kept[q.id]!.flagged } : q));
        setQs(merged);
        const first = merged.findIndex((q) => q.chosen == null);
        setI(first < 0 ? 0 : first);
        setData(r);
      })
      .catch((e) => live && setError(e instanceof ApiError ? e : new ApiError(0, 'error', 'Something went wrong. Try again.')));
    return () => {
      live = false;
    };
  }, [id, tries]);

  // The test is under way now: Home says so when the student goes back to it. A test already handed in is read again, so its marks
  // are a click away.
  useEffect(() => {
    if (attemptId || error?.code === 'already_done') void refresh();
  }, [attemptId, error, refresh]);
  const home = useStudentHome(error?.code === 'already_done');
  const handedIn = home.data?.tests.find((t) => t.id === id)?.attempt?.id ?? null;

  // Every figure is fetched as soon as the test opens: the links run out after an hour, a sitting can be longer, and a picture already
  // here survives a dropped connection. One that could not be fetched uses its link.
  const [figures, setFigures] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!data) return;
    let live = true;
    const made: string[] = [];
    void forEachSettled(
      data.questions.filter((x) => x.image_url),
      4,
      async (x) => {
        // Past the browser's cache: the picture on screen may already have been fetched without the storage's cross-site header, and
        // a copy of that answer would be refused here.
        const res = await fetch(x.image_url!, { cache: 'no-store' });
        if (!res.ok) return;
        const url = URL.createObjectURL(await res.blob());
        if (!live) return URL.revokeObjectURL(url);
        made.push(url);
        setFigures((f) => ({ ...f, [x.id]: url }));
      },
    );
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [data]);

  // A figure whose link ran out before it could be fetched: new links come from opening the test again, which carries on this attempt.
  const relinked = useRef(0);
  const relink = () => {
    if (Date.now() - relinked.current < 60_000) return;
    relinked.current = Date.now();
    start(id)
      .then((r) => {
        if (r.attempt.id !== attemptId) return;
        const links = new Map(r.questions.map((x) => [x.id, x.image_url]));
        setQs((all) => all.map((x) => ({ ...x, image_url: links.get(x.id) ?? x.image_url })));
      })
      .catch(() => undefined);
  };

  const toResult = useCallback(
    (auto: boolean) => {
      if (!attemptId || done.current) return;
      done.current = true;
      pendingAnswers.clear(attemptId);
      void refresh();
      navigate(`/s/result/${attemptId}${auto ? '?auto=1' : ''}`, { replace: true, state: from && { from } });
    },
    [attemptId, navigate, refresh, from],
  );

  const flush = useCallback(async () => {
    if (flushing.current || !attemptId || done.current) return;
    const sent = { ...pending.current };
    if (!Object.keys(sent).length) return;
    flushing.current = true;
    setSaving(true);
    try {
      await api.put(`/student/attempts/${attemptId}/answers`, {
        answers: Object.entries(sent).map(([question_id, a]) => ({ question_id, choice: a.choice, flagged: a.flagged })),
      });
      // Drop only what is unchanged since it was sent.
      for (const [k, a] of Object.entries(sent)) {
        const now = pending.current[k];
        if (now && now.choice === a.choice && now.flagged === a.flagged) delete pending.current[k];
      }
      pendingAnswers.save(attemptId, pending.current);
      setOffline(false);
    } catch (e) {
      // Handed in already: by the server when the time ran out, or from another tab.
      if (e instanceof ApiError && (e.code === 'time_up' || e.code === 'submitted')) return toResult(e.code === 'time_up');
      setOffline(true);
      // Try again in a while, but only while the test is still open on screen: what is left is kept in this browser either way.
      if (flushTimer.current) clearTimeout(flushTimer.current);
      if (mounted.current) flushTimer.current = setTimeout(() => void flush(), 5000);
      return;
    } finally {
      flushing.current = false;
      setSaving(false);
    }
    if (Object.keys(pending.current).length) void flush();
  }, [attemptId, toResult]);

  // Answers kept from a visit that lost its connection go to the server as soon as the test is open again.
  useEffect(() => {
    if (attemptId && Object.keys(pending.current).length) void flush();
  }, [attemptId, flush]);

  // A change is sent a moment after it is made, so a few quick ones go together.
  const update = (n: number, change: Partial<Question>) => {
    const q = { ...qs[n]!, ...change };
    setQs((all) => all.map((x, k) => (k === n ? { ...x, ...change } : x)));
    if (!attemptId) return;
    pending.current[q.id] = { choice: q.chosen, flagged: q.flagged };
    pendingAnswers.save(attemptId, pending.current);
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => void flush(), 400);
  };

  const submit = useCallback(
    async (auto = false) => {
      if (!attemptId || done.current) return;
      setSubmitting(true);
      setSubmitError(null);
      if (flushTimer.current) clearTimeout(flushTimer.current);
      try {
        await api.post(`/student/attempts/${attemptId}/submit`, {
          auto,
          answers: Object.entries(pending.current).map(([question_id, a]) => ({ question_id, choice: a.choice, flagged: a.flagged })),
        });
        toResult(auto);
      } catch (e) {
        setSubmitting(false);
        setSubmitError(
          e instanceof ApiError && (e.code === 'offline' || e.code === 'timeout')
            ? 'Could not submit: no connection. Your answers are kept on this computer. Try again when you are back online.'
            : messageOf(e),
        );
        // Handing in when the time ran out keeps trying while the page is open; the server takes it in late within its grace.
        if (auto && mounted.current) setTimeout(() => void submit(true), 5000);
      }
    },
    [attemptId, toResult],
  );

  // Save before the tab goes away, and ask first while answers are still on their way. Leaving the page sends what is left.
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && void flush();
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length && !done.current) e.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', warn);
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = null;
      if (!done.current && Object.keys(pending.current).length) void flush();
    };
  }, [flush]);

  // The keys: A to F choose an option, the arrows move. Not while typing in a field or with a box open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || asking || leaving || mapOpen || submitting) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const q = qs[i];
      if (!q) return;
      if (e.key === 'ArrowRight') {
        if (i < qs.length - 1) (setI(i + 1), e.preventDefault());
      } else if (e.key === 'ArrowLeft') {
        if (i > 0) (setI(i - 1), e.preventDefault());
      } else {
        const k = LETTERS.indexOf(e.key.toUpperCase());
        if (k >= 0 && k < q.options.length && e.key.length === 1) {
          update(i, { chosen: k });
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error) {
    return (
      <Shell title="Test">
        <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
          <Notice tone={error.code === 'already_done' ? 'info' : 'danger'}>{error.message}</Notice>
          <div className="flex flex-wrap gap-3">
            {(error.status === 0 || error.status >= 500) && (
              <Button size="lg" onClick={() => setTries((n) => n + 1)}>
                Try again
              </Button>
            )}
            <Link to={from?.to ?? '/s'} className={buttonVariants({ size: 'lg', variant: error.status === 0 || error.status >= 500 ? 'outline' : undefined })}>
              {from ? `Back to ${from.label}` : 'Back to Home'}
            </Link>
            {error.code === 'already_done' && (
              // Most often the time ran out while the student was away: the server handed it in, and the marks are ready.
              <Link to={handedIn ? `/s/result/${handedIn}` : (from?.to ?? '/s/results')} state={from && { from }} className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                {handedIn ? 'See your marks' : 'My results'}
              </Link>
            )}
          </div>
        </div>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell title="Test">
        <p className="px-4 py-16 text-center text-sm text-muted-foreground">Getting your test ready…</p>
      </Shell>
    );
  }

  const q = qs[i]!;
  const answered = qs.filter((x) => x.chosen != null).length;
  const flagged = qs.filter((x) => x.flagged).length;
  const deadline = data.attempt.deadline_at ? new Date(data.attempt.deadline_at).getTime() : null;
  const last = i === qs.length - 1;

  const map = (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <p className="flex items-baseline justify-between gap-3 tabular-nums">
          <span className="font-semibold">
            {answered} of {qs.length} answered
          </span>
          {flagged > 0 && <span className="text-[0.875rem] text-muted-foreground">{flagged} flagged</span>}
        </p>
        <Progress value={qs.length ? answered / qs.length : 0} label={`${answered} of ${qs.length} answered`} />
      </div>
      <ol className="grid grid-cols-6 gap-2" aria-label="Questions">
        {qs.map((x, k) => (
          <li key={x.id}>
            <button
              type="button"
              onClick={() => (setI(k), setMapOpen(false))}
              aria-current={k === i ? 'step' : undefined}
              aria-label={`Question ${x.n}${x.chosen != null ? ', answered' : ', not answered'}${x.flagged ? ', flagged' : ''}`}
              className={cn(
                'relative grid aspect-square w-full cursor-pointer place-items-center rounded-md border text-[0.875rem] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
                x.chosen != null ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-transparent hover:bg-accent',
                k === i && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
              )}
            >
              {x.n}
              {x.flagged && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-warning" aria-hidden />}
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-primary" aria-hidden /> Answered
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm border border-input" aria-hidden /> Not answered
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-warning" aria-hidden /> Flagged
        </span>
      </div>
      <Button size="lg" onClick={() => (setMapOpen(false), setAsking(true))} disabled={submitting}>
        Submit test
      </Button>
    </div>
  );

  return (
    <Shell
      title={data.attempt.title}
      onLeave={() => setLeaving(true)}
      right={
        <span className="flex items-center gap-3">
          <span className="hidden text-[0.875rem] text-muted-foreground desk:inline" aria-live="polite">
            {offline ? 'Not saved yet: no connection' : saving ? 'Saving…' : 'Every answer is saved'}
          </span>
          {deadline != null ? <Clock deadline={deadline} skew={skew} onUp={() => void submit(true)} /> : <span className="text-[0.875rem] text-muted-foreground">No time limit</span>}
        </span>
      }
    >
      <div className="mx-auto grid w-full max-w-[68rem] gap-6 px-4 py-5 desk:grid-cols-[minmax(0,1fr)_18rem] desk:py-8">
        <section aria-label={`Question ${q.n} of ${qs.length}`} className="flex min-w-0 flex-col gap-5">
          {offline && <Notice tone="warning">No connection. Your answers are kept on this computer and saved once you are back online.</Notice>}
          {/* The question on a card of its own, in large type: the one thing on the page to read. */}
          <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-4 desk:p-7">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span className="text-[0.875rem] font-semibold tabular-nums text-muted-foreground" aria-live="polite">
                Question {q.n} of {qs.length}
              </span>
              <span className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="desk:hidden" onClick={() => setMapOpen(true)}>
                  All questions
                </Button>
                <Button variant={q.flagged ? 'secondary' : 'ghost'} size="sm" aria-pressed={q.flagged} onClick={() => update(i, { flagged: !q.flagged })}>
                  <Icon name="flag-1-line" className={cn('size-4', q.flagged && 'text-warning')} />
                  {q.flagged ? 'Flagged' : 'Flag for later'}
                </Button>
              </span>
            </div>
            <MathText source={q.text} className="text-[1.1875rem] font-[450] leading-[1.6] desk:text-[1.375rem] desk:leading-[1.55]" />
            {q.image_url && (
              <img
                src={figures[q.id] ?? q.image_url}
                alt={`The figure for question ${q.n}`}
                onError={() => !figures[q.id] && relink()}
                className="max-h-80 w-fit max-w-full rounded-md border border-border bg-white object-contain"
              />
            )}
            <div
              role="radiogroup"
              aria-label="Options"
              className="flex flex-col gap-3"
              // Up and down move between the options and choose, as a set of radio buttons does; Tab leaves the set.
              onKeyDown={(e) => {
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                const at = options.current.indexOf(document.activeElement as HTMLButtonElement);
                if (at < 0) return;
                const to = (at + (e.key === 'ArrowDown' ? 1 : -1) + q.options.length) % q.options.length;
                options.current[to]?.focus();
                update(i, { chosen: to });
                e.preventDefault();
              }}
            >
              {q.options.map((o, k) => {
                const on = q.chosen === k;
                return (
                  <button
                    key={k}
                    ref={(el) => {
                      options.current[k] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on || (q.chosen == null && k === 0) ? 0 : -1}
                    onClick={() => update(i, { chosen: k })}
                    // The chosen answer: a blue edge (the border and a ring inside it, so nothing moves), a blue tint and its letter
                    // filled in blue.
                    className={cn(
                      'flex w-full cursor-pointer items-start gap-4 rounded-lg border px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground desk:px-5 desk:py-4',
                      on ? 'border-primary bg-info-soft ring-1 ring-inset ring-primary' : 'border-input hover:bg-accent',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-full border text-[0.875rem] font-semibold',
                        on ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground',
                      )}
                      aria-hidden
                    >
                      {LETTERS[k]}
                    </span>
                    <MathText source={o} className="min-w-0 flex-1 pt-1 text-[1rem] desk:pt-[0.1875rem] desk:text-[1.0625rem]" />
                  </button>
                );
              })}
            </div>
            {q.chosen != null && (
              <button type="button" className="-mt-2 w-fit cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => update(i, { chosen: null })}>
                Clear my answer
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" size="lg" disabled={i === 0} onClick={() => setI(i - 1)}>
              <Icon name="arrow-left-line" className="size-4" />
              Previous
            </Button>
            <span className="hidden text-xs text-muted-foreground desk:inline">Keys: A to {LETTERS[q.options.length - 1]} to choose, ← → to move</span>
            {last ? (
              <Button size="lg" onClick={() => setAsking(true)} disabled={submitting}>
                Review and submit
              </Button>
            ) : (
              <Button size="lg" onClick={() => setI(i + 1)}>
                Next
                <Icon name="arrow-right-line" className="size-4" />
              </Button>
            )}
          </div>
          {submitError && <Notice>{submitError}</Notice>}
        </section>
        <aside aria-label="All questions" className="hidden desk:block">
          <div className="sticky top-20 rounded-xl border border-border bg-card p-5">{map}</div>
        </aside>
      </div>

      <Dialog open={mapOpen} onOpenChange={setMapOpen}>
        <DialogContent title="All questions">{map}</DialogContent>
      </Dialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Submit your test?"
        confirm="Submit"
        cancel="Keep writing"
        busy={submitting}
        error={submitError}
        onConfirm={() => void submit(false)}
      >
        <p>
          {answered} of {qs.length} answered.{qs.length - answered > 0 ? ` ${count(qs.length - answered, 'question')} not answered yet.` : ''}
          {flagged > 0 ? ` ${flagged} flagged for review.` : ''} You cannot change answers after you submit.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Leave the test?"
        confirm="Leave"
        cancel="Keep writing"
        onConfirm={() => {
          void flush();
          navigate(from?.to ?? '/s');
        }}
      >
        <p>{deadline == null ? 'Your answers are saved. You can come back and finish it later.' : 'Your answers are saved, but the timer keeps running while you are away.'}</p>
      </ConfirmDialog>
    </Shell>
  );
}

/** The slim bar over a test: the way out, the test's name and, on the right, the time. */
function Shell({ title, onLeave, right, children }: { title: string; onLeave?: () => void; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-[1] flex items-center gap-3 border-b border-border bg-background px-4 py-2.5">
        {onLeave ? (
          <Button variant="ghost" size="sm" onClick={onLeave}>
            <Icon name="close-line" className="size-4" />
            Leave
          </Button>
        ) : (
          <BrandMark />
        )}
        <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
        {right}
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
    </div>
  );
}
