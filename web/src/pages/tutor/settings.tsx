// The tutor's Settings: the tuition's name and theirs, the plan and AI credit, students joining (the join code, opening and closing
// joining), the tutors, the subjects, light or dark, the password, the dev seed's sample data, logging out, and deleting the
// tuition (its owner only, on a page of its own). The phone app's SettingsScreen and DeleteTuitionScreen
// (app/lib/features/teacher/settings_screen.dart, delete_tuition_screen.dart).
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Avatar, Badge, Card, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input, PasswordInput, Segmented } from '@/components/ui/field';
import { LogOutButton, PasswordForm, Saved, Section, ThemeField } from '@/components/account';
import { GoogleAgain } from '@/components/google';
import { ConfirmDialog, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/fees';
import { count, dayOf, inr, longDate } from '@/lib/format';
import { session, useSession } from '@/lib/session';
import { planTitle, usePlan, useRefreshTeacher, useTeacherHome, useTuitionInfo, type PlanPage } from '@/lib/teacher';

type Settings = {
  tuition_name: string;
  tuition: { id: string; name: string; role: string };
  me: { id: string; display_name: string; username: string };
  /** What the dev seed made in this tuition. The live database has none, and then the section is not shown. */
  sample: Record<'users' | 'questions' | 'tests' | 'papers', number | string>;
};

type Tutor = { id: string; display_name: string; username: string; active: boolean; owner: boolean };

type SubjectRow = { id: string; name: string; is_default: boolean; standard: boolean; students: number | string };

/** GET /teacher/credit, the parts the delete page reads: the credit left and the top-ups still waiting to be checked. */
type CreditNow = { credit?: { balance_paise: number }; waiting?: { amount_paise: number }[] };

function useTeacherGet<T>(key: string, path: string, enabled = true) {
  const { tuitionId } = useSession();
  return useQuery({
    queryKey: ['teacher', tuitionId, key],
    queryFn: ({ signal }) => api.get<T>(path, { signal }),
    enabled: !!tuitionId && enabled,
  });
}

const sum = (rows: { amount_paise: number }[] | undefined) => (rows ?? []).reduce((n, r) => n + (Number(r.amount_paise) || 0), 0);

/** A row that opens another page. */
function LinkRow({ to, icon, title, meta }: { to: string; icon?: IconName; title: string; meta?: ReactNode }) {
  return (
    <Link to={to} className="flex items-center gap-3 border-t border-border px-4 py-3 no-underline first:border-t-0 hover:bg-accent">
      {icon && <Icon name={icon} className="size-[1.125rem] shrink-0 text-muted-foreground" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium text-foreground">{title}</span>
        {meta && <span className="truncate text-[0.875rem] text-muted-foreground">{meta}</span>}
      </span>
      <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export function SettingsPage() {
  useTitle('Settings');
  const s = useSession();
  const settings = useTeacherGet<Settings>('settings', '/teacher/settings');
  const owner = s.tuition?.role === 'owner';
  const d = settings.data;
  const hasSample = !!d && Object.values(d.sample).some((n) => Number(n) > 0);

  return (
    <Page className="max-w-5xl">
      <PageHead title="Settings" lead={s.tuition?.name} />
      {settings.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <div className="flex flex-col">
          <NamesSection d={d} />
          <PlanSection />
          <JoiningSection owner={owner} />
          <TutorsSection />
          <SubjectsSection />
          <Section title="Appearance" lead="Light or dark, in this browser. Automatic follows this device's setting.">
            <ThemeField />
          </Section>
          <PasswordSection />
          {hasSample && <SampleSection d={d} />}
          <LogOutSection />
          {owner && (
            <Section title="Delete the tuition" lead="Its tests, results, papers, questions, groups, courses and files go for good.">
              <div>
                <Link to="/t/settings/delete" className={cn(buttonVariants({ variant: 'outline' }), 'text-destructive-text')}>
                  <Icon name="delete-line" />
                  Delete the tuition
                </Link>
              </div>
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- the names

function NamesSection({ d }: { d: Settings }) {
  const refresh = useRefreshTeacher();
  const [tuition, setTuition] = useState(d.tuition_name);
  const [name, setName] = useState(d.me.display_name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const changed = tuition.trim() !== d.tuition_name || name.trim() !== d.me.display_name;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!tuition.trim() || !name.trim()) return setError('Type both names.');
    setBusy(true);
    setError(null);
    try {
      await api.patch('/teacher/settings', { tuition_name: tuition.trim(), display_name: name.trim() });
      // The sidebar shows both names: the session reads them again.
      await Promise.all([session.refresh(), refresh()]);
      setSaved(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Tuition" lead="The names your students see.">
      <Card className="p-4 desk:p-5">
        <form onSubmit={save} className="flex flex-col gap-4">
          <div className="grid gap-4 desk:grid-cols-2">
            <Field id="tuition-name" label="Tuition name">
              <Input
                id="tuition-name"
                value={tuition}
                maxLength={60}
                autoComplete="organization"
                onChange={(e) => {
                  setTuition(e.target.value);
                  setSaved(false);
                }}
              />
            </Field>
            <Field id="your-name" label="Your name">
              <Input
                id="your-name"
                value={name}
                maxLength={60}
                autoComplete="name"
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
              />
            </Field>
          </div>
          {error && <Notice>{error}</Notice>}
          <div className="flex items-center gap-3">
            <Button type="submit" busy={busy} disabled={!changed}>
              Save names
            </Button>
            {saved && !changed && <Saved />}
          </div>
        </form>
      </Card>
    </Section>
  );
}

// ---------------------------------------------------------------- plan and AI

/** "Basic · runs until Thu 24 Dec 2026", "Free". */
export function planLine(p: PlanPage): string {
  const name = planTitle(p.plan.name);
  if (p.plan.name === 'free') return name;
  if (p.plan.lapsed) return `${name} · ended`;
  return p.plan.last_day ? `${name} · runs until ${longDate(dayOf(p.plan.last_day))}` : name;
}

function PlanSection() {
  const plan = usePlan();
  const home = useTeacherHome();
  const p = plan.data;
  const balance = p?.ai?.balance_paise ?? home.data?.credit?.balance_paise;
  return (
    <Section title="Plan and AI" lead="How many students and tutors the tuition can have, and the AI that reads papers and writes questions.">
      <Card>
        <LinkRow to="/t/plan" icon="sparkles-line" title="Plan" meta={p ? planLine(p) : 'Students, tutors and AI each month'} />
        <LinkRow to="/t/credit" icon="coin-line" title="AI credit" meta={balance == null ? 'For reading papers and writing questions' : `${inr(balance)} left`} />
      </Card>
    </Section>
  );
}

// ---------------------------------------------------------------- students joining

function JoiningSection({ owner }: { owner: boolean }) {
  const t = useTuitionInfo();
  const home = useTeacherHome();
  const refresh = useRefreshTeacher();
  // The choice just made, shown at once while it is saved; the server's answer replaces it.
  const [want, setWant] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const info = t.data;
  const open = want ?? info?.join_open ?? true;
  const pending = home.data?.pending_requests ?? 0;

  const setOpen = async (on: boolean) => {
    setWant(on);
    setError(null);
    try {
      await api.patch('/teacher/tuition', { join_open: on });
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setWant(null);
    }
  };

  const newCode = async () => {
    setCodeBusy(true);
    setCodeError(null);
    try {
      await api.post('/teacher/tuition/join-code');
      await refresh();
      setAsking(false);
      setCopied(false);
    } catch (e) {
      setCodeError(messageOf(e));
    } finally {
      setCodeBusy(false);
    }
  };

  return (
    <Section title="Students joining" lead="Students make their own account, then ask to join with your code or a link. You let them in.">
      <Card>
        {t.isPending ? (
          <LoadingRows rows={2} />
        ) : !info ? (
          <ErrorState error={t.error} onRetry={() => void t.refetch()} />
        ) : (
          <>
            <div className="flex flex-col gap-4 px-4 py-4 desk:flex-row desk:items-center desk:justify-between">
              <div className="flex flex-col gap-0.5">
                <span className="text-[0.875rem] text-muted-foreground">Join code</span>
                <span className={cn('text-2xl font-semibold tracking-[0.18em] tabular-nums', !open && 'text-muted-foreground line-through')}>{info.join_code_shown}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void copyText(info.join_code_shown).then(setCopied)}>
                  <Icon name={copied ? 'check-line' : 'copy-line'} />
                  {copied ? 'Copied' : 'Copy code'}
                </Button>
                {owner && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCodeError(null);
                      setAsking(true);
                    }}
                  >
                    <Icon name="refresh-1-line" />
                    New code
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-3 border-t border-border px-4 py-4 desk:flex-row desk:items-center desk:justify-between">
              <span className="flex flex-col">
                <span className="font-medium">Joining</span>
                <span className="text-[0.875rem] text-muted-foreground">
                  {open ? 'Students can ask to join.' : 'Nobody can ask to join now. Students already in stay in.'}
                </span>
              </span>
              <Segmented
                name="joining"
                label="Joining"
                value={open ? 'open' : 'closed'}
                options={[
                  { value: 'open', label: 'Open' },
                  { value: 'closed', label: 'Closed' },
                ]}
                onChange={(v) => void setOpen(v === 'open')}
                disabled={want !== null}
              />
            </div>
            {error && (
              <div className="border-t border-border px-4 py-3">
                <Notice>{error}</Notice>
              </div>
            )}
            <LinkRow to="/t/requests" icon="user-add-line" title="Join requests" meta={pending ? `${pending} waiting` : 'None waiting'} />
            <LinkRow to="/t/invite" icon="link-line" title="Invite students" meta="The message to send, and a link for each group and course" />
          </>
        )}
      </Card>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Make a new join code?"
        confirm="New code"
        busy={codeBusy}
        error={codeError}
        onConfirm={() => void newCode()}
      >
        <p>The old code stops working. Students who are already in stay in, and the links for groups and courses keep working.</p>
      </ConfirmDialog>
    </Section>
  );
}

// ---------------------------------------------------------------- tutors

function TutorsSection() {
  const q = useTeacherGet<{ tutors: Tutor[]; me: string }>('tutors', '/teacher/tutors');
  const plan = usePlan();
  const refresh = useRefreshTeacher();
  const [toggling, setToggling] = useState<Tutor | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tutors = q.data?.tutors ?? [];
  // The plan sets how many tutors there can be: with no room left, adding one would only be refused.
  const p = plan.data;
  const room = p?.plans.find((o) => o.name === p.plan.name)?.tutors;
  const full = !!p && room != null && p.used != null && p.used.tutors >= room;

  const toggle = async () => {
    if (!toggling) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/teacher/tutors/${toggling.id}/active`, { active: !toggling.active });
      setNotice(toggling.active ? `${toggling.display_name} is turned off.` : `${toggling.display_name} is turned on.`);
      setToggling(null);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Tutors" lead="Everyone who teaches here. Each logs in with their own username and password, and sees every group and student.">
      {notice && <Notice tone="success">{notice}</Notice>}
      <Card>
        {q.isPending ? (
          <LoadingRows rows={2} />
        ) : !q.data ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          tutors.map((t) => (
            <div key={t.id} className="flex items-center gap-3 border-t border-border px-4 py-3 first:border-t-0">
              <Avatar name={t.display_name} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  {t.display_name}
                  {t.id === q.data.me && <span className="font-normal text-muted-foreground">(you)</span>}
                  {t.owner && <Badge>Owner</Badge>}
                  {!t.active && <Badge tone="warning">Turned off</Badge>}
                </span>
                <span className="truncate text-[0.875rem] text-muted-foreground">{t.username}</span>
              </span>
              {/* Nobody turns off their own login, and the owner's cannot be turned off. */}
              {t.id !== q.data.me && !t.owner && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setError(null);
                    setToggling(t);
                  }}
                >
                  {t.active ? 'Turn off' : 'Turn on'}
                </Button>
              )}
            </div>
          ))
        )}
      </Card>
      {full && p && room != null && (
        <p className="text-[0.875rem] text-muted-foreground">
          Your {planTitle(p.plan.name)} plan has room for {count(room, 'tutor')}, and it is full.{' '}
          <Link to="/t/plan" className="font-medium text-foreground underline underline-offset-2">
            A bigger plan
          </Link>{' '}
          has room for more.
        </p>
      )}
      <div>
        <Button variant="outline" disabled={full} onClick={() => setAdding(true)}>
          <Icon name="user-add-line" />
          Add a tutor
        </Button>
      </div>
      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(o) => !o && setToggling(null)}
        title={toggling?.active ? `Turn off ${toggling.display_name}?` : `Turn on ${toggling?.display_name ?? ''}?`}
        confirm={toggling?.active ? 'Turn off' : 'Turn on'}
        destructive={!!toggling?.active}
        busy={busy}
        error={error}
        onConfirm={() => void toggle()}
      >
        <p>
          {toggling?.active
            ? 'They cannot open this tuition until you turn them on again. If it is the only tuition they teach in, they are logged out.'
            : 'They can open this tuition again.'}
        </p>
      </ConfirmDialog>
      <AddTutorDialog
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(who) => {
          setAdding(false);
          setNotice(`${who} is added. Give them the username and the password.`);
          void refresh();
        }}
      />
    </Section>
  );
}

function AddTutorDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (name: string) => void }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName('');
    setUsername('');
    setPassword('');
    setError(null);
  }, [open]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const user = username.trim().toLowerCase();
    const problem = !name.trim()
      ? 'Type their name.'
      : !/^[a-z0-9._]{3,24}$/.test(user)
        ? 'Usernames use 3–24 lowercase letters, numbers, dots or underscores.'
        : password.length < 8
          ? 'The password needs 8 or more characters.'
          : null;
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api.post('/teacher/tutors', { display_name: name.trim(), username: user, password });
      onAdded(name.trim());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add a tutor" description="They log in with this username and password, and see every group and student.">
        <form onSubmit={add} className="flex flex-col gap-4">
          <Field id="tutor-name" label="Name">
            <Input id="tutor-name" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="tutor-username" label="Username" hint="3–24 lowercase letters, numbers, dots or underscores.">
            <Input
              id="tutor-username"
              aria-describedby="tutor-username-hint"
              value={username}
              maxLength={24}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <Field id="tutor-password" label="Password" hint="8 or more characters. Give it to them yourself; they can change it later.">
            <PasswordInput id="tutor-password" aria-describedby="tutor-password-hint" value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Add tutor
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- subjects

function SubjectsSection() {
  const q = useTeacherGet<{ subjects: SubjectRow[] }>('subject-rows', '/teacher/subjects');
  const refresh = useRefreshTeacher();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<SubjectRow | null>(null);
  const [removing, setRemoving] = useState<SubjectRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rows = q.data?.subjects ?? [];

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    setError(null);
    try {
      await api.del(`/teacher/subjects/${removing.id}`);
      setNotice(`${removing.name} is removed.`);
      setRemoving(null);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Subjects" lead="What the tuition teaches. Each group, test and question belongs to a subject.">
      {notice && <Notice tone="success">{notice}</Notice>}
      <Card>
        {q.isPending ? (
          <LoadingRows rows={3} />
        ) : !q.data ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          rows.map((sj) => (
            <div key={sj.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 first:border-t-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{sj.name}</span>
                <span className="text-[0.875rem] text-muted-foreground">{count(Number(sj.students) || 0, 'student')}</span>
              </span>
              <Menu>
                <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`More for ${sj.name}`} />}>
                  <Icon name="more-2-line" />
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem onClick={() => setRenaming(sj)}>
                    <Icon name="edit-line" className="size-4" />
                    Rename
                  </MenuItem>
                  {/* The tuition's main subject is renamed, never removed. */}
                  {!sj.is_default && (
                    <MenuItem
                      className="text-destructive-text"
                      onClick={() => {
                        setError(null);
                        setRemoving(sj);
                      }}
                    >
                      <Icon name="delete-line" className="size-4" />
                      Remove
                    </MenuItem>
                  )}
                </MenuContent>
              </Menu>
            </div>
          ))
        )}
      </Card>
      <div>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Icon name="add-line" />
          Add a subject
        </Button>
      </div>
      <AddSubjectDialog
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(name) => {
          setAdding(false);
          setNotice(`${name} is added.`);
          void refresh();
        }}
      />
      <RenameSubjectDialog
        row={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={(name) => {
          setRenaming(null);
          setNotice(`Renamed to ${name}.`);
          void refresh();
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? ''}?`}
        confirm="Remove"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void remove()}
      >
        <p>Students who take it are taken out of its groups. A subject that already has tests, papers, questions or Library files cannot be removed.</p>
      </ConfirmDialog>
    </Section>
  );
}

/** Adds a subject: one of the standard subjects the tuition does not teach yet, or one it names itself. */
function AddSubjectDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (name: string) => void }) {
  const catalogue = useTeacherGet<{ subjects: { id: string; name: string }[] }>('subject-catalogue', '/teacher/subject-catalogue', open);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName('');
    setError(null);
  }, [open]);

  const add = async (subject: string) => {
    if (!subject.trim()) return setError('Type the name of the subject.');
    setBusy(subject);
    setError(null);
    try {
      const r = await api.post<{ subject: { name: string } }>('/teacher/subjects', { name: subject.trim() });
      onAdded(r.subject.name);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };
  const standard = catalogue.data?.subjects ?? [];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add a subject">
        {standard.length > 0 && (
          <div className="mb-4 flex flex-col gap-2">
            <span className="text-[0.875rem] font-medium">Pick one</span>
            <div className="flex flex-wrap gap-2">
              {standard.map((sj) => (
                <Button key={sj.id} variant="outline" size="sm" busy={busy === sj.name} disabled={!!busy} onClick={() => void add(sj.name)}>
                  {sj.name}
                </Button>
              ))}
            </div>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add(name);
          }}
          className="flex flex-col gap-4"
        >
          <Field id="subject-name" label={standard.length ? 'Or another subject' : 'Subject'}>
            <Input id="subject-name" value={name} maxLength={40} placeholder="Subject name, e.g. Accountancy" onChange={(e) => setName(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={!!busy && busy === name} disabled={!!busy}>
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenameSubjectDialog({ row, onClose, onRenamed }: { row: SubjectRow | null; onClose: () => void; onRenamed: (name: string) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!row) return;
    setName(row.name);
    setError(null);
  }, [row]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!row) return;
    if (!name.trim()) return setError('Type the new name.');
    setBusy(true);
    setError(null);
    try {
      const r = await api.patch<{ subject: { name: string } }>(`/teacher/subjects/${row.id}`, { name: name.trim() });
      onRenamed(r.subject?.name ?? name.trim());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Rename ${row?.name ?? ''}`} description="Its groups, tests and questions keep it under the new name.">
        <form onSubmit={save} className="flex flex-col gap-4">
          <Field id="subject-rename" label="Subject name">
            <Input id="subject-rename" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Rename
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- password, sample data, logging out

function PasswordSection() {
  const s = useSession();
  return (
    <Section title="Password" lead="Changing it logs you out everywhere else.">
      {s.signedInWith === 'google' ? (
        <p className="text-sm text-muted-foreground">You log in with Google, so there is no password to change.</p>
      ) : (
        <Card className="p-4 desk:p-5">
          <PasswordForm />
        </Card>
      )}
    </Section>
  );
}

function SampleSection({ d }: { d: Settings }) {
  const refresh = useRefreshTeacher();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const facts: [string, number | string][] = [
    ['Sample students', d.sample.users],
    ['Sample questions', d.sample.questions],
    ['Sample tests', d.sample.tests],
    ['Sample papers', d.sample.papers],
  ];

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.del('/teacher/sample-data');
      setAsking(false);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Sample data" lead="Made-up students, questions and tests to try the app with. Only the test server has them.">
      <Card>
        <dl>
          {facts.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 first:border-t-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{Number(v) || 0}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <div>
        <Button
          variant="outline"
          className="text-destructive-text"
          onClick={() => {
            setError(null);
            setAsking(true);
          }}
        >
          <Icon name="delete-line" />
          Delete all sample data
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Delete all sample data?"
        confirm="Delete"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void remove()}
      >
        <p>The sample students, their results, the sample questions and the sample tests are removed. Your own students, questions and tests are kept. This cannot be undone.</p>
      </ConfirmDialog>
    </Section>
  );
}

function LogOutSection() {
  return (
    <Section title="Log out" lead="Of AnyTutor in this browser.">
      <LogOutButton />
    </Section>
  );
}

// ---------------------------------------------------------------- deleting the tuition

/** One thing deleting the tuition does, with its icon. */
function Goes({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Icon name={icon} className="mt-0.5 size-[1.125rem] shrink-0 text-muted-foreground" />
      <span>{children}</span>
    </li>
  );
}

/**
 * Deleting the tuition, for its owner: what goes, what is lost, and their password to say so, or for a login made with Google the
 * same Google account chosen again (POST /teacher/tuition/delete). The server refuses while a plan payment waits to be checked, so
 * the button waits too. Students keep their accounts; tutors who teach nowhere else lose theirs, the owner too.
 */
export function DeleteTuitionPage() {
  useTitle('Delete the tuition');
  const s = useSession();
  const navigate = useNavigate();
  const owner = s.tuition?.role === 'owner';
  const credit = useTeacherGet<CreditNow>('credit', '/teacher/credit', owner);
  const plan = usePlan();
  const [password, setPassword] = useState('');
  // Google's answer once the owner has chosen their Google account again. Choosing it does not delete anything: the button does.
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const balance = credit.data?.credit?.balance_paise;
  const waiting = sum(credit.data?.waiting);
  const p = plan.data?.plan;
  const lastDay = p && (p.name === 'basic' || p.name === 'pro') && !p.lapsed ? p.last_day : null;
  const planWaiting = sum(plan.data?.waiting);
  const google = s.signedInWith === 'google';
  const ready = (google ? !!token : !!password) && !busy && planWaiting === 0;

  const remove = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ account_deleted?: boolean }>('/teacher/tuition/delete', google ? { id_token: token } : { secret: password });
      // With the login gone there is nothing to log out of; a tutor who teaches elsewhere carries on there.
      if (r.account_deleted) session.drop();
      else {
        await session.refresh();
        navigate('/t', { replace: true });
      }
    } catch (e) {
      setError(messageOf(e));
      // After a refusal the Google account is chosen again: it may have been another one, or its answer too old.
      setToken(null);
      setBusy(false);
    }
  };

  return (
    <Page className="max-w-2xl">
      <PageHead title="Delete the tuition" back={{ to: '/t/settings', label: 'Settings' }} />
      {!owner ? (
        <Notice tone="neutral">Only the owner of the tuition can delete it.</Notice>
      ) : (
        <>
          <Card className="flex flex-col gap-4 p-5">
            <p className="font-semibold">This deletes {s.tuition?.name} for good. It cannot be undone.</p>
            <ul className="flex flex-col gap-3.5 text-sm leading-relaxed">
              <Goes icon="delete-line">Every test and your students' results, the papers, the questions, the groups, the courses and the Library files.</Goes>
              <Goes icon="group-line">
                Tutors who teach only here lose their logins. Students keep theirs: they can join another tuition, or delete their account themselves.
              </Goes>
              <Goes icon="user-3-line">Your own login goes too, unless you also teach in another tuition.</Goes>
              <Goes icon="coin-line">
                {balance == null ? 'Any AI credit left is lost.' : balance > 0 ? `The AI credit left, ${inr(balance)}, is lost.` : 'There is no AI credit left to lose.'}
              </Goes>
              {lastDay && p && (
                <Goes icon="calendar-line">
                  Your {planTitle(p.name)} plan ends with it, though it runs until {longDate(dayOf(lastDay))}.
                </Goes>
              )}
            </ul>
            {planWaiting > 0 && (
              <Notice tone="warning">
                {inr(planWaiting)} you paid for a plan is still waiting to be checked. The tuition can be deleted once it has been checked.
              </Notice>
            )}
            {waiting > 0 && (
              <Notice tone="warning">
                {inr(waiting)} you paid for AI credit is still waiting to be checked. Delete the tuition only after it is added: once the tuition is
                deleted, there is nothing to add it to.
              </Notice>
            )}
          </Card>
          <Card className="p-5">
            {google ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm font-medium">Choose your Google account again to delete it</p>
                {token ? (
                  <Notice tone="success">Google account chosen. Delete the tuition when you are ready.</Notice>
                ) : (
                  <GoogleAgain what="the tuition" onToken={(t) => (setToken(t), setError(null))} />
                )}
                {error && <Notice>{error}</Notice>}
                <div className="flex flex-wrap justify-end gap-2">
                  <Link to="/t/settings" className={buttonVariants({ variant: 'outline' })}>
                    Keep the tuition
                  </Link>
                  <Button variant="destructive" busy={busy} disabled={!ready} onClick={() => void remove()}>
                    <Icon name="delete-line" />
                    Delete the tuition
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={remove} className="flex flex-col gap-4">
                <Field id="delete-password" label="Type your password to delete it">
                  <PasswordInput id="delete-password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
                </Field>
                {error && <Notice>{error}</Notice>}
                <div className="flex flex-wrap justify-end gap-2">
                  <Link to="/t/settings" className={buttonVariants({ variant: 'outline' })}>
                    Keep the tuition
                  </Link>
                  <Button type="submit" variant="destructive" busy={busy} disabled={!ready}>
                    <Icon name="delete-line" />
                    Delete the tuition
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}
