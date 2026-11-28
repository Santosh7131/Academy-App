// A student's tuitions, and asking to join one (app/lib/features/student/join_screen.dart): with a tuition's code, or a group's or
// course's link (pasted here, or the link that opened the app). A student in no tuition yet can only do this; a tutor lets them
// in, and the page checks every 20 seconds so Home opens by itself when they do.
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@/components/icon';
import { Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { messageOf } from '@/lib/api';
import { className } from '@/lib/format';
import { session, useSession, type JoinReply } from '@/lib/session';
import { BarePage } from '../setup';

const sentOf = (r: JoinReply) =>
  !r.asked
    ? `Asked ${r.tuition.name}. You will see their tests here once they let you in.`
    : r.status === 'active'
      ? `Asked to join ${r.asked.label}. You will see it once your tutor lets you in.`
      : `Asked to join ${r.asked.label} at ${r.tuition.name}. You will see their tests here once they let you in.`;

function JoinBody() {
  const s = useSession();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const waiting = s.needsTuition;

  // While waiting to be let in, look now and then: Home opens by itself once a tutor says yes.
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void session.refresh(), 20_000);
    return () => clearInterval(id);
  }, [waiting]);

  async function ask(value: string, fromLink = false) {
    if (busy) return;
    if (!value.trim()) return setError('Paste the link, or type the code, your tutor gave you.');
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const r = await session.join(value);
      if (fromLink) session.holdJoin(null);
      setSent(sentOf(r));
      setCode('');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(code);
  };

  return (
    <>
      {s.pendingJoin && (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground">
              <Icon name="link-line" />
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold">You opened a join link</h2>
              <p className="text-sm text-muted-foreground">Ask to join with it, and your tutor lets you in.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button busy={busy} onClick={() => void ask(s.pendingJoin!, true)}>
              Ask to join
            </Button>
            <Button variant="ghost" onClick={() => session.holdJoin(null)}>
              Not now
            </Button>
          </div>
        </Card>
      )}
      {s.tuitions.length > 0 && (
        <section aria-labelledby="mine" className="flex flex-col gap-3">
          <h2 id="mine" className="text-[0.875rem] font-medium">
            Your tuitions
          </h2>
          <Card>
            <ul>
              {s.tuitions.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block truncate font-[550]">{t.name}</span>
                    <span className="block text-[0.875rem] text-muted-foreground">
                      {t.status === 'pending' ? 'Waiting for the tutor to let you in' : t.class_level ? className(t.class_level, t.levels) : 'In courses'}
                    </span>
                  </span>
                  {t.status === 'pending' ? (
                    <Badge tone="warning">Waiting</Badge>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        session.chooseTuition(t.id);
                        navigate('/s');
                      }}
                    >
                      Open
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field id="code" label={s.tuitions.length ? 'Join another tuition' : 'Code or link'} hint="Your tutor can share a link, or a code like KR7-4MQ.">
          <Input
            id="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="KR7-4MQ, or paste a link"
            aria-describedby="code-hint"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
          />
        </Field>
        {error && <Notice>{error}</Notice>}
        {sent && <Notice tone="success">{sent}</Notice>}
        <Button type="submit" busy={busy} className="w-fit">
          {busy ? 'Asking…' : 'Ask to join'}
        </Button>
      </form>
    </>
  );
}

/** For a student in no tuition yet: the page on its own, with a way to log out. */
export function JoinFirstPage() {
  useTitle('Join a tuition');
  return (
    <BarePage>
      <div>
        <h1 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">Join a tuition</h1>
        <p className="mt-1.5 text-muted-foreground">Ask with the code or link your tutor gave you. They let you in.</p>
      </div>
      <JoinBody />
    </BarePage>
  );
}

/** For a student already in a tuition: inside the app's frame. */
export function JoinPage() {
  useTitle('Join a tuition');
  return (
    <Page className="max-w-2xl">
      <PageHead title="Join a tuition" lead="Ask with the code or link your tutor gave you. They let you in." />
      <JoinBody />
    </Page>
  );
}
