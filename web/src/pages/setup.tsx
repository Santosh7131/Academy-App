// A new tutor's first steps (app/lib/features/teacher/setup_screen.dart, laid out as steps for the web): name the tuition, then say
// what it teaches, which makes it. The steps after that, the plan explained, inviting students and a first test, are on /t/welcome
// (pages/tutor/welcome.tsx). Also the bare page a student sees before they are in a tuition.
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { BrandMark, useTitle } from '@/components/page';
import { Card, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ordinal } from '@/lib/format';
import { session, type NewGroup } from '@/lib/session';

type Subject = { id: string; name: string };

/** A group the tuition starts with: Class 1 to 12 or a class it names, and a listed subject or one it names. */
type Draft = { cls: number | null; levelName: string | null; subjectId: string | null; subjectName: string };

const labelOf = (g: Draft) => `${g.levelName ?? ordinal(g.cls ?? 0)} ${g.subjectName}`;

const toBody = (g: Draft): NewGroup => ({
  ...(g.levelName ? { level_name: g.levelName } : { class_level: g.cls ?? undefined }),
  ...(g.subjectId ? { subject_id: g.subjectId } : { subject_name: g.subjectName }),
});

/** The plain page a tutor or student sees before they are in a tuition: the mark, a way out, and one column. */
export function BarePage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <div className="flex items-center justify-between gap-3 px-4 py-3 desk:px-8 desk:py-5">
        <span className="flex items-center gap-2.5 text-[1rem] font-[650] tracking-[-0.01em]">
          <BrandMark />
          AnyTutor
        </span>
        <Button variant="ghost" size="sm" onClick={() => void session.signOut()}>
          <Icon name="exit-line" className="size-4" />
          Log out
        </Button>
      </div>
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 pb-16 pt-4 desk:pt-10">{children}</main>
    </div>
  );
}

function AddGroup({ subjects, named, onAdd }: { subjects: Subject[]; named: string[]; onAdd: (g: Draft) => string | null }) {
  const [open, setOpen] = useState(false);
  const [cls, setCls] = useState('');
  const [otherClass, setOtherClass] = useState('');
  const [subject, setSubject] = useState('');
  const [otherSubject, setOtherSubject] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const draft = (): Draft | null => {
    const levelName = cls === 'other' ? otherClass.trim() : cls.startsWith('n:') ? cls.slice(2) : null;
    const number = /^\d+$/.test(cls) ? Number(cls) : null;
    if (!levelName && number === null) return null;
    if (subject === 'other') {
      const typed = otherSubject.trim();
      if (!typed) return null;
      // A name a listed subject already has is that subject.
      const known = subjects.find((s) => s.name.toLowerCase() === typed.toLowerCase());
      return { cls: number, levelName, subjectId: known?.id ?? null, subjectName: known?.name ?? typed };
    }
    const s = subjects.find((x) => x.id === subject);
    return s ? { cls: number, levelName, subjectId: s.id, subjectName: s.name } : null;
  };

  const reset = () => {
    setCls('');
    setOtherClass('');
    setSubject('');
    setOtherSubject('');
    setProblem(null);
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const g = draft();
    if (!g) return setProblem('Choose a class and a subject.');
    const refused = onAdd(g);
    if (refused) return setProblem(refused);
    setOpen(false);
    reset();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <Button variant="outline" onClick={() => setOpen(true)} className="w-fit">
        <Icon name="add-line" className="size-4" />
        Add a class and subject
      </Button>
      <DialogContent title="Add a class and subject" description="A group is one class learning one subject, like 10th Maths.">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="cls" label="Class">
            <Select id="cls" value={cls} onChange={(e) => (setCls(e.target.value), setProblem(null))}>
              <option value="" disabled>
                Choose a class
              </option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Class {i + 1}
                </option>
              ))}
              {named.map((n) => (
                <option key={n} value={`n:${n}`}>
                  {n}
                </option>
              ))}
              <option value="other">Another class…</option>
            </Select>
          </Field>
          {cls === 'other' && (
            <Field id="other-class" label="Name of the class" hint="Like LKG, or NEET 2027">
              <Input id="other-class" maxLength={30} autoFocus value={otherClass} aria-describedby="other-class-hint" onChange={(e) => (setOtherClass(e.target.value), setProblem(null))} />
            </Field>
          )}
          <Field id="subject" label="Subject">
            <Select id="subject" value={subject} onChange={(e) => (setSubject(e.target.value), setProblem(null))}>
              <option value="" disabled>
                Choose a subject
              </option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="other">Another subject…</option>
            </Select>
          </Field>
          {subject === 'other' && (
            <Field id="other-subject" label="Name of the subject" hint="Like Accountancy">
              <Input id="other-subject" maxLength={40} autoFocus value={otherSubject} aria-describedby="other-subject-hint" onChange={(e) => (setOtherSubject(e.target.value), setProblem(null))} />
            </Field>
          )}
          {problem && <Notice>{problem}</Notice>}
          <Button type="submit" className="mt-1">
            Add group
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- a new tutor's first steps

