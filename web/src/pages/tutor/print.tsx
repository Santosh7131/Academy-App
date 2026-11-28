// A test as paper, for students without a phone or for a written exam: the browser's own Print (or Save as PDF) prints it on A4.
// The tuition's name heads the first page, then the test's name, lines for a name and a date, and the questions, with the answer
// key on a page of its own at the end when the tutor wants it. A passage that several questions share is printed once, before them.
// White paper and black ink whatever the screen's theme. The phone app's PrintTestScreen (app/lib/features/teacher/print_test.dart).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { MathText, passageOf } from '@/components/math';
import { ErrorState, LoadingRows, useTitle } from '@/components/page';
import { Card } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tab, TabList, Tabs } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { marks as markText } from '@/lib/format';
import type { Question } from '@/lib/questions';
import { useSession } from '@/lib/session';

type Printed = { test: { id: string; title: string; time_limit_min: number | null }; questions: Question[] };

/** The questions in order, a shared passage printed once before the first of its questions. */
function blocks(questions: Question[]) {
  const out: { passage: string | null; from: number; items: { n: number; q: Question; text: string }[] }[] = [];
  questions.forEach((q, i) => {
    const p = passageOf(q.text);
    const last = out[out.length - 1];
    const item = { n: i + 1, q, text: p ? p.question : q.text };
    if (p && last && last.passage === p.passage) last.items.push(item);
    else out.push({ passage: p?.passage ?? null, from: i + 1, items: [item] });
  });
  return out;
}

export function PrintTestPage() {
  const { id } = useParams();
  const s = useSession();
  const [data, setData] = useState<Printed | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [withKey, setWithKey] = useState(false);
  useTitle(data ? `Print ${data.test.title}` : 'Print');

  useEffect(() => {
    let live = true;
    api.get<Printed>(`/teacher/tests/${id}`).then(
      (d) => live && setData(d),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const total = data?.questions.reduce((sum, q) => sum + (q.marks || 1), 0) ?? 0;
  return (
    <div className="min-h-dvh bg-muted print:bg-white">
      <div className="sticky top-0 z-[1] flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 print:hidden desk:px-8">
        <Link to={`/t/tests/${id}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <Icon name="left-line" className="size-4" />
          Back to the test
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={withKey ? 'key' : 'plain'} onValueChange={(v) => setWithKey(v === 'key')}>
            <TabList>
              <Tab value="plain">Questions only</Tab>
              <Tab value="key">With answer key</Tab>
            </TabList>
          </Tabs>
          <Button onClick={() => window.print()} disabled={!data?.questions.length}>
            <Icon name="print-line" className="size-4" />
            Print or save as PDF
          </Button>
        </div>
      </div>
      <p className="px-4 pt-4 text-center text-[0.875rem] text-muted-foreground print:hidden">
        A4 pages, white whatever the screen shows. In the print box, choose your printer, or Save as PDF.
      </p>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[52rem] px-4 py-6 outline-none print:max-w-none print:p-0">
        {!data ? (
          <Card className="mx-auto max-w-[44rem]">{error ? <ErrorState error={error} /> : <LoadingRows rows={6} />}</Card>
        ) : !data.questions.length ? (
          <Card className="mx-auto max-w-[44rem] p-6 text-sm text-muted-foreground">This test has no questions yet.</Card>
        ) : (
          <article
            aria-label="The printed test"
            className="mx-auto bg-white px-[14mm] py-[14mm] text-[11pt] leading-[1.45] text-black shadow-lift [color-scheme:light] print:px-0 print:py-0 print:shadow-none"
            style={{ width: 'min(100%, 210mm)' }}
          >
            <header className="mb-[6mm] text-center">
              {s.tuition?.name && <p className="text-[13pt] font-bold">{s.tuition.name}</p>}
              <h1 className="mt-1 text-[12pt] font-semibold">{data.test.title}</h1>
              <p className="mt-1 text-[9.5pt] text-neutral-600">
                {data.questions.length} questions · {markText(total)} marks{data.test.time_limit_min ? ` · ${data.test.time_limit_min} minutes` : ''}
              </p>
              <div className="mt-[5mm] flex gap-[8mm] text-left text-[10pt]">
                <span className="flex flex-1 items-end gap-2">
                  Name <span className="flex-1 border-b border-black" />
                </span>
                <span className="flex w-[45mm] items-end gap-2">
                  Date <span className="flex-1 border-b border-black" />
                </span>
              </div>
            </header>
            <ol className="flex flex-col gap-[4.5mm]">
              {blocks(data.questions).map((b) => (
                <li key={b.from} className="flex flex-col gap-[4.5mm]">
                  {b.passage && (
                    <div className="break-inside-avoid rounded-sm border border-neutral-400 px-[4mm] py-[3mm]">
                      <p className="mb-[2mm] text-[10pt] font-semibold">
                        Read this and answer questions {b.from} to {b.from + b.items.length - 1}.
                      </p>
                      <MathText source={b.passage} />
                    </div>
                  )}
                  {b.items.map(({ n, q, text }) => (
                    <div key={q.id} className="flex break-inside-avoid gap-[3mm]">
                      <span className="w-[7mm] shrink-0 text-right font-semibold tabular-nums">{n}.</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-[3mm]">
                          <MathText source={text} className="min-w-0 flex-1" />
                          {q.marks > 1 && <span className="shrink-0 text-[9.5pt] text-neutral-600">[{markText(q.marks)}]</span>}
                        </div>
                        {q.image_url && <img src={q.image_url} alt="" className="mt-[2mm] max-h-[60mm] max-w-[110mm] object-contain" />}
                        <ol className="mt-[1.5mm] grid grid-cols-1 gap-x-[6mm] gap-y-[1mm] sm:grid-cols-2 print:grid-cols-2">
                          {q.options.map((o, i) => (
                            <li key={i} className="flex gap-[2mm]">
                              <span className="w-[6mm] shrink-0">({String.fromCharCode(97 + i)})</span>
                              <MathText source={o} className="min-w-0" />
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  ))}
                </li>
              ))}
            </ol>
            {withKey && (
              <section aria-label="Answer key" className="mt-[10mm] break-before-page print:mt-0">
                <h2 className="mb-[4mm] text-center text-[12pt] font-semibold">Answer key</h2>
                <p className="mb-[4mm] text-center text-[9.5pt] text-neutral-600">{data.test.title}</p>
                <ol className="grid grid-cols-5 gap-x-[4mm] gap-y-[2mm] text-[10.5pt]">
                  {data.questions.map((q, i) => (
                    <li key={q.id} className="tabular-nums">
                      <span className="font-semibold">{i + 1}.</span> ({String.fromCharCode(97 + q.correct_option)})
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </article>
        )}
      </main>
    </div>
  );
}
