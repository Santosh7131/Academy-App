// The person's own page, a tutor's and a student's: who is logged in, and how; a student's tuitions, with switching between them
// and joining another; a student's own password and deleting their account (a tutor's login goes with their tuition instead, from
// Settings); light or dark; logging out. The phone app's ProfileScreen and account cards
// (app/lib/features/student/profile_screen.dart, account_cards.dart).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { LogOutButton, PasswordForm, Section, ThemeField } from '@/components/account';
import { Icon } from '@/components/icon';
import { LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, PasswordInput } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { messageOf } from '@/lib/api';
import { className } from '@/lib/format';
import { showGoogleButton, useGoogleClientId } from '@/lib/google';
import { session, useSession } from '@/lib/session';
import { isDark } from '@/lib/theme';

function Fact({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3 first:border-t-0">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children}</dd>
    </div>
  );
}

export function ProfilePage() {
  useTitle('Profile');
  const s = useSession();
  const u = s.user;
  const teacher = s.isTeacher;
  const google = s.signedInWith === 'google';
  const kind = teacher ? 'Tutor' : s.classLevel != null ? className(s.classLevel, s.levels) : 'Student';

  return (
    <Page className="max-w-5xl">
      <PageHead title={u?.display_name ?? 'Profile'} lead={kind} />
      <div className="flex flex-col">
        <Section title="Your login" lead={teacher ? 'Your name, the tuition’s name and your password are in Settings.' : undefined}>
          <Card>
            <dl>
              <Fact k="Name">{u?.display_name}</Fact>
              <Fact k="Username">{u?.username}</Fact>
              {google && <Fact k="Logs in with">Google</Fact>}
              {teacher && <Fact k="Tuition">{s.tuition?.name ?? ''}</Fact>}
            </dl>
          </Card>
          {teacher && (
            <div>
              <Link to="/t/settings" className={buttonVariants({ variant: 'outline' })}>
                <Icon name="settings-3-line" />
                Settings
              </Link>
            </div>
          )}
        </Section>
        {!teacher && <TuitionsSection />}
        {!teacher && <AccountSection google={google} />}
        <Section title="Appearance" lead="Light or dark, in this browser. Automatic follows this device's setting.">
          <ThemeField />
        </Section>
        <Section title="Log out" lead="Of AnyTutor in this browser.">
          <LogOutButton />
        </Section>
      </div>
    </Page>
  );
}

/** A student's tuitions: the one showing now, the others to switch to, and any still waiting for the tutor. */
function TuitionsSection() {
  const s = useSession();
  const navigate = useNavigate();
  const row = 'flex w-full items-center gap-3 border-t border-border px-4 py-3 text-left first:border-t-0';
  return (
    <Section title="Tuitions" lead="The tuitions you are in. Pick one to see its tests, results and fees.">
      <Card>
        {s.tuitions.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">You are not in a tuition yet.</p>
        ) : (
          s.tuitions.map((t) => {
            const cls = t.class_level != null ? className(t.class_level, t.levels ?? []) : null;
            const name = (meta: ReactNode) => (
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{t.name}</span>
                {meta && <span className="text-[0.875rem] text-muted-foreground">{meta}</span>}
              </span>
            );
            if (t.status === 'pending') {
              return (
                <div key={t.id} className={row}>
                  {name('Waiting for the tutor to let you in')}
                  <Badge tone="warning">Waiting</Badge>
                </div>
              );
            }
            if (t.id === s.tuition?.id) {
              return (
                <div key={t.id} className={row}>
                  {name(cls)}
                  <Badge tone="success">Showing now</Badge>
                </div>
              );
            }
            return (
              <button
                key={t.id}
                type="button"
                className={`${row} cursor-pointer hover:bg-accent`}
                onClick={() => {
                  session.chooseTuition(t.id);
                  navigate('/s');
                }}
              >
                {name(cls)}
                <span className="text-[0.875rem] font-medium text-muted-foreground">Show</span>
                <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })
        )}
      </Card>
      <div>
        <Link to="/s/join" className={buttonVariants({ variant: 'outline' })}>
          <Icon name="add-line" />
          Join with a link or code
        </Link>
      </div>
    </Section>
  );
}

/** The student's own account: they made it, so they change its password and delete it themselves. */
function AccountSection({ google }: { google: boolean }) {
  const [step, setStep] = useState<'ask' | 'prove' | null>(null);
  return (
    <Section title="Your account" lead="You made it, so you change its password and delete it yourself.">
      {google ? (
        <p className="text-sm text-muted-foreground">You log in with Google, so there is no password to change.</p>
      ) : (
        <Card className="p-4 desk:p-5">
          <PasswordForm />
        </Card>
      )}
      <div>
        <Button variant="outline" className="text-destructive-text" onClick={() => setStep('ask')}>
          <Icon name="delete-line" />
          Delete my account
        </Button>
      </div>
      <ConfirmDialog open={step === 'ask'} onOpenChange={(o) => !o && setStep(null)} title="Delete your account?" confirm="Continue" destructive onConfirm={() => setStep('prove')}>
        <p>
          Your login, your places in your tuitions and all your results go for good. Any fee payments your tutors noted stay in their records under your
          name. This cannot be undone.
        </p>
      </ConfirmDialog>
      <ProveDialog open={step === 'prove'} google={google} onClose={() => setStep(null)} />
    </Section>
  );
}

/** The last step of deleting the account: the password, or choosing the Google account again for a login made with Google. */
function ProveDialog({ open, google, onClose }: { open: boolean; google: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setPassword('');
    setError(null);
    setBusy(false);
  }, [open]);

  // Signed out once it works: the app then shows the login page.
  const remove = async (proof: { secret: string } | { id_token: string }) => {
    setBusy(true);
    setError(null);
    try {
      await session.deleteAccount(proof);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={google ? 'Choose your Google account again' : 'Type your password'} description="To delete your account for good.">
        {google ? (
          <div className="flex flex-col gap-3">
            <GoogleAgain onToken={(t) => void remove({ id_token: t })} />
            {error && <Notice>{error}</Notice>}
            {busy && <p className="text-sm text-muted-foreground">Deleting…</p>}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!password) return setError('Type your password.');
              void remove({ secret: password });
            }}
            className="flex flex-col gap-4"
          >
            <Field id="delete-account-password" label="Password">
              <PasswordInput id="delete-account-password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {error && <Notice>{error}</Notice>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" busy={busy}>
                Delete my account
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Google's button once more, for a fresh token that says this is the same Google account. */
function GoogleAgain({ onToken }: { onToken: (token: string) => void }) {
  const config = useGoogleClientId();
  const clientId = config.data ?? null;
  const slot = useRef<HTMLDivElement>(null);
  const handler = useRef(onToken);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    handler.current = onToken;
  });
  useEffect(() => {
    const el = slot.current;
    if (!clientId || !el) return;
    let live = true;
    let stop: (() => void) | null = null;
    showGoogleButton(el, clientId, { dark: isDark(), text: 'continue_with', width: el.clientWidth }, (t) => handler.current(t)).then(
      (s) => (live ? (stop = s) : s()),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, [clientId]);

  if (config.isPending) return <LoadingRows rows={1} />;
  if (!clientId || failed) return <Notice tone="warning">Google can't be reached from here right now, so the account can't be deleted. Try again later.</Notice>;
  return <div ref={slot} className="flex min-h-11 w-full justify-center" />;
}