/** The steps a new tutor goes through. The first two are here (/setup); the tuition is made at the end of the second, and the rest
 * are on /t/welcome (pages/tutor/welcome.tsx), where they work after a reload because they read everything from the server. */
export const ONBOARDING_STEPS = ['Name your tuition', 'What you teach', 'Your plan', 'Invite students', 'Your first test'] as const;

/** Set once this page has made the tuition, so the route sends the tutor on to the next step instead of to Home. */
export const onboarding = { made: false };

/**
 * The page around each step: the steps down the side on a computer, with the ones done ticked, and on a phone a line saying
 * which step this is over a bar of all of them. Nothing moves.
 */
export function OnboardingLayout({ at, top, children }: { at: number; top?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="flex items-center justify-between gap-3 px-4 py-3 desk:px-8 desk:py-5">
        <span className="flex items-center gap-2.5 text-[1rem] font-[650] tracking-[-0.01em]">
          <BrandMark />
          AnyTutor
        </span>
        {top}
      </header>
      <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 pb-16 pt-2 desk:grid-cols-[14rem_minmax(0,1fr)] desk:gap-16 desk:pt-12">
        <nav aria-label="Setting up your tuition" className="flex flex-col gap-2">
          <p className="text-[0.875rem] font-medium text-muted-foreground desk:hidden">
            Step {at + 1} of {ONBOARDING_STEPS.length}
          </p>
          <div className="flex gap-1.5 desk:hidden" aria-hidden>
            {ONBOARDING_STEPS.map((label, i) => (
              <span key={label} className={cn('h-1 flex-1 rounded-full', i <= at ? 'bg-primary' : 'bg-track')} />
            ))}
          </div>
          <ol className="hidden flex-col gap-1 desk:flex">
            {ONBOARDING_STEPS.map((label, i) => (
              <li
                key={label}
                aria-current={i === at ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-md px-2.5 py-2 text-sm',
                  i === at ? 'bg-accent font-semibold text-foreground' : i < at ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums',
                    i < at ? 'border-primary bg-primary text-primary-foreground' : i === at ? 'border-foreground text-foreground' : 'border-input',
                  )}
                  aria-hidden
                >
                  {i < at ? <Icon name="check-line" className="size-3.5" /> : i + 1}
                </span>
                {label}
                {i < at && <span className="sr-only"> (done)</span>}
              </li>
            ))}
          </ol>
        </nav>
        <main id="main" tabIndex={-1} className="flex min-w-0 max-w-2xl flex-col gap-7 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}

/** A step's heading and the line under it. */
export function StepHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-[1.75rem] font-[650] leading-tight tracking-[-0.02em]">{title}</h1>
      {children && <p className="mt-2 max-w-prose text-[1rem] leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}

function LogOut() {
  return (
    <Button variant="ghost" size="sm" onClick={() => void session.signOut()}>
      <Icon name="exit-line" className="size-4" />
      Log out
    </Button>
  );
}

/** The first two steps: the tuition's name, then what it teaches; the second makes the tuition. */
export function SetupPage() {
  const subjects = useQuery({
    queryKey: ['standard-subjects'],
    queryFn: ({ signal }) => api.get<{ subjects: Subject[] }>('/auth/standard-subjects', { signal }),
    staleTime: Infinity,
  });
  const [step, setStep] = useState<0 | 1>(0);
  const [name, setName] = useState('');
  const [groups, setGroups] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Made, but not opened yet: trying again only opens it, so a dropped connection never makes a second tuition.
  const [made, setMade] = useState(false);
  useTitle(step === 0 ? 'Name your tuition' : 'What you teach');

  // Classes named here, in the order they were named: the tuition does not exist yet, so the server hears of them with it.
  const named = [...new Set(groups.map((g) => g.levelName).filter((n): n is string => !!n))];

  const add = (g: Draft): string | null => {
    const same = groups.some((x) => labelOf(x).toLowerCase() === labelOf(g).toLowerCase());
    if (same) return `${labelOf(g)} is already on the list.`;
    setGroups([...groups, g]);
    return null;
  };

  function next(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Type a name for your tuition.');
    setError(null);
    setStep(1);
  }

  async function create() {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (!made) {
      try {
        await session.createTuition(name, groups.map(toBody));
      } catch (err) {
        setError(messageOf(err));
        setBusy(false);
        return;
      }
      setMade(true);
      onboarding.made = true;
    }
    // Once the session knows the tuition, the route moves on to the next step by itself.
    await session.refresh();
    if (!session.get().tuitions.some((t) => t.status === 'active')) {
      setError('Your tuition is made, but it could not be opened just now. Check your internet connection, then try again.');
      setBusy(false);
    }
  }

  if (step === 0) {
    return (
      <OnboardingLayout at={0} top={<LogOut />}>
        <StepHead title="Name your tuition">This is the name your students see when they ask to join.</StepHead>
        <form noValidate onSubmit={next} className="flex flex-col gap-6">
          <Field id="tuition-name" label="Name of your tuition">
            <Input
              id="tuition-name"
              maxLength={60}
              placeholder="Priya Maths Classes"
              autoComplete="organization"
              autoFocus
              value={name}
              aria-invalid={!!error || undefined}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" size="lg" className="w-fit">
            Continue
            <Icon name="arrow-right-line" className="size-4" />
          </Button>
        </form>
      </OnboardingLayout>
    );
  }

  return (
    <OnboardingLayout at={1} top={<LogOut />}>
      <StepHead title="What do you teach?">
        Add each class and subject you teach, like 10th Maths. Each one becomes a group, and students ask to join it with a link or a code.
        You can add more later.
      </StepHead>
      <section aria-labelledby="teach" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="teach" className="text-[0.875rem] font-medium">
            Your groups
          </h2>
          {groups.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{groups.length}</span>}
        </div>
        {groups.length > 0 ? (
          <Card>
            <ul>
              {groups.map((g) => (
                <li key={labelOf(g)} className="flex items-center justify-between gap-3 border-b border-border py-2 pl-4 pr-2 last:border-b-0">
                  <span className="flex items-center gap-3 font-[550]">
                    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground" aria-hidden>
                      <Icon name="group-line" className="size-4" />
                    </span>
                    {labelOf(g)}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setGroups(groups.filter((x) => x !== g))} aria-label={`Remove ${labelOf(g)}`} disabled={made}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <p className="rounded-lg border border-dashed border-input px-4 py-5 text-sm text-muted-foreground">No groups yet. Add the first one, like 10th Maths.</p>
        )}
        {/* Without the list of subjects the tutor can still type one. */}
        {subjects.isError && <Notice tone="warning">{messageOf(subjects.error)}</Notice>}
        {!made && <AddGroup subjects={subjects.data?.subjects ?? []} named={named} onAdd={add} />}
      </section>
      {error && <Notice>{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        {!made && (
          <Button variant="outline" size="lg" onClick={() => (setStep(0), setError(null))}>
            <Icon name="arrow-left-line" className="size-4" />
            Back
          </Button>
        )}
        <Button size="lg" busy={busy} onClick={() => void create()}>
          {busy ? (made ? 'Opening your tuition…' : 'Creating your tuition…') : made ? 'Try again' : 'Create my tuition'}
        </Button>
      </div>
    </OnboardingLayout>
  );
}
