// Logging in and making an account, as in design/comps/web/signup.html: the form on the left, and on a computer a panel on the
// right that shows what AnyTutor does. One login for students and tutors alike (a username and a password).
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { GoogleSignIn } from '@/components/google';
import { BrandMark, useTitle } from '@/components/page';
import { Badge, Notice, Progress, Table } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/field';
import { isApiError, messageOf } from '@/lib/api';
import { session, useSession } from '@/lib/session';

export const textLink = 'font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground';

/** The website's legal pages, beside the app at the site's root. */
const legal = [
  { href: '/terms.html', label: 'Terms' },
  { href: '/privacy.html', label: 'Privacy' },
];

/** Three made-up tests, to show a tutor what Home looks like (it is a picture: screen readers skip it). */
const peek = [
  { title: 'Unit 1 quiz', cls: 'Spoken English, Batch 1', done: 6, of: 14 },
  { title: 'Practice Paper 2', cls: '10th Maths', done: 7, of: 12 },
  { title: 'Chapter 4 test', cls: '9th Science', done: 15, of: 18 },
];

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 desk:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col px-4 py-4 desk:px-8 desk:py-6">
        <a href="/" className="mb-auto flex w-fit items-center gap-2.5 text-[1rem] font-[650] tracking-[-0.01em] text-foreground no-underline">
          <BrandMark />
          AnyTutor
        </a>
        <main className="mx-auto my-8 flex w-full max-w-sm flex-col gap-6 desk:my-12">{children}</main>
        <nav aria-label="Legal" className="mt-auto flex gap-4 text-[0.875rem] text-muted-foreground">
          {legal.map((l) => (
            <a key={l.href} href={l.href} className="text-muted-foreground no-underline hover:underline">
              {l.label}
            </a>
          ))}
        </nav>
      </section>
      <aside aria-label="What AnyTutor does" className="hidden flex-col justify-center gap-6 border-l border-border bg-muted px-[clamp(2rem,5vw,5rem)] py-12 desk:flex">
        <h2 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">
          <span className="block">Photograph a question paper.</span> <span className="block">Hand out the test.</span>
        </h2>
        <div aria-hidden className="max-w-[38rem] overflow-hidden rounded-lg bg-card text-card-foreground shadow-lift">
          <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
            <strong className="text-sm font-semibold">Open now</strong>
            <Badge tone="success">3 tests</Badge>
          </div>
          <Table className="[&_td]:py-2.5">
            <thead>
              <tr>
                <th>Test</th>
                <th>Class</th>
                <th className="text-right!">Handed in</th>
              </tr>
            </thead>
            <tbody>
              {peek.map((t) => (
                <tr key={t.title}>
                  <td className="text-sm font-[550]">{t.title}</td>
                  <td className="text-muted-foreground">{t.cls}</td>
                  <td className="text-right">
                    <span className="inline-flex items-center justify-end gap-2.5 tabular-nums">
                      {t.done}/{t.of}
                      <Progress value={t.done / t.of} className="w-20" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </aside>
    </div>
  );
}

/** A failed call that never reached the server keeps the password, so trying again is one click. */
const reachedServer = (e: unknown) => !(isApiError(e) && (e.code === 'offline' || e.code === 'timeout'));

export function LoginPage() {
  useTitle('Log in');
  const s = useSession();
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<{ field?: 'username' | 'password'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!username.trim()) {
      setError({ field: 'username', message: 'Type your username.' });
      return userRef.current?.focus();
    }
    if (!secret) {
      setError({ field: 'password', message: 'Type your password.' });
      return passRef.current?.focus();
    }
    setBusy(true);
    setError(null);
    try {
      await session.login(username, secret);
    } catch (err) {
      setError({ message: messageOf(err) });
      if (reachedServer(err)) {
        setSecret('');
        passRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div>
        <h1 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">{s.pendingJoin ? 'You are invited' : 'Welcome back'}</h1>
        {s.pendingJoin && <p className="mt-1.5 text-muted-foreground">Log in, or make a student account, then ask to join.</p>}
      </div>
      <GoogleSignIn />
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field id="username" label="Username">
          <Input
            ref={userRef}
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            aria-invalid={error?.field === 'username' || undefined}
            onChange={(e) => {
              setUsername(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field id="password" label="Password">
          <PasswordInput
            ref={passRef}
            id="password"
            name="password"
            autoComplete="current-password"
            value={secret}
            aria-invalid={error?.field === 'password' || undefined}
            onChange={(e) => {
              setSecret(e.target.value);
              setError(null);
            }}
          />
        </Field>
        {error && <Notice>{error.message}</Notice>}
        <Button type="submit" size="lg" busy={busy} className="mt-1 w-full">
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <span>
          New tutor?{' '}
          <Link to="/signup" className={textLink}>
            Create your tuition
          </Link>
        </span>
        <span>
          A student?{' '}
          <Link to="/signup/student" className={textLink}>
            Make a student account
          </Link>
        </span>
      </div>
    </AuthLayout>
  );
}

type SignUpField = 'name' | 'username' | 'password';

export function SignUpPage({ role }: { role: 'teacher' | 'student' }) {
  const student = role === 'student';
  useTitle(student ? 'Make a student account' : 'Create your tutor account');
  const [form, setForm] = useState({ name: '', username: '', password: '' });
  const [error, setError] = useState<{ field?: SignUpField; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = { name: useRef<HTMLInputElement>(null), username: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };

  const check = (): { field: SignUpField; message: string } | null => {
    if (!form.name.trim()) return { field: 'name', message: 'Type your name.' };
    if (!/^[a-z0-9._]{3,24}$/.test(form.username.trim().toLowerCase())) {
      return { field: 'username', message: 'The username uses 3 to 24 lowercase letters, numbers, dots or underscores.' };
    }
    if (form.password.length < 8) return { field: 'password', message: 'The password needs 8 or more characters.' };
    return null;
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = check();
    if (problem) {
      setError(problem);
      return refs[problem.field].current?.focus();
    }
    setBusy(true);
    setError(null);
    try {
      await session.signUp(role, form);
    } catch (err) {
      const field: SignUpField | undefined = isApiError(err)
        ? ({ username_taken: 'username', invalid_username: 'username', weak_password: 'password' } as Record<string, SignUpField>)[err.code]
        : undefined;
      setError({ field, message: messageOf(err) });
      if (field) refs[field].current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const change = (k: SignUpField) => (e: ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setError(null);
  };

  return (
    <AuthLayout>
      <div>
        <h1 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">{student ? 'Make your student account' : 'Create your tutor account'}</h1>
        <p className="mt-1.5 text-muted-foreground">{student ? 'Then ask to join with the code or link your tutor shares.' : 'Free for up to 20 students.'}</p>
      </div>
      <GoogleSignIn role={role} text="signup_with" />
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field id="name" label="Your name">
          <Input
            ref={refs.name}
            id="name"
            name="name"
            autoComplete="name"
            maxLength={60}
            placeholder="Priya Sharma"
            value={form.name}
            aria-invalid={error?.field === 'name' || undefined}
            onChange={change('name')}
          />
        </Field>
        <Field id="username" label="Username">
          <Input
            ref={refs.username}
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={24}
            placeholder="priya"
            value={form.username}
            aria-invalid={error?.field === 'username' || undefined}
            onChange={change('username')}
          />
        </Field>
        <Field id="password" label="Password" hint="8 or more characters">
          <PasswordInput
            ref={refs.password}
            id="password"
            name="password"
            autoComplete="new-password"
            aria-describedby="password-hint"
            value={form.password}
            aria-invalid={error?.field === 'password' || undefined}
            onChange={change('password')}
          />
        </Field>
        {error && <Notice>{error.message}</Notice>}
        <Button type="submit" size="lg" busy={busy} className="mt-1 w-full">
          {busy ? 'Creating your account…' : 'Create account'}
        </Button>
      </form>
      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <span>
          Already have an account?{' '}
          <Link to="/login" className={textLink}>
            Log in
          </Link>
        </span>
        {student ? (
          <span>
            A tutor?{' '}
            <Link to="/signup" className={textLink}>
              Create your tuition
            </Link>
          </span>
        ) : (
          <span>
            A student?{' '}
            <Link to="/signup/student" className={textLink}>
              Make a student account
            </Link>
          </span>
        )}
      </div>
    </AuthLayout>
  );
}
