// Worked solutions for a test's questions, written by AI (api/src/routes/solutions.ts): how many questions have one, and a button
// that writes the rest, a few at a time, at the price shown before it starts. AI works each question out on its own and a solution
// is kept only when it reaches the answer marked; the ones it could not match are listed by number, so the tutor can check those
// answers. Students see a solution after they hand the test in. The phone app's WorkedSolutions
// (app/lib/features/teacher/worked_solutions.dart).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { count, inr } from '@/lib/format';
import { useTeacherHome } from '@/lib/teacher';

/** How many questions one request asks for (SOLUTIONS_PER_REQUEST in the server's lib/solutions.ts): one AI call answers them all. */
const PER_REQUEST = 4;

const LETTERS = 'ABCDEFGH';

type Outcome = { id: string; outcome: string; ai_answer?: number | null };

type Run = { written: number; different: { n: number; ai: number | null; marked: number }[]; figure: number[]; unusable: number[]; stopped: string | null };

/** "question 4", "questions 4 and 9", "questions 4, 9 and 12". */
const named = (ns: number[]) => (ns.length === 1 ? `question ${ns[0]}` : `questions ${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`);

/** "question 4 (it reached B; A is marked)": the letters as the tutor sees them, in the question's own order. */
const differs = (d: Run['different'][number]) => `question ${d.n} (${d.ai == null ? 'it matched no option' : `it reached ${LETTERS[d.ai]}`}; ${LETTERS[d.marked]} is marked)`;

function reportOf(r: Run): { lines: string[]; tone: 'success' | 'warning' | 'neutral' } {
  const lines: string[] = [];
  if (r.written) lines.push(`Wrote ${count(r.written, 'worked solution')}.`);
  if (r.different.length) {
    lines.push(
      `AI reached a different answer for ${r.different.map(differs).join(', ')}. Check ${r.different.length === 1 ? 'that answer' : 'those answers'}: once the answer marked is the one AI reaches, it writes the solution.`,
    );
  }
  if (r.figure.length) {
    const which = named(r.figure);
    lines.push(`${which[0].toUpperCase()}${which.slice(1)} ${r.figure.length === 1 ? 'needs its figure' : 'need their figures'}, which AI cannot see.`);
  }
  if (r.unusable.length) lines.push(`AI could not write a usable one for ${named(r.unusable)}. You can try again.`);
  if (r.stopped) lines.push(`Stopped: ${r.stopped}`);
  return { lines: lines.length ? lines : ['Nothing was written.'], tone: r.stopped || r.different.length ? 'warning' : r.written ? 'success' : 'neutral' };
}

export function WorkedSolutions({
  testId,
  questions,
  onWritten,
}: {
  testId: string;
  /** The test's questions in order, each with its id, its answer and whether it has a solution. */
  questions: { id: string; correct_option: number; has_solution: boolean }[];
  /** After solutions were written, so the page reads its questions again. */
  onWritten?: () => void;
}) {
  const home = useTeacherHome();
  const price = home.data?.credit?.solution_paise ?? null;
  // Questions this page saw get a solution, until the page reads them again.
  const [written, setWritten] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [asking, setAsking] = useState(false);
  const [report, setReport] = useState<ReturnType<typeof reportOf> | null>(null);
  // Leaving the page stops the run after the request under way; what was written is kept.
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const missing = questions.filter((q) => !q.has_solution && !written.has(q.id));
  const have = questions.length - missing.length;
  const which =
    missing.length === questions.length
      ? questions.length === 1
        ? 'it'
        : questions.length === 2
          ? 'both'
          : `all ${questions.length}`
      : missing.length === 1
        ? 'the last one'
        : `the other ${missing.length}`;

  const write = async () => {
    setAsking(false);
    const list = missing;
    const at = new Map(questions.map((q, i) => [q.id, { n: i + 1, marked: q.correct_option }]));
    const run: Run = { written: 0, different: [], figure: [], unusable: [], stopped: null };
    const got = new Set<string>();
    setBusy(true);
    setDone(0);
    setTotal(list.length);
    setReport(null);
    try {
      for (let i = 0; i < list.length; i += PER_REQUEST) {
        const chunk = list.slice(i, i + PER_REQUEST);
        // One AI call answers the few at once; a busy model is cut off by the server before this gives up.
        const r = await api.post<{ solutions: Outcome[] }>(`/teacher/tests/${testId}/solutions`, { question_ids: chunk.map((q) => q.id) }, { timeoutMs: 120_000 });
        for (const s of r.solutions) {
          const q = at.get(s.id);
          if (!q) continue;
          if (s.outcome === 'written') {
            run.written++;
            got.add(s.id);
          } else if (s.outcome === 'has_solution') got.add(s.id);
          else if (s.outcome === 'different') run.different.push({ n: q.n, ai: s.ai_answer ?? null, marked: q.marked });
          else if (s.outcome === 'figure') run.figure.push(q.n);
          else run.unusable.push(q.n);
        }
        if (!live.current) return;
        setWritten((w) => new Set([...w, ...got]));
        setDone(i + chunk.length);
      }
    } catch (e) {
      run.stopped = messageOf(e);
    } finally {
      if (live.current) {
        setBusy(false);
        setReport(reportOf(run));
        onWritten?.();
      }
    }
  };

  if (!questions.length) return null;
  return (
    <div className="border-t border-border">
      <div className="flex flex-col gap-3 px-4 py-3.5 desk:flex-row desk:items-center desk:justify-between">
        <div className="flex items-start gap-2.5">
          <Icon name="edit-line" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            <span className="block text-sm font-semibold">
              {missing.length === 0
                ? questions.length === 1
                  ? 'The question has a worked solution'
                  : 'Every question has a worked solution'
                : `${have} of ${count(questions.length, 'question')} ${have === 1 ? 'has' : 'have'} a worked solution`}
            </span>
            <span className="block text-[0.875rem] text-muted-foreground">Students see it after they hand the test in.</span>
          </span>
        </div>
        {missing.length > 0 && (
          <Button variant="outline" className="w-fit" disabled={busy} onClick={() => setAsking(true)}>
            <Icon name="sparkles-line" />
            {busy ? `Writing: ${done} of ${total} done` : `Write ${which} with AI${price ? ` · ${inr(price * missing.length)}` : ''}`}
          </Button>
        )}
      </div>
      {report && (
        <div className="px-4 pb-3.5">
          <Notice tone={report.tone}>
            {report.lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
          </Notice>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Write ${count(missing.length, 'worked solution')} with AI?`}
        confirm={missing.length === 1 ? 'Write it' : 'Write them'}
        onConfirm={() => void write()}
      >
        <p>
          AI works each question out on its own and keeps a solution only when it reaches the answer you marked.{' '}
          {price == null
            ? 'Each one kept uses AI credit'
            : `Each one kept costs ${inr(price)} of AI credit${missing.length === 1 ? '' : `, up to ${inr(price * missing.length)} in all`}`}
          , and the ones it cannot match cost nothing.
        </p>
      </ConfirmDialog>
    </div>
  );
}
