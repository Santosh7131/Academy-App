// A student's progress for their parents: the tuition's name, one period's marks, the tests written and missed, the chapters to
// practise and the ones going well, and a line from the tutor. The tutor sees the page here, then prints it or saves it as a PDF
// to send. White paper whatever the screen's theme. Opened from a course (?course=&name=), it covers that course's tests. The
// phone app's ParentReportScreen (app/lib/features/teacher/parent_report.dart), which shares the same report as a picture.
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { ErrorState, LoadingRows, useTitle } from '@/components/page';
import { Card } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Tab, TabList, Tabs } from '@/components/ui/overlays';
import { className as classLabel, LONG_MONTHS, marks, MONTHS, parseTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { averageOf, markOf, ratioOf, useStudent, type StudentDetail } from '@/lib/students';
import type { BackTo } from './student';

type Period = 'this' | 'last' | 'all';

/** The period's first moment and the moment after its last, on this computer's clock; nulls for all time. */
function rangeOf(p: Period, now: Date): { from: Date | null; to: Date | null } {
  if (p === 'all') return { from: null, to: null };
  const shift = p === 'this' ? 0 : -1;
  return { from: new Date(now.getFullYear(), now.getMonth() + shift, 1), to: new Date(now.getFullYear(), now.getMonth() + shift + 1, 1) };
}

const longDay = (t: Date) => `${t.getDate()} ${LONG_MONTHS[t.getMonth()]} ${t.getFullYear()}`;

/** How the report names its period: "November 2026", or "Up to 24 November 2026" for all time. */
function periodName(p: Period, now: Date) {
  if (p === 'all') return `Up to ${longDay(now)}`;
  const from = rangeOf(p, now).from!;
  return `${LONG_MONTHS[from.getMonth()]} ${from.getFullYear()}`;
}

// The paper's own colours: the same on every screen, since it is printed.
const paper = { ink: '#0e0e11', body: '#3a3a42', muted: '#63636e', panel: '#f4f4f6', track: '#e4e4e9', danger: '#c62f2a', warning: '#b87700', success: '#1f8a5b' };

export function ParentReportPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const courseId = params.get('course');
  const courseName = params.get('name') ?? '';
  const loc = useLocation();
  const [period, setPeriod] = useState<Period>('this');
  const [note, setNote] = useState('');
  // The clock is read once, so the period does not move while the tutor writes the note.
  const [now] = useState(() => new Date());
  const range = rangeOf(period, now);
  const page = useStudent(id, courseId, range);
  const d = page.data;
  const back: BackTo =
    (loc.state as { back?: BackTo } | null)?.back ??
    { to: `/t/students/${id}${courseId ? `?course=${courseId}&name=${encodeURIComponent(courseName)}` : ''}`, label: d?.student.display_name ?? 'the student' };
  useTitle(d ? `Report for ${d.student.display_name}` : 'Report for parents');

  return (
    <div className="min-h-dvh bg-muted print:bg-white">
      <div className="sticky top-0 z-[1] flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 print:hidden desk:px-8">
        <Link to={back.to} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <Icon name="left-line" className="size-4" />
          Back to {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <TabList>
              <Tab value="this">This month</Tab>
              <Tab value="last">Last month</Tab>
              <Tab value="all">All time</Tab>
            </TabList>
          </Tabs>
          <Button onClick={() => window.print()} disabled={!d}>
            <Icon name="print-line" className="size-4" />
            Print or save as PDF
          </Button>
        </div>
      </div>
      <main id="main" tabIndex={-1} className="mx-auto grid max-w-[60rem] grid-cols-1 items-start gap-6 px-4 py-6 outline-none print:block print:max-w-none print:p-0 desk:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="order-2 flex flex-col gap-3 print:hidden desk:order-none desk:col-start-2 desk:row-start-1">
          <Card className="p-4">
            <Field id="note" label="A line for the parents" hint="Optional. It shows under the results.">
              <Textarea id="note" rows={4} maxLength={400} value={note} aria-describedby="note-hint" onChange={(e) => setNote(e.target.value)} />
            </Field>
          </Card>
          <p className="px-1 text-[0.875rem] text-muted-foreground">
            This is the page parents get, on white whatever your screen shows. In the print box, choose your printer, or Save as PDF to send it.
          </p>
        </div>
        <div className="desk:col-start-1 desk:row-start-1">
          {!d ? (
            <Card>{page.error ? <ErrorState error={page.error} onRetry={() => void page.refetch()} /> : <LoadingRows rows={6} />}</Card>
          ) : (
            <ReportSheet d={d} period={period} now={now} note={note.trim()} courseName={courseId ? courseName || 'Course' : null} />
          )}
        </div>
      </main>
    </div>
  );
}

/** At most this many tests are listed; the rest are counted. */
const TESTS_SHOWN = 8;

function ReportSheet({ d, period, now, note, courseName }: { d: StudentDetail; period: Period; now: Date; note: string; courseName: string | null }) {
  const s = useSession();
  const st = d.student;
  const written = d.attempts.filter((a) => a.submitted_at);
  const avg = averageOf(d.attempts);
  const classes = d.attendance.classes;
  // "No chapter" means the tutor never gave those questions one: nothing a parent could act on.
  const chapters = d.chapters.filter((c) => c.chapter !== 'No chapter');
  // The same rule as the student's page: below 80% is a chapter to practise, weakest first. Going well needs a few questions
  // behind it, or one lucky answer would count.
  const weak = [...chapters].sort((a, b) => ratioOf(a) - ratioOf(b)).filter((c) => ratioOf(c) < 0.8).slice(0, 3);
  const strong = [...chapters].sort((a, b) => ratioOf(b) - ratioOf(a)).filter((c) => ratioOf(c) >= 0.8 && c.total >= 3).slice(0, 3);
  const rows = [
    ...written.map((a) => ({ at: parseTime(a.submitted_at) ?? now, title: `${a.title}${a.attempt_no > 1 ? ' (retake)' : ''}`, mark: `${marks(a.score)}/${marks(a.max_score)}`, missed: false, key: a.id, pct: markOf(a) })),
    ...d.missed.map((m) => ({ at: parseTime(m.closes_at) ?? now, title: m.title, mark: 'Missed', missed: true, key: `m-${m.id}`, pct: 0 })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const who = courseName ?? [classLabel(st.class_level, s.levels), ...st.subjects.map((x) => x.name)].filter(Boolean).join(' · ');
  const tutor = s.user?.display_name?.trim() ?? '';

  const heading = (text: string) => (
    <h3 className="mb-2 mt-6 text-[0.75rem] font-semibold uppercase tracking-[0.08em]" style={{ color: paper.muted }}>
      {text}
    </h3>
  );
  const chapterRow = (c: { chapter: string; total: number; correct: number }, colour: string) => (
    <li key={c.chapter} className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-center gap-3 py-1.5">
      <span className="truncate" style={{ color: paper.ink }}>
        {c.chapter}
      </span>
      <span className="block h-1.5 overflow-hidden rounded-full" style={{ background: paper.track }}>
        <span className="block h-full rounded-full" style={{ width: `${Math.round(ratioOf(c) * 100)}%`, background: colour }} />
      </span>
      <span className="text-right text-[0.8125rem] font-medium tabular-nums" style={{ color: paper.ink }}>
        {Math.round(ratioOf(c) * 100)}%
      </span>
    </li>
  );

  return (
    <article
      aria-label="Report for parents"
      className="mx-auto rounded-lg bg-white px-7 py-8 text-[0.9375rem] leading-[1.45] shadow-lift [color-scheme:light] print:rounded-none print:p-0 print:shadow-none"
      style={{ width: 'min(100%, 40rem)', color: paper.body }}
    >
      <p className="text-[0.8125rem] font-bold uppercase tracking-[0.1em]" style={{ color: paper.ink }}>
        {s.tuition?.name ?? ''}
      </p>
      <p className="mt-1 text-[0.875rem] leading-5" style={{ color: paper.muted }}>
        Progress report · {periodName(period, now)}
      </p>
      <h2 className="mt-5 text-[1.625rem] font-semibold leading-tight tracking-tight" style={{ color: paper.ink }}>
        {st.display_name}
      </h2>
      {who && <p className="mt-0.5">{who}</p>}

      <div className="mt-5 grid grid-flow-col auto-cols-fr gap-2 rounded-md px-2 py-4 text-center" style={{ background: paper.panel }}>
        <Stat value={avg == null ? '–' : `${Math.round(avg * 100)}%`} label="Average marks" />
        <Stat value={String(written.length)} label={written.length === 1 ? 'Test written' : 'Tests written'} />
        <Stat value={String(d.missed.length)} label="Missed" colour={d.missed.length ? paper.danger : undefined} />
        {classes > 0 && <Stat value={`${d.attendance.present}/${classes}`} label="Classes attended" />}
      </div>

      {heading('Tests')}
      {rows.length ? (
        <ul>
          {rows.slice(0, TESTS_SHOWN).map((r) => (
            <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-baseline gap-3 py-1.5">
              <span className="truncate font-medium" style={{ color: paper.ink }}>
                {r.title}
              </span>
              <span className="text-[0.8125rem]" style={{ color: paper.muted }}>
                {r.at.getDate()} {MONTHS[r.at.getMonth()]}
              </span>
              <span className="text-right font-semibold tabular-nums" style={{ color: r.missed ? paper.danger : paper.ink }}>
                {r.mark}
              </span>
            </li>
          ))}
          {rows.length > TESTS_SHOWN && (
            <li className="pt-1 text-[0.8125rem]" style={{ color: paper.muted }}>
              and {rows.length - TESTS_SHOWN} more
            </li>
          )}
        </ul>
      ) : (
        <p style={{ color: paper.muted }}>No tests in this period.</p>
      )}

      {weak.length > 0 && (
        <>
          {heading('Needs practice')}
          <ul>{weak.map((c) => chapterRow(c, ratioOf(c) < 0.5 ? paper.danger : paper.warning))}</ul>
        </>
      )}
      {strong.length > 0 && (
        <>
          {heading('Doing well')}
          <ul>{strong.map((c) => chapterRow(c, paper.success))}</ul>
        </>
      )}
      {note && (
        <>
          {heading('From the tutor')}
          <p className="whitespace-pre-line leading-relaxed" style={{ color: paper.ink }}>
            {note}
          </p>
        </>
      )}
      <hr className="mb-2.5 mt-6 border-0 border-t" style={{ borderColor: paper.track }} />
      <p className="text-[0.8125rem]" style={{ color: paper.muted }}>
        {[tutor && `From ${tutor}`, `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`].filter(Boolean).join(' · ')}
      </p>
    </article>
  );
}

/** One figure in the row at the top: big number, small label. */
function Stat({ value, label, colour }: { value: string; label: string; colour?: string }) {
  return (
    <div className="min-w-0 px-1">
      <p className="text-[1.5rem] font-semibold leading-none tabular-nums" style={{ color: colour ?? paper.ink }}>
        {value}
      </p>
      <p className="mt-1.5 text-[0.75rem] leading-tight" style={{ color: paper.muted }}>
        {label}
      </p>
    </div>
  );
}
