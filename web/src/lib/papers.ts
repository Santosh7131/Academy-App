// Question papers: what the server holds for one, how far AI has got with it, and the run that has AI read it. The web app's copy of
// app/lib/features/teacher/paper_runner.dart, with the rules the paper's own screen uses (papers_screens.dart) to say what each
// question still needs. Nothing here draws anything, so the tests can drive it with a pretend server.
import { api as realApi, ApiError, type CallOptions } from './api';
import { className, defaultClosing, groupName, suggestedLimit } from './format';
import type { Level } from './session';
import { forEachSettled, sleep } from './pool';

// ---------------------------------------------------------------- what the server sends

/** The test planned for a paper made on Make tests: when it opens and closes, how long it takes, whether its questions are shuffled. */
export type PaperPlan = { opens_at: string | null; closes_at: string; time_limit_min: number | null; shuffle: boolean };

export type Paper = {
  id: string;
  class_level: number | null;
  subject_id: string | null;
  subject: string | null;
  course_id: string | null;
  course: string | null;
  exam_name: string;
  category: string | null;
  page_count: number;
  chapter: string | null;
  ai_details: unknown;
  plan: PaperPlan | null;
  missing: string[];
  replaceable: boolean;
  created_at: string;
};

export type PaperPage = {
  page_no: number;
  uploaded: boolean;
  ai_status: 'pending' | 'reading' | 'done' | 'failed';
  ai_error: string | null;
  image_url: string | null;
};

export type AiNote = 'unclear' | 'no_option' | 'duplicate' | 'in_bank' | 'disagree' | 'unsure' | 'writer_differs' | 'replaced' | 'unchecked';

/** One question AI found on a paper, before it is saved into the question bank. */
export type Draft = {
  id: string;
  paper_id: string;
  page_no: number;
  seq: number;
  number_label: string | null;
  kind: 'mcq' | 'other';
  text: string;
  options: string[] | null;
  correct_option: number | null;
  chapter: string | null;
  needs_diagram: boolean;
  image_key: string | null;
  image_url: string | null;
  status: 'draft' | 'saved' | 'discarded';
  answer_source: 'teacher' | 'key' | 'ai' | null;
  ai_confidence: number | null;
  answer_checked: boolean;
  ai_note: AiNote | null;
  duplicate_of: string | null;
  ai_picks: Record<string, unknown> | null;
  ai_votes: unknown;
  edited: boolean;
  question_boxes: unknown;
  figure_box: unknown;
  cont_next: boolean;
  cont_prev: boolean;
  joined: boolean;
  joined_from: unknown;
  difficulty: 'easy' | 'medium' | 'hard' | null;
  difficulty_by: 'tutor' | 'ai' | null;
};

/** A question saved from the paper, as it now is in the bank. */
export type PaperQuestion = { id: string; text: string; options: string[]; correct_option: number; image_url: string | null; number_label: string | null };

export type PaperTest = { id: string; title: string; status: string; opens_at: string | null; closes_at: string | null; question_count: number };

export type PaperData = { paper: Paper; pages: PaperPage[]; drafts: Draft[]; questions: PaperQuestion[]; tests: PaperTest[] };

/** The calls the runner makes: the app's own, or a pretend server in the tests. */
export type PaperApi = {
  get: <T = any>(path: string, opts?: CallOptions) => Promise<T>;
  post: <T = any>(path: string, body?: unknown, opts?: CallOptions) => Promise<T>;
};

const MINUTE = 60_000;

// ---------------------------------------------------------------- one question

export const LETTERS = 'ABCDEF';
export const letter = (i: number) => LETTERS[i] ?? '?';

/** Where on a page something is: the page's number and a box of four fractions of it (left, top, right, bottom). */
export type Placed = { page: number; box: [number, number, number, number] };

