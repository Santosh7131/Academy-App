import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { draftTag, isReady, needsYou, PaperFacts, PaperRunner, plannedTest, postPaper, testNameFromFile, type Draft, type PaperApi, type PaperData } from './papers';

const PAPER = 'p-1';

function draft(over: Partial<Draft> = {}): Draft {
  return {
    id: `d-${Math.random().toString(36).slice(2, 8)}`,
    paper_id: PAPER,
    page_no: 1,
    seq: 1,
    number_label: '1.',
    kind: 'mcq',
    text: 'What is 2 + 2?',
    options: ['3', '4', '5', '6'],
    correct_option: null,
    chapter: null,
    needs_diagram: false,
    image_key: null,
    image_url: null,
    status: 'draft',
    answer_source: null,
    ai_confidence: null,
    answer_checked: false,
    ai_note: null,
    duplicate_of: null,
    ai_picks: null,
    ai_votes: null,
    edited: false,
    question_boxes: null,
    figure_box: null,
    cont_next: false,
    cont_prev: false,
    joined: false,
    joined_from: null,
    difficulty: null,
    difficulty_by: null,
    ...over,
  };
}

/**
 * A pretend server for one paper. Reading a page finds two questions on it; asking for answers marks up to six questions each call.
 * [fail] can make any call throw, by its path and how many times that path has been called before.
 */
function server(pages: number, fail: (path: string, nth: number) => ApiError | null = () => null) {
  const state: PaperData = {
    paper: {
      id: PAPER, class_level: 10, subject_id: 's-1', subject: 'Maths', course_id: null, course: null, exam_name: 'Paper 24 Nov', category: null,
      page_count: pages, chapter: null, ai_details: null, plan: null, missing: [], replaceable: false, created_at: '2026-11-24T10:00:00Z',
    },
    pages: Array.from({ length: pages }, (_, i) => ({ page_no: i + 1, uploaded: true, ai_status: 'pending' as const, ai_error: null, image_url: null })),
    drafts: [],
    questions: [],
    tests: [],
  };
  const calls: string[] = [];
  const seen = new Map<string, number>();
  const hit = (method: string, path: string) => {
    const key = `${method} ${path}`;
    calls.push(key);
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    const e = fail(key, nth);
    if (e) throw e;
  };
  const api: PaperApi = {
    get: async <T,>(path: string) => {
      hit('GET', path);
      return structuredClone(state) as T;
    },
    post: async <T,>(path: string) => {
      hit('POST', path);
      const read = /\/pages\/(\d+)\/read$/.exec(path);
      if (path.endsWith('/detect')) state.paper.ai_details = { name: null };
      else if (read) {
        const n = Number(read[1]);
        state.pages[n - 1]!.ai_status = 'done';
        state.drafts.push(draft({ page_no: n, seq: 1, number_label: `${n * 2 - 1}.` }), draft({ page_no: n, seq: 2, number_label: `${n * 2}.` }));
      } else if (path.endsWith('/answers')) {
        const open = state.drafts.filter((d) => d.correct_option == null && !d.answer_checked).slice(0, 6);
        for (const d of open) Object.assign(d, { correct_option: 1, answer_checked: true, answer_source: 'ai' });
        return { tried: open.length, from_key: 0 } as T;
      } else if (path.endsWith('/second-opinion')) return { tried: 0 } as T;
      return {} as T;
    },
  };
  return { state, calls, api };
}

// The runner's waits move a pretend clock on instead of waiting.
const wait = async (ms: number) => void vi.setSystemTime(Date.now() + ms);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('PaperFacts', () => {
  it('counts what is ready and what still needs the tutor', () => {
    const drafts = [
      draft({ correct_option: 1, answer_checked: true }),
      draft({ correct_option: null, answer_checked: true, ai_note: 'unsure' }),
      draft({ correct_option: 2, needs_diagram: true, answer_checked: true }),
      draft({ kind: 'other', answer_checked: true }),
      draft({ status: 'discarded' }),
    ];
    const f = new PaperFacts(server(1).state.paper, [{ page_no: 1, uploaded: true, ai_status: 'done', ai_error: null, image_url: null }], drafts);
    expect(f.ready).toBe(1);
    expect(f.toCheck).toBe(2);
    expect(f.workLeft).toBe(false);
    expect(f.postable).toBe(false);
    expect(drafts.map(isReady)).toEqual([true, false, false, false, false]);
    expect(drafts.map(needsYou)).toEqual([false, true, true, false, false]);
    expect(draftTag(drafts[1]!).label).toBe('AI is split');
    expect(draftTag(drafts[2]!).label).toBe('Needs a figure');
  });

  it('is postable once nothing needs the tutor or AI', () => {
    const f = new PaperFacts(server(1).state.paper, [{ page_no: 1, uploaded: true, ai_status: 'done', ai_error: null, image_url: null }], [draft({ correct_option: 0, answer_checked: true })]);
    expect(f.postable).toBe(true);
  });

  it('does not count a page that never arrived as left to read', () => {
    const f = new PaperFacts(server(1).state.paper, [{ page_no: 1, uploaded: false, ai_status: 'pending', ai_error: null, image_url: null }], []);
    expect(f.unread).toBe(false);
    expect(f.missingPages).toEqual([1]);
  });
});

