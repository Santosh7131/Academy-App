// "Let AI write a test": the tutor says what the test should cover and how many questions, and AI writes them twenty at a time
// (POST /teacher/papers/chat), into a paper that opens for checking like any paper read from photos. The price shows before
// anything is written, against the tuition's AI credit. The phone app's ChatTestScreen (app/lib/features/teacher/group_screens.dart).
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { Page, PageHead, useTitle } from '@/components/page';
import { Card, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { api, isApiError, messageOf } from '@/lib/api';
import { count, groupName, inr } from '@/lib/format';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, useCoursePage, useTeacherHome } from '@/lib/teacher';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ChatTestPage() {
  const { cls, subject, id: courseId } = useParams();
  const s = useSession();
  const navigate = useNavigate();
  const home = useTeacherHome();
  const course = useCoursePage(courseId);
  const [request, setRequest] = useState('');
  const [howMany, setHowMany] = useState('15');
  const [busy, setBusy] = useState(false);
  const [written, setWritten] = useState(0);
  const [wanted, setWanted] = useState(0);
  const [waitLeft, setWaitLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<{ paperId: string; reason: string } | null>(null);

  const group = home.data?.groups.find((g) => String(g.class_level) === cls && g.subject_id === subject);
  const name = courseId ? (course.data?.course.name ?? 'Course') : group ? groupName(group.class_level, group.subject, s.levels) : 'Group';
  const back = courseId ? coursePath(courseId) : cls && subject ? groupPath(Number(cls), subject) : '/t/make';
  useTitle('Let AI write a test');

  const n = Number(howMany.trim());
  const countOk = Number.isInteger(n) && n >= 1 && n <= 1000;
  const ready = request.trim().length >= 5 && countOk;
  const credit = home.data?.credit;
  const price = credit && countOk ? n * credit.question_paise : null;
  const affordable = credit && credit.question_paise > 0 ? Math.floor(credit.free_paise / credit.question_paise) : null;
  const short = price != null && credit != null && credit.free_paise < price;

  /** One call to the writer, waiting out AI's limit for the minute when it says so. */
  async function ask(body: Record<string, unknown>) {
    for (let waits = 0; ; waits++) {
      try {
        return await api.post<{ paper: { id: string }; total: number }>('/teacher/papers/chat', body, { timeoutMs: 120_000 });
      } catch (e) {
        if (!isApiError(e) || e.code !== 'ai_busy' || waits >= 8) throw e;
        const secs = Math.min(60, Math.max(4, Number(/(\d+) second/.exec(e.message)?.[1] ?? 20)));
        for (let left = secs; left > 0; left--) {
          setWaitLeft(left);
          await wait(1000);
        }
        setWaitLeft(0);
      }
    }
  }

  async function write(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setWritten(0);
    setWanted(n);
    let paperId: string | null = null;
    let done = 0;
    let stopped: string | null = null;
    try {
      for (let calls = 0; done < n && calls < n + 5; calls++) {
        const left = n - done;
        const r = await ask({
          ...(courseId ? { course_id: courseId } : { class_level: Number(cls), subject_id: subject }),
          request: request.trim(),
          count: Math.min(left, 20),
          ...(paperId ? { paper_id: paperId } : {}),
        });
        paperId = r.paper.id;
        done = r.total;
        setWritten(done);
      }
    } catch (err) {
      stopped = messageOf(err);
    }
    setBusy(false);
    if (!paperId) return setError(stopped);
    if (stopped) return setPartial({ paperId, reason: stopped });
    navigate(`/t/papers/${paperId}`, { replace: true });
  }

  return (
    <Page className="max-w-3xl">
      <PageHead back={{ to: back, label: name }} title="Describe your test" lead={`AI writes the questions for ${name}. You check them before the test goes out.`} />
      <Card className="p-4 desk:p-5">
        <form noValidate onSubmit={write} className="flex flex-col gap-4">
          <Field id="request" label="What should the test cover?" hint="For example: easy and medium questions on fractions and decimals, chapter 2.">
            <Textarea id="request" rows={5} maxLength={1500} value={request} aria-describedby="request-hint" onChange={(e) => setRequest(e.target.value)} />
          </Field>
          <Field id="count" label="How many questions" className="w-40">
            <Input id="count" inputMode="numeric" value={howMany} onChange={(e) => setHowMany(e.target.value.replace(/\D/g, ''))} />
          </Field>
          {credit && price != null && (
            <p className="text-sm">
              {count(n, 'question')} cost <span className="font-semibold tabular-nums">{inr(price)}</span>.{' '}
              <span className="text-muted-foreground">
                {short ? `Your AI credit is ${inr(credit.free_paise)}, which pays for ${count(affordable ?? 0, 'question')}.` : `You have ${inr(credit.free_paise - price)} left after it.`}
              </span>
            </p>
          )}
          {error && <Notice>{error}</Notice>}
          {busy && (
            <Notice tone="info">
              {waitLeft > 0
                ? `AI has used its limit for this minute. Carrying on in ${waitLeft} s.`
                : wanted > 20
                  ? `Writing the questions: ${written} of ${wanted} done.`
                  : 'AI is writing the questions. This takes a few seconds.'}
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="lg" busy={busy} disabled={!ready || (short && !affordable)}>
              <Icon name="sparkles-line" className="size-4" />
              {busy ? 'Writing the questions…' : 'Write the questions'}
            </Button>
            {short && !!affordable && !busy && (
              <Button variant="outline" size="lg" onClick={() => setHowMany(String(affordable))}>
                Write {count(affordable, 'question')} only · {inr(affordable * credit!.question_paise)}
              </Button>
            )}
            {!ready && !busy && <span className="text-[0.875rem] text-muted-foreground">{request.trim().length < 5 ? 'Say what the test should cover.' : 'Type how many questions, from 1 to 1,000.'}</span>}
          </div>
        </form>
      </Card>
      {partial && (
        <Notice
          tone="warning"
          action={
            <Button size="sm" onClick={() => navigate(`/t/papers/${partial.paperId}`, { replace: true })}>
              Use these {written}
            </Button>
          }
        >
          Only {count(written, 'question')} written. You asked for {wanted}. {partial.reason}
        </Notice>
      )}
    </Page>
  );
}