export function placedOf(raw: unknown): Placed | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { page?: unknown; box?: unknown };
  if (typeof r.page !== 'number' || !Array.isArray(r.box) || r.box.length !== 4) return null;
  const b = r.box.map(Number);
  if (b.some((x) => !Number.isFinite(x) || x < 0 || x > 1) || b[2]! <= b[0]! || b[3]! <= b[1]!) return null;
  return { page: r.page, box: b as Placed['box'] };
}

/** Whether a box could be a question as printed: it runs across a good part of the page, and has some height. */
const plausibleQuestionBox = (b: Placed['box']) => b[2] - b[0] >= 0.2 && b[3] - b[1] >= 0.012;

/** Where a question is printed, one entry per page it is on. Empty when a box is not one a question could be. */
export function questionParts(d: Draft): Placed[] {
  if (!Array.isArray(d.question_boxes)) return [];
  const parts = d.question_boxes.map(placedOf).filter((p): p is Placed => p !== null);
  return parts.some((p) => !plausibleQuestionBox(p.box)) ? [] : parts;
}

/** A question with its answer marked, and its picture if it needs one. */
export const isReady = (d: Draft) => d.status === 'draft' && d.kind === 'mcq' && d.correct_option != null && (!d.needs_diagram || d.image_key != null);

/** A question that runs over a page edge and was not put together. */
export const isCut = (d: Draft) => d.status === 'draft' && (d.cont_next || d.cont_prev);

/** A question that needs the tutor: one to answer or fix, or one cut off at the page edge. */
export const needsYou = (d: Draft) => d.status === 'draft' && ((d.kind === 'mcq' && !isReady(d)) || isCut(d));

export const needsFigure = (d: Draft) => d.needs_diagram && d.image_key == null;

/** The first two AI checks could not settle this one and a stronger model has yet to give its opinion. */
export const waitingSecond = (d: Draft) => d.ai_votes != null && d.correct_option == null;

/** A box AI left where the page could not be read (■) is in the text or an option. */
export const hasBox = (d: Draft) => [d.text, ...(d.options ?? [])].some((s) => s.includes('■'));

/** A question AI could not read whole: the picture of it from the paper goes above what AI typed. */
export const isProblem = (d: Draft) => d.status === 'draft' && (isCut(d) || d.ai_note === 'unclear' || d.ai_note === 'no_option');

/** "Q 4", or "Q" when the paper printed no number. */
export function numberOf(d: Pick<Draft, 'number_label'>): string {
  const n = (d.number_label ?? '').replace(/[.)\s]+$/, '');
  return n ? `Q ${n}` : 'Q';
}

/** The option each check chose for a question it could not settle: writer, solver, checker, tiebreak. */
export function picksOf(d: Draft): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.ai_picks ?? {})) if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LETTERS.length) out[k] = v;
  return out;
}

/** The options AI would put forward, the one most checks chose first. */
export function candidates(d: Draft): number[] {
  const p = picksOf(d);
  const votes = [p.solver, p.checker, p.tiebreak].filter((v): v is number => v !== undefined);
  const seen: number[] = [];
  for (const v of votes) if (!seen.includes(v)) seen.push(v);
  const order = new Map(seen.map((v, i) => [v, i]));
  const n = (x: number) => votes.filter((v) => v === x).length;
  return seen.sort((a, b) => n(b) - n(a) || order.get(a)! - order.get(b)!);
}