describe('PaperRunner', () => {
  it('reads every page, finds the answers and ends postable', async () => {
    const s = server(3);
    const r = new PaperRunner(PAPER, s.api, wait);
    await r.run();
    expect(r.problem).toBeNull();
    expect(r.running).toBe(false);
    expect(r.facts.pagesRead).toBe(3);
    expect(r.facts.ready).toBe(6);
    expect(r.facts.postable).toBe(true);
    expect(s.calls.filter((c) => c.endsWith('/detect'))).toHaveLength(1);
    for (const n of [1, 2, 3]) expect(s.calls.filter((c) => c.endsWith(`/pages/${n}/read`))).toHaveLength(1);
  });

  it('waits out AI saying it is busy, then carries on', async () => {
    const s = server(1, (path, nth) => (path.endsWith('/pages/1/read') && nth === 0 ? new ApiError(429, 'ai_busy', 'AI is busy. Try again in 5 seconds.') : null));
    const r = new PaperRunner(PAPER, s.api, wait);
    const start = Date.now();
    await r.run();
    expect(r.problem).toBeNull();
    expect(Date.now() - start).toBeGreaterThanOrEqual(5000);
    expect(s.calls.filter((c) => c.endsWith('/pages/1/read'))).toHaveLength(2);
    expect(r.facts.postable).toBe(true);
  });

  it('tries a page that fails once more, then says which page could not be read', async () => {
    const s = server(2, (path) => (path.endsWith('/pages/2/read') ? new ApiError(502, 'ai_failed', 'AI could not read this page.') : null));
    const r = new PaperRunner(PAPER, s.api, wait);
    await r.run();
    expect(s.calls.filter((c) => c.endsWith('/pages/2/read'))).toHaveLength(2);
    expect(r.problem).toBe('Page 2 could not be read. AI could not read this page.');
    expect(r.facts.pagesRead).toBe(1);
    expect(r.facts.ready).toBe(2);
  });

  it('asks again for answers after a server blip', async () => {
    const s = server(1, (path, nth) => (path.endsWith('/answers') && nth < 2 ? new ApiError(503, 'http_503', 'AnyTutor had a problem.') : null));
    const r = new PaperRunner(PAPER, s.api, wait);
    await r.run();
    expect(r.problem).toBeNull();
    expect(r.facts.ready).toBe(2);
  });

  it('stops when asked, and starts no new work', async () => {
    const s = server(2);
    const r = new PaperRunner(PAPER, s.api, wait);
    const original = s.api.post;
    s.api.post = async (path, body) => {
      const out = await original(path, body);
      if (path.endsWith('/pages/1/read')) r.stop();
      return out;
    };
    await r.run();
    expect(r.running).toBe(false);
    expect(s.calls.some((c) => c.endsWith('/second-opinion'))).toBe(false);
  });

  it('stops at once when AI is not set up on the server, and keeps the paper', async () => {
    const off = new ApiError(503, 'ai_not_configured', 'AI is not set up on the server yet.');
    const s = server(2, (path) => (/\/(read|answers|detect)$/.test(path) ? off : null));
    const r = new PaperRunner(PAPER, s.api, wait);
    await r.run();
    expect(r.problem).toBe('AI is not set up on the server yet.');
    for (const n of [1, 2]) expect(s.calls.filter((c) => c.endsWith(`/pages/${n}/read`))).toHaveLength(1);
    expect(s.calls.filter((c) => c.endsWith('/answers')).length).toBeLessThanOrEqual(PaperRunner.answerWidth);
    expect(s.calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });
});

describe('plans and posting', () => {
  it('drops a plan whose closing time has passed', () => {
    const now = new Date('2026-11-24T10:00:00Z');
    expect(plannedTest({ plan: { opens_at: null, closes_at: '2026-11-24T09:00:00Z', time_limit_min: null, shuffle: true } }, now)).toBeNull();
    const p = plannedTest({ plan: { opens_at: '2026-11-24T09:00:00Z', closes_at: '2026-11-25T15:30:00Z', time_limit_min: 30, shuffle: false } }, now)!;
    expect(p.opens).toBeNull(); // it opened already: the test is open as soon as it is posted
    expect(p.limit).toBe(30);
    expect(p.shuffle).toBe(false);
  });

  it('names a test after its file', () => {
    expect(testNameFromFile('Real_Numbers  test.PDF')).toBe('Real Numbers test');
    expect(testNameFromFile('.pdf')).toBe('Paper');
  });

  it('posts a paper once: saves, makes the test, publishes it', async () => {
    const posted: { path: string; body: any }[] = [];
    const data: PaperData = {
      ...server(1).state,
      questions: [{ id: 'q1', text: 'x', options: ['a', 'b', 'c', 'd'], correct_option: 1, image_url: null, number_label: '1' }],
    };
    const api: PaperApi = {
      get: async <T,>() => structuredClone(data) as T,
      post: async <T,>(path: string, body?: unknown) => {
        posted.push({ path, body });
        return (path === '/teacher/tests' ? { id: 't-1' } : {}) as T;
      },
    };
    const r = await postPaper(PAPER, null, { api, now: new Date('2026-11-24T10:00:00Z') });
    expect(r.testId).toBe('t-1');
    expect(posted.map((p) => p.path)).toEqual([`/teacher/papers/${PAPER}/save`, '/teacher/tests', '/teacher/tests/t-1/publish']);
    expect(posted[1]!.body).toMatchObject({ class_level: 10, subject_id: 's-1', question_ids: ['q1'], time_limit_min: 20, paper_id: PAPER, assign_group: true });
  });
});
