// Pieces the Settings and Profile pages share: a part of the page with its name on the left, "Saved", light or dark, the
// person's own password, and logging out.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, PasswordInput, Segmented } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/ui/overlays';
import { messageOf } from '@/lib/api';
import { session, useSession } from '@/lib/session';
import { theme, useTheme, type ThemeChoice } from '@/lib/theme';

/** One part of the page: its name and what it is for on the left (above, on a phone), its controls on the right. */
export function Section({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t border-border py-7 first:border-t-0 first:pt-1 desk:grid-cols-[14rem_minmax(0,1fr)] desk:gap-10">
      <div>
        <h2 id={id} className="text-[1rem] font-semibold tracking-tight">
          {title}
        </h2>
        {lead && <p className="mt-1 text-[0.875rem] leading-relaxed text-muted-foreground">{lead}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </section>
  );
}

/** "Saved", beside the button that saved it. */
export function Saved({ children = 'Saved' }: { children?: ReactNode }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-[0.875rem] text-muted-foreground">
      <Icon name="check-line" className="size-4 text-success-text" />
      {children}
    </span>
  );
}

/** Light, dark, or whatever the computer is set to: kept in this browser. Also on the Profile pages. */
export function ThemeField() {
  const t = useTheme();
  return (
    <Segmented<ThemeChoice>
      name="theme"
      label="Theme"
      value={t}
      options={[
        { value: 'system', label: 'Automatic' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]}
      onChange={(v) => theme.set(v)}
    />
  );
}

/** The person's own password: the current one, then the new one. Their other devices are logged out. Also on the Profile pages. */
export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const problem = !current ? 'Type your current password.' : next.length < 8 ? 'The new password needs 8 or more characters.' : null;
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await session.changePassword(current, next);
      setCurrent('');
      setNext('');
      setDone(true);
      onDone?.();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="grid gap-4 desk:grid-cols-2">
        <Field id="current-password" label="Current password">
          <PasswordInput
            id="current-password"
            value={current}
            autoComplete="current-password"
            onChange={(e) => {
              setCurrent(e.target.value);
              setDone(false);
            }}
          />
        </Field>
        <Field id="new-password" label="New password" hint="8 or more characters.">
          <PasswordInput
            id="new-password"
            aria-describedby="new-password-hint"
            value={next}
            autoComplete="new-password"
            onChange={(e) => {
              setNext(e.target.value);
              setDone(false);
            }}
          />
        </Field>
      </div>
      {error && <Notice>{error}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" busy={busy}>
          Change password
        </Button>
        {done && <Saved>Password changed. Your other devices are logged out.</Saved>}
      </div>
    </form>
  );
}

/** Logging out, after asking. Also on the Profile pages. */
export function LogOutButton() {
  const s = useSession();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <div>
        <Button variant="outline" onClick={() => setAsking(true)}>
          <Icon name="exit-line" />
          Log out
        </Button>
      </div>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Log out?" confirm="Log out" onConfirm={() => void session.signOut()}>
        <p>{s.signedInWith === 'google' ? 'You can log back in with Google.' : 'You will need your username and password to log back in.'}</p>
      </ConfirmDialog>
    </>
  );
}