/** The small labels on an option that a check chose ("AI 1", "Writer"). */
export function chipsFor(d: Draft, i: number): string[] {
  const p = picksOf(d);
  return [...(p.solver === i ? ['AI 1'] : []), ...(p.checker === i ? ['AI 2'] : []), ...(p.tiebreak === i ? ['AI 3'] : []), ...(p.writer === i ? ['Writer'] : [])];
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

/** The label at the card's top right. */
export function draftTag(d: Draft, cutting = false): { label: string; tone: Tone } {
  if (d.status === 'discarded') return { label: d.ai_note === 'replaced' ? 'Replaced' : 'Skipped', tone: 'neutral' };
  if (d.status === 'saved') return { label: 'Saved', tone: 'success' };
  if (isCut(d)) return { label: 'Cut off', tone: 'warning' };
  if (d.kind !== 'mcq') return { label: 'Not multiple choice', tone: 'neutral' };
  if (cutting) return { label: 'Cutting the figure', tone: 'info' };
  if (d.correct_option == null) {
    if (needsFigure(d)) return { label: 'Needs a figure', tone: 'warning' };
    if (waitingSecond(d)) return { label: 'Second look', tone: 'info' };
    switch (d.ai_note) {
      case 'disagree':
      case 'unsure':
        return { label: 'AI is split', tone: 'warning' };
      case 'unchecked':
        return { label: 'Not checked yet', tone: 'warning' };
      case 'unclear':
        return { label: hasBox(d) ? 'Misprinted' : 'Check it', tone: 'warning' };
      case 'no_option':
        return { label: 'May be misprinted', tone: 'warning' };
      default:
        return { label: 'Mark the answer', tone: 'warning' };
    }
  }
  if (needsFigure(d)) return { label: 'Needs a figure', tone: 'warning' };
  if (d.ai_note === 'writer_differs') return { label: 'Check the answer', tone: 'warning' };
  if (d.joined) return { label: 'Joined', tone: 'info' };
  return { label: 'Ready', tone: 'success' };
}

/** One line on why a question is here, and whether the tutor has to act on it. */
export function draftWhy(d: Draft, o: { cutting?: boolean; repeatOf?: string | null; against?: string } = {}): { text: string; act: boolean } | null {
  if (d.status === 'saved') return null;
  const against = o.against ?? 'the page';
  const correct = d.correct_option;
  const w = picksOf(d).writer;
  if (d.ai_note === 'replaced') return { text: 'AI was not sure of the answer to this one, so a new question took its place. Bring it back if you want it anyway.', act: false };
  if (d.ai_note === 'duplicate') return { text: `Same as ${o.repeatOf ?? 'an earlier question'}, so it was skipped.`, act: false };
  if (d.ai_note === 'in_bank') return { text: 'You already have this question, so it was not saved again.', act: false };
  if (isCut(d) && d.cont_next) return { text: `This question runs over the page, and the rest of it was not found. Check it against ${against}.`, act: true };
  if (isCut(d)) return { text: `This looks like the rest of a question from the page before, and that question was not found. Check it against ${against}.`, act: true };
  if (needsFigure(d)) {
    return o.cutting
      ? { text: 'Cutting the figure out of the page.', act: false }
      : { text: 'AI thinks this question needs its figure. Add it from the page or a picture. If the words are enough without it, choose No figure needed.', act: true };
  }
  if (correct == null && waitingSecond(d)) return { text: 'AI is taking a second look. You can mark it yourself meanwhile.', act: false };
  switch (d.ai_note) {
    case 'unchecked':
      return { text: 'AI could not check this one just now. It tries again by itself a little later, or you can mark it yourself.', act: true };
    case 'unclear':
      return hasBox(d)
        ? { text: `Part of this question printed as boxes, so AI could not type it. Check it against ${against}.`, act: true }
        : { text: `Part of this could not be read, so AI did not answer it. Check it against ${against}.`, act: true };
    case 'no_option':
      return { text: `No option fits, so it may be misprinted. Check it against ${against}.`, act: true };
    case 'disagree':
      return { text: `The AI checks chose different answers.${w == null ? '' : ` The question was written with ${letter(w)}.`}`, act: true };
    case 'unsure':
      return { text: 'AI was not sure enough to mark this one.', act: true };
    case 'writer_differs':
      return correct != null
        ? { text: `AI marked ${letter(correct)}, but the question was written with ${w == null ? 'another option' : letter(w)}. Check that ${letter(correct)} is right.`, act: true }
        : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- the paper

/** "10th Science", the course's name for a course's paper, or what is still unknown about a paper. */
export function paperGroup(p: Pick<Paper, 'course_id' | 'course' | 'class_level' | 'subject'>, levels: Level[] = []): string {
  if (p.course_id) return p.course ?? 'Course';
  if (p.class_level == null) return 'Class not set';
  return p.subject == null ? className(p.class_level, levels) : groupName(p.class_level, p.subject, levels);
}

/** A test planned for a paper, with its times worked out. */
export type Planned = { opens: Date | null; closes: Date; limit: number | null; shuffle: boolean };

export const planJson = (p: Planned): PaperPlan => ({
  opens_at: p.opens ? p.opens.toISOString() : null,
  closes_at: p.closes.toISOString(),
  time_limit_min: p.limit,
  shuffle: p.shuffle,
});

/** The test planned for a paper made on Make tests. Null for a paper with no plan, and for one whose closing time has passed. */
export function plannedTest(p: Pick<Paper, 'plan'>, now = new Date()): Planned | null {
  const plan = p.plan;
  if (!plan || typeof plan !== 'object' || !plan.closes_at) return null;
  const closes = new Date(plan.closes_at);
  if (!(closes.getTime() >= now.getTime() + MINUTE)) return null;
  const opens = plan.opens_at ? new Date(plan.opens_at) : null;
  return { opens: opens && opens > now ? opens : null, closes, limit: plan.time_limit_min ?? null, shuffle: plan.shuffle !== false };
}

/** A paper has a plan whose closing time is over. */
export const planHasPassed = (p: Pick<Paper, 'plan'>, now = new Date()) => !!p.plan && plannedTest(p, now) === null;

/** "Real_Numbers test.pdf" becomes "Real Numbers test": a test's name, from its paper's file name. */
export function testNameFromFile(file: string): string {
  const bare = file.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const name = bare || 'Paper';
  return name.length > 80 ? name.slice(0, 80).trim() : name;
}

/**
 * What the server holds for one paper, counted the way the paper's own page counts it: how far AI has read, what is ready and what
 * still needs the tutor.
 */
export class PaperFacts {
  constructor(
    readonly paper: Paper | null,
    readonly pages: PaperPage[] = [],
    readonly drafts: Draft[] = [],
    readonly tests: PaperTest[] = [],
  ) {}

  static readonly empty = new PaperFacts(null);

  get loaded() {
    return this.paper !== null;
  }

  /** A test made from this paper has been posted: it is with the students, now or on its day. */
  get posted() {
    return this.tests.some((t) => t.status === 'published');
  }

  /** The questions AI found, without the ones the tutor skipped. */
  get live() {
    return this.drafts.filter((d) => d.status !== 'discarded');
  }

  /** Multiple-choice questions still to be saved. */
  get questions() {
    return this.live.filter((d) => d.status === 'draft' && d.kind === 'mcq');
  }

  get ready() {
    return this.live.filter(isReady).length;
  }

  get saved() {
    return this.live.filter((d) => d.status === 'saved').length;
  }

  get toCheck() {
    return this.live.filter((d) => d.status === 'draft' && d.kind === 'mcq' && !isReady(d)).length;
  }

  get answered() {
    return this.questions.filter((d) => d.correct_option != null).length;
  }

  get pagesRead() {
    return this.pages.filter((p) => p.ai_status === 'done').length;
  }

  /** Pages AI has not read, once they have all arrived. */
  get unread() {
    return this.pages.some((p) => p.ai_status !== 'done' && p.uploaded !== false);
  }

  /** Pages that never finished uploading: nothing can read them, and the paper has to be made again. */
  get missingPages() {
    return this.pages.filter((p) => p.uploaded === false).map((p) => p.page_no);
  }

  /** Questions AI has not looked for an answer to, or could not check last time because the models were down. */
  get unanswered() {
    return this.drafts.some((d) => d.status === 'draft' && d.kind === 'mcq' && d.correct_option == null && (!d.answer_checked || d.ai_note === 'unchecked'));
  }

  /** Questions the first two checks could not settle, which a stronger model is asked about next. */
  get secondPending() {
    return this.drafts.filter((d) => d.status === 'draft' && d.kind === 'mcq' && d.correct_option == null && d.ai_votes != null).length;
  }

  /** Something is left for AI to do. */
  get workLeft() {
    return this.unread || this.unanswered || this.secondPending > 0;
  }

  /** Nothing needs the tutor and there is something to post: questions that are ready, or saved already and not in a test yet. */
  get postable() {
    return this.loaded && !this.workLeft && this.toCheck === 0 && (this.ready > 0 || this.saved > 0);
  }
}

export const isNoCredit = (e: unknown) => e instanceof ApiError && e.code === 'no_credit';

/** AI is not set up on the server: asking again cannot help, so nothing is retried. */
const aiOff = (e: unknown) => e instanceof ApiError && e.code === 'ai_not_configured';

/**
 * Reads one paper with AI, step by step: its details, every page, the answers, then a second opinion on the answers the first two
 * checks could not settle. It carries on from wherever the paper is, so it is safe to run again. Make tests and the paper's own page
 * share one runner per paper (see [runnerFor]), so a paper is never read twice at once.
 */
export class PaperRunner {
  constructor(
    readonly id: string,
    private readonly api: PaperApi = realApi,
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  facts: PaperFacts = PaperFacts.empty;
  data: PaperData | null = null;

  /** Why AI stopped short, in plain words; null when nothing went wrong. */
  problem: string | null = null;

  /** A page was refused because the AI credit did not cover it. */
  noCredit = false;

  /** When AI said it had used its limit: the time the calls waiting for it carry on. */
  busyUntil: number | null = null;

  /** What AI is doing, in a few words. */
  stage: 'reading' | 'answers' | 'second' | null = null;

  running = false;
  private stopped = false;

  // How many pages are read at once, how many batches of answers are asked for at once, how many second opinions at once.
  static readWidth = 4;
  static answerWidth = 3;
  static secondWidth = 2;

  private listeners = new Set<() => void>();
  /** Goes up whenever there is something new to show. */
  version = 0;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  private changed() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /** Stops the work in progress: calls on their way finish, no new ones start. */
  stop() {
    this.stopped = true;
  }

  async load() {
    const d = await this.api.get<PaperData>(`/teacher/papers/${this.id}`);
    this.data = d;
    this.facts = new PaperFacts(d.paper, d.pages, d.drafts, d.tests ?? []);
    this.changed();
  }

  /** Takes in a paper the page loaded itself (after a mark or a skip), so both agree. */
  take(d: PaperData) {
    this.data = d;
    this.facts = new PaperFacts(d.paper, d.pages, d.drafts, d.tests ?? []);
    this.changed();
  }

  private loading = false;
  private loadAgain = false;

  /** Loads the paper again soon, one load at a time: calls that arrive during a load share the next one. */
  private async reloadSoon() {
    if (this.loading) {
      this.loadAgain = true;
      return;
    }
    this.loading = true;
    try {
      do {
        this.loadAgain = false;
        try {
          await this.load();
        } catch {
          return;
        }
      } while (this.loadAgain && !this.stopped);
    } finally {
      this.loading = false;
    }
  }

  /** Calls AI through the server, waiting out its per-minute limit. Throws when AI fails another way or stays busy too long. */
  private async ai<T>(call: () => Promise<T>): Promise<T> {
    for (let waits = 0; ; waits++) {
      try {
        return await call();
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'ai_busy' || waits >= 10 || this.stopped) throw e;
        const said = Number(/(\d+) second/.exec(e.message)?.[1]);
        const secs = Math.min(Math.max(Number.isFinite(said) && said > 0 ? said : 20, 4), 60);
        const until = Date.now() + secs * 1000;
        if (this.busyUntil == null || until > this.busyUntil) this.busyUntil = until;
        while (!this.stopped && Date.now() < until) {
          this.changed();
          await this.wait(1000);
        }
      }
    }
  }

  /** The whole run, from what the server holds now. */
  async run() {
    if (this.running) return;
    this.running = true;
    this.stopped = false;
    this.problem = null;
    this.noCredit = false;
    this.busyUntil = null;
    this.stage = 'reading';
    this.changed();
    try {
      await this.load();
      // The paper's details are asked for alongside the reading and never waited for.
      const named =
        this.facts.paper?.ai_details == null
          ? this.ai(() => this.api.post(`/teacher/papers/${this.id}/detect`, undefined, { timeoutMs: 2 * MINUTE })).then(
              () => undefined,
              () => undefined,
            )
          : Promise.resolve();
      await this.readAndAnswer();
      await named;
      if (this.stopped) return;
      await this.load();
      await this.secondOpinions();
    } catch (e) {
      this.problem = e instanceof ApiError ? e.message : 'Something went wrong. Try again.';
    } finally {
      this.running = false;
      this.busyUntil = null;
      this.stage = null;
      this.changed();
    }
  }

  /**
   * Reads the pages that are not done yet, a few at a time, and looks for answers to the questions already read while the other pages
   * are still being read. A printed answer key on a late page replaces whatever AI worked out for those questions meanwhile.
   */
  private async readAndAnswer() {
    const todo = this.facts.pages.filter((p) => p.ai_status !== 'done' && p.uploaded !== false).map((p) => p.page_no);
    let reading = todo.length > 0;
    let firstRead!: () => void;
    const firstReadDone = new Promise<void>((resolve) => (firstRead = resolve));
    // One page that cannot be read does not stop the others. A page that fails is tried once more after a short pause.
    const readAll = forEachSettled(todo, PaperRunner.readWidth, async (n) => {
      for (let attempt = 0; ; attempt++) {
        try {
          await this.ai(() => this.api.post(`/teacher/papers/${this.id}/pages/${n}/read`, undefined, { timeoutMs: 3 * MINUTE }));
          break;
        } catch (e) {
          if (attempt >= 1 || this.stopped || isNoCredit(e) || aiOff(e)) throw e;
          await this.wait(3000);
        }
      }
      void this.reloadSoon();
      firstRead();
    }).finally(() => {
      reading = false;
      firstRead();
    });

    // Answers start once the first page is read. Each worker keeps asking while pages are still coming; the server hands every call its
    // own batch, so no question is worked out twice.
    let failed = false;
    let answerError: string | null = null;
    const worker = async () => {
      await firstReadDone;
      let hiccups = 0;
      while (!this.stopped && !failed) {
        const pagesPending = reading;
        let r: { tried: number; from_key: number };
        try {
          this.stage = reading ? 'reading' : 'answers';
          r = await this.ai(() => this.api.post(`/teacher/papers/${this.id}/answers`, undefined, { timeoutMs: 2 * MINUTE }));
        } catch (e) {
          // A slow reply, a server blip or a dropped connection: wait a moment and ask again before giving up.
          if (e instanceof ApiError && !aiOff(e) && (e.status === 0 || e.status >= 500) && ++hiccups <= 3) {
            await this.wait(3000 * hiccups);
            continue;
          }
          failed = true;
          answerError = e instanceof ApiError ? e.message : 'Something went wrong. Try again.';
          return;
        }
        if (r.tried > 0 || r.from_key > 0) void this.reloadSoon();
        if (r.tried === 0) {
          if (!pagesPending) return; // nothing open, and every page was read before this call
          await this.wait(2000);
        }
      }
    };

    await Promise.all(Array.from({ length: PaperRunner.answerWidth }, worker));
    const unread = await readAll;
    this.noCredit = [...unread.values()].some(isNoCredit);
    await this.load();
    const why = [...unread.values()].find((e): e is ApiError => e instanceof ApiError)?.message ?? 'Try again in a moment.';
    this.problem =
      answerError ?? (unread.size === 0 ? null : unread.size === 1 ? `Page ${[...unread.keys()][0]} could not be read. ${why}` : `${unread.size} pages could not be read. ${why}`);
    this.changed();
  }

  /** Asks a stronger AI model about the questions the first two checks could not settle. It never shows an error: what it cannot settle stays with the tutor. */
  private async secondOpinions() {
    if (this.stopped || this.facts.secondPending === 0) return;
    this.stage = 'second';
    this.changed();
    let stuck = false;
    const worker = async () => {
      while (!this.stopped && !stuck) {
        let r: { tried: number; asked?: number };
        try {
          r = await this.api.post(`/teacher/papers/${this.id}/second-opinion`, undefined, { timeoutMs: 2 * MINUTE });
        } catch {
          stuck = true;
          return;
        }
        if (r.tried === 0) return;
        void this.reloadSoon();
        // Nobody could be asked, so the strong models are busy: a pause before the next try helps.
        if ((r.asked ?? 1) === 0) await this.wait(8000);
      }
    };
    await Promise.all(Array.from({ length: PaperRunner.secondWidth }, worker));
    await this.load();
  }
}

const runners = new Map<string, PaperRunner>();

/** The one runner for a paper, shared by every page that shows it. */
export function runnerFor(id: string): PaperRunner {
  let r = runners.get(id);
  if (!r) {
    r = new PaperRunner(id);
    runners.set(id, r);
  }
  return r;
}

// ---------------------------------------------------------------- posting

/**
 * Saves a paper's ready questions into the bank, makes its test and posts it. A paper that already has a test is not given a second
 * one: a draft made on an earlier try is posted, and a posted one is left as it is. [plan] is the test as planned; without one it opens
 * now and closes at the usual time.
 */
export async function postPaper(id: string, plan: Planned | null, o: { publish?: boolean; api?: PaperApi; now?: Date } = {}) {
  const a = o.api ?? realApi;
  const now = o.now ?? new Date();
  await a.post(`/teacher/papers/${id}/save`);
  const d = await a.get<PaperData>(`/teacher/papers/${id}`);
  const p = d.paper;
  const title = p.exam_name;
  const tests = d.tests ?? [];
  if (tests.some((t) => t.status === 'published')) return { testId: tests.find((t) => t.status === 'published')!.id, questions: d.questions.length, already: true };
  const draft = tests.find((t) => t.status !== 'published');
  const closes = plan?.closes ?? defaultClosing(now);
  const limit = plan?.limit ?? suggestedLimit(d.questions.length);
  let testId: string;
  if (draft) {
    testId = draft.id;
  } else {
    if (!d.questions.length) throw new ApiError(0, 'no_questions', `The bank has all the questions of "${title}" already, so there is no new test to make.`);
    if (closes.getTime() < now.getTime() + MINUTE) {
      throw new ApiError(0, 'past', `The closing time you chose for "${title}" has passed. Open the paper to post it with a new time.`);
    }
    const r = await a.post<{ id: string }>('/teacher/tests', {
      title,
      ...(p.course_id ? { course_id: p.course_id } : { class_level: p.class_level, subject_id: p.subject_id, assign_all: false, assign_group: true }),
      question_ids: d.questions.map((q) => q.id),
      time_limit_min: limit,
      ...(plan?.opens ? { opens_at: plan.opens.toISOString() } : {}),
      closes_at: closes.toISOString(),
      shuffle: plan?.shuffle ?? true,
      paper_id: id,
    });
    testId = r.id;
  }
  if (o.publish !== false) await a.post(`/teacher/tests/${testId}/publish`, { published: true });
  return { testId, questions: d.questions.length, limit, opens: plan?.opens ?? null, closes, already: false };
}
