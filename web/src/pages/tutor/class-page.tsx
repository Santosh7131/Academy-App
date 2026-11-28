// A group's page and a course's page: their tests (open now, coming up, finished, drafts) and their people, with inviting more and
// making tests for them. Read from GET /teacher/groups/:cls/:subject and GET /teacher/courses/:id.
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { QrCode, qrPicture, saveFile } from '@/components/qr';
import { Badge, Card, CardHead, Count, Notice, Progress, Table } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tab, TabList, TabPanel, Tabs } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { attendancePath, timetableLabel, timetablePath, type AttendanceToday, type ClassRef, type ClassTime } from '@/lib/classes';
import { className as classLabel, count, groupName, parseTime, percent, relative, when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, stateOf, useCoursePage, useGroupPage, useRefreshTeacher, type ClassTest, type Member } from '@/lib/teacher';
import { LibraryTab } from './library';
import { studentPath, type BackTo } from './student';

/** What a link is for: a group (its class and subject) or a course. */
export type LinkTarget = { kind: 'group'; cls: number; subjectId: string; label: string } | { kind: 'course'; id: string; label: string };

const linkPath = (t: LinkTarget) => (t.kind === 'group' ? `/teacher/groups/${t.cls}/${t.subjectId}/link` : `/teacher/courses/${t.id}/link`);

type JoinLink = { code: string; code_shown: string; url: string };

/**
 * A group's or course's join link and its QR code: copy the link to send, save the QR code as a picture (to send or print), or make
 * a new link (the old link and QR code stop working). Made the first time it is asked for.
 */
export function InviteDialog({ target, open, onOpenChange }: { target: LinkTarget; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { tuitionId, tuition } = useSession();
  const link = useQuery({
    queryKey: ['teacher', tuitionId, 'link', linkPath(target)],
    queryFn: ({ signal }) => api.get<{ link: JoinLink }>(linkPath(target), { signal }).then((r) => r.link),
    enabled: open,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const l = link.data;

  /** The QR code as a 1080 by 1350 picture with the group's name, the tuition and the code to type, saved as a download. */
  async function savePicture() {
    if (!l) return;
    setDrawing(true);
    setError(null);
    try {
      const picture = await qrPicture({ data: l.url, title: target.label, subtitle: tuition?.name ?? '', code: l.code_shown });
      saveFile(picture, `join-${l.code}.png`);
      setNotice('QR code saved as a picture. Send it to your students, or print it.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setDrawing(false);
    }
  }
  const message = l ? `Join ${target.label} on AnyTutor: open ${l.url} and ask to join. Or type the code ${l.code_shown} in AnyTutor.` : '';

  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => setNotice(`${what} copied. Paste it into a message.`),
      () => setError("Couldn't copy here. Select the link and copy it yourself."),
    );

  async function renew() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`${linkPath(target)}/new`);
      await link.refetch();
      setRenewing(false);
      setNotice('A new link is ready. The old link and QR code no longer work.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open && !renewing} onOpenChange={(o) => (onOpenChange(o), !o && (setNotice(null), setError(null)))}>
        <DialogContent
          title={`Invite students to ${target.label}`}
          description="Students scan the QR code with their phone camera, open the link, or type its code in AnyTutor, and ask to join. You let them in from Join requests."
        >
          {link.isPending ? (
            <LoadingRows rows={2} className="p-0" />
          ) : link.isError ? (
            <ErrorState error={link.error} onRetry={() => void link.refetch()} className="p-0" />
          ) : l ? (
            <div className="flex flex-col gap-4">
              <div className="flex justify-center rounded-lg border border-border bg-muted p-4">
                <QrCode data={l.url} label={`QR code to join ${target.label}`} className="size-48" />
              </div>
              <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted px-4 py-3">
                <span className="break-all font-mono text-[0.875rem]">{l.url}</span>
                <span className="text-[0.875rem] text-muted-foreground">
                  Code <strong className="font-semibold tracking-wider text-foreground tabular-nums">{l.code_shown}</strong>
                </span>
              </div>
              {notice && <Notice tone="success">{notice}</Notice>}
              {error && <Notice>{error}</Notice>}
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void copy(message, 'Invitation')}>
                  <Icon name="copy-line" className="size-4" />
                  Copy an invitation
                </Button>
                <Button variant="outline" onClick={() => void copy(l.url, 'Link')}>
                  Copy the link alone
                </Button>
                <Button variant="outline" busy={drawing} onClick={() => void savePicture()}>
                  <Icon name="pic-line" className="size-4" />
                  Save the QR code as a picture
                </Button>
                <Button variant="ghost" onClick={() => setRenewing(true)}>
                  Make a new link
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={renewing}
        onOpenChange={setRenewing}
        title="Make a new link?"
        confirm="Make a new link"
        busy={busy}
        error={error}
        onConfirm={() => void renew()}
      >
        <p>The link, QR code and code you shared so far stop working. Students who already asked to join still wait in Join requests.</p>
      </ConfirmDialog>
    </>
  );
}

const STATE_TABS = [
  { value: 'open', label: 'Open now', none: 'No test is open right now.' },
  { value: 'coming', label: 'Coming up', none: 'Nothing is coming up.' },
  { value: 'finished', label: 'Finished', none: 'No test has finished yet.' },
  { value: 'draft', label: 'Drafts', none: 'No drafts.' },
] as const;

function whenOf(t: ClassTest, state: ReturnType<typeof stateOf>) {
  // Inside a line, so "today" and "tomorrow" stay small: "Closes today 9:00 pm".
  const at = (s: string | null) => (s ? when(parseTime(s)!) : null);
  if (state === 'draft') return `${count(t.question_count, 'question')}`;
  if (state === 'coming') return `Opens ${at(t.opens_at) ?? 'later'}`;
  if (state === 'open') return t.closes_at ? `Closes ${at(t.closes_at)}` : 'Open';
  // Finished because its time ran out, or before that because everyone handed it in: the phone app's words for each.
  const ran = !!t.closes_at && parseTime(t.closes_at)!.getTime() <= new Date(t.now).getTime();
  return ran ? `Closed ${at(t.closes_at)}` : 'Everyone handed it in';
}

function ClassTests({ tests }: { tests: ClassTest[] }) {
  const navigate = useNavigate();
  const sorted = STATE_TABS.map((tab) => ({ ...tab, rows: tests.filter((t) => stateOf(t) === tab.value) }));
  const first = sorted.find((t) => t.rows.length)?.value ?? 'open';
  if (!tests.length) return null;
  return (
    <Card aria-label="Tests">
      <Tabs defaultValue={first}>
        <CardHead>
          {/* Four tabs do not fit a phone's width: there they sit two by two, so every count shows without scrolling. */}
          <TabList className="-my-1 grid w-full grid-cols-2 desk:inline-flex desk:w-auto">
            {sorted.map((t) => (
              <Tab key={t.value} value={t.value} className="justify-center desk:justify-start">
                {t.label}
                <span className="ml-1.5 tabular-nums text-muted-foreground">{t.rows.length}</span>
              </Tab>
            ))}
          </TabList>
        </CardHead>
        {sorted.map((tab) => (
          <TabPanel key={tab.value} value={tab.value}>
            {tab.rows.length ? (
              <Table>
                <thead>
                  <tr>
                    <th>Test</th>
                    <th className="hidden desk:table-cell">When</th>
                    <th className="text-right!">{tab.value === 'draft' ? '' : 'Handed in'}</th>
                    <th className="w-6" aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {tab.rows.map((t) => (
                    <tr key={t.id} onClick={() => navigate(`/t/tests/${t.id}`)} className="cursor-pointer hover:[&>td]:bg-accent">
                      <td>
                        <Link to={`/t/tests/${t.id}`} onClick={(e) => e.stopPropagation()} className="text-sm font-[550] text-card-foreground no-underline hover:underline">
                          {t.title}
                        </Link>
                        <span className="block text-[0.875rem] text-muted-foreground desk:hidden">{whenOf(t, tab.value)}</span>
                      </td>
                      <td className="hidden whitespace-nowrap text-muted-foreground desk:table-cell">{whenOf(t, tab.value)}</td>
                      <td className="text-right">
                        {tab.value !== 'draft' && (
                          <span className="inline-flex items-center justify-end gap-2.5 tabular-nums">
                            {t.writing > 0 && <span className="hidden text-[0.875rem] text-warning-text desk:inline">{t.writing} writing</span>}
                            {t.submitted}/{t.assigned}
                            <Progress value={t.assigned ? t.submitted / t.assigned : 0} label={`${t.submitted} of ${t.assigned} handed in`} className="w-12 desk:w-20" />
                          </span>
                        )}
                      </td>
                      <td className="text-right text-muted-foreground">
                        <Icon name="right-line" className="ml-auto size-4" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">{tab.none}</p>
            )}
          </TabPanel>
        ))}
      </Tabs>
    </Card>
  );
}

function People({ people, word, pathOf, back }: { people: Member[]; word: Word; pathOf: (id: string) => string; back: BackTo }) {
  return (
    <Card aria-label={word}>
      <CardHead title={word}>
        <Count n={people.filter((p) => p.active).length} />
      </CardHead>
      {people.length ? (
        <ul>
          {people.map((p) => (
            <li key={p.id} className="relative flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 hover:bg-accent">
              <span className="min-w-0">
                <Link to={pathOf(p.id)} state={{ back }} className="block truncate font-[550] leading-snug no-underline after:absolute after:inset-0">
                  {p.display_name}
                </Link>
                <span className="block truncate text-[0.875rem] leading-snug text-muted-foreground">
                  {p.username}
                  {p.last_seen_at && ` · seen ${relative(parseTime(p.last_seen_at)!)}`}
                </span>
              </span>
              {p.active ? (
                <span className="shrink-0 text-right text-[0.875rem] tabular-nums text-muted-foreground">
                  {p.tests_done ? (
                    <>
                      <span className="font-medium text-foreground">{percent(p.avg_pct)}</span> · {count(p.tests_done, 'test')}
                    </>
                  ) : (
                    'No tests yet'
                  )}
                </span>
              ) : (
                <Badge>Turned off</Badge>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">Nobody yet. Invite students with the link, and let them in from Join requests.</p>
      )}
    </Card>
  );
}

type Word = 'Students' | 'People';

/** A line under the page's head that opens the class's registers or timetable, saying how it stands. */
function StatusLink({ to, icon, title, text }: { to: string; icon: 'list-check-line' | 'calendar-line'; title: string; text: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 no-underline hover:bg-accent">
      <Icon name={icon} className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.875rem] text-muted-foreground">{title}</span>
        <span className="block truncate font-[550]">{text}</span>
      </span>
      <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function ClassPageView({
  title,
  lead,
  target,
  cref,
  makeTo,
  tests,
  people,
  word,
  pathOf,
  back,
  library,
  today,
  times,
  menu,
  notice,
  noPeople,
}: {
  title: string;
  lead: string;
  target: LinkTarget;
  cref: ClassRef;
  makeTo: string;
  tests: ClassTest[];
  people: Member[];
  word: Word;
  pathOf: (id: string) => string;
  back: BackTo;
  library: number;
  today?: AttendanceToday;
  times?: ClassTime[];
  menu?: ReactNode;
  notice?: string | null;
  noPeople: string;
}) {
  const [inviting, setInviting] = useState(false);
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') ?? '';
  const tab = ['tests', 'library', 'people'].includes(asked) ? asked : 'tests';
  const choose = (t: string) => {
    const next = new URLSearchParams(params);
    if (t === 'tests') next.delete('tab');
    else next.set('tab', t);
    setParams(next, { replace: true });
  };
  return (
    <>
      <PageHead
        back={{ to: '/t/classes', label: 'Groups & courses' }}
        title={title}
        lead={lead}
        actions={
          <>
            <Button variant="outline" onClick={() => setInviting(true)}>
              <Icon name="link-line" className="size-4" />
              Invite students
            </Button>
            <Link to={makeTo} className={buttonVariants()}>
              <Icon name="add-line" className="size-4" />
              Make tests
            </Link>
            {menu && (
              <Menu>
                <MenuTrigger render={<Button variant="outline" size="icon" aria-label={`More for ${title}`} />}>
                  <Icon name="more-2-line" />
                </MenuTrigger>
                <MenuContent side="bottom" align="end">
                  {menu}
                </MenuContent>
              </Menu>
            )}
          </>
        }
      />
      <InviteDialog target={target} open={inviting} onOpenChange={setInviting} />
      {notice && <Notice tone="success">{notice}</Notice>}
      <div className="grid grid-cols-1 gap-3 desk:grid-cols-2">
        <StatusLink
          to={attendancePath(cref, title)}
          icon="list-check-line"
          title="Attendance"
          text={today?.taken ? `${today.present} of ${today.present + today.absent} here today` : 'Take today’s register'}
        />
        <StatusLink to={timetablePath(cref, title)} icon="calendar-line" title="Timetable" text={timetableLabel(times ?? [])} />
      </div>
      <Tabs value={tab} onValueChange={(v) => choose(String(v))}>
        <TabList>
          <Tab value="tests">
            Tests<span className="ml-1.5 tabular-nums text-muted-foreground">{tests.length}</span>
          </Tab>
          <Tab value="library">
            Library{library > 0 && <span className="ml-1.5 tabular-nums text-muted-foreground">{library}</span>}
          </Tab>
          <Tab value="people">
            {word}
            <span className="ml-1.5 tabular-nums text-muted-foreground">{people.length}</span>
          </Tab>
        </TabList>
        <TabPanel value="tests" className="mt-4">
          {tests.length ? (
            <ClassTests tests={tests} />
          ) : (
            <Card>
              <EmptyState
                icon="task-line"
                title="No tests yet"
                action={
                  <Link to={makeTo} className={buttonVariants()}>
                    <Icon name="add-line" className="size-4" />
                    Make tests
                  </Link>
                }
              >
                Add a question paper, as photos or a PDF, or let AI write one. You check the questions before the test goes out.
              </EmptyState>
            </Card>
          )}
        </TabPanel>
        <TabPanel value="library" className="mt-4">
          <LibraryTab shelf={cref.kind === 'group' ? { kind: 'group', cls: cref.cls, subjectId: cref.subjectId } : { kind: 'course', id: cref.id }} className={title} />
        </TabPanel>
        <TabPanel value="people" className="mt-4">
          {people.length ? <People people={people} word={word} pathOf={pathOf} back={back} /> : <Card className="px-4 py-6 text-sm text-muted-foreground">{noPeople}</Card>}
        </TabPanel>
      </Tabs>
    </>
  );
}

export function GroupPage() {
  const { cls, subject } = useParams();
  const s = useSession();
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const page = useGroupPage(cls, subject);
  const d = page.data;
  const name = d ? groupName(d.group.class_level, d.group.subject, s.levels) : 'Group';
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTitle(d ? name : 'Group');
  const empty = !!d && !d.students.length && !d.tests.length && !d.library;
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/teacher/groups/${cls}/${subject}`);
      // Away from the page first, so the group just deleted is not read again (and not found) while it is still on screen.
      navigate('/t/classes', { replace: true });
      void refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <Page>
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : (
        <ClassPageView
          title={name}
          lead={count(d.students.filter((x) => x.active).length, 'student')}
          target={{ kind: 'group', cls: d.group.class_level, subjectId: d.group.subject_id, label: name }}
          cref={{ kind: 'group', cls: d.group.class_level, subjectId: d.group.subject_id }}
          makeTo={`/t/make?group=${d.group.class_level}:${d.group.subject_id}`}
          tests={d.tests}
          people={d.students}
          word="Students"
          pathOf={(id) => studentPath(id)}
          back={{ to: `${groupPath(d.group.class_level, d.group.subject_id)}?tab=people`, label: name }}
          library={d.library ?? 0}
          today={d.attendance_today}
          times={d.times}
          noPeople={'No students in this group yet. Invite them with the group’s link.'}
          menu={
            empty && (
              <MenuItem onClick={() => (setError(null), setRemoving(true))} className="text-destructive-text">
                <Icon name="delete-line" className="size-4" />
                Remove this group
              </MenuItem>
            )
          }
        />
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove ${name}?`}
        confirm="Remove"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void remove()}
      >
        <p>It has no students or tests. You can add the group again later.</p>
      </ConfirmDialog>
    </Page>
  );
}

export function CoursePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const page = useCoursePage(id);
  const d = page.data;
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useTitle(d?.course.name ?? 'Course');
  const run = async (what: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await what();
      await refresh();
      setDialog(null);
      after();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  // Away from the page first, so the course just deleted is not read again (and not found) while it is still on screen.
  const removeCourse = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/teacher/courses/${d!.course.id}?with_results=1`);
      setDialog(null);
      navigate('/t/classes', { replace: true });
      void refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const open = (which: 'add' | 'rename' | 'delete') => {
    setError(null);
    setNotice(null);
    setDialog(which);
  };
  return (
    <Page>
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : (
        <>
          <ClassPageView
            title={d.course.name}
            lead={`Course · ${count(d.course.people, 'person', 'people')}`}
            target={{ kind: 'course', id: d.course.id, label: d.course.name }}
            cref={{ kind: 'course', id: d.course.id }}
            makeTo={`/t/make?course=${d.course.id}`}
            tests={d.tests}
            people={d.people}
            word="People"
            pathOf={(pid) => studentPath(pid, d.course)}
            back={{ to: `${coursePath(d.course.id)}?tab=people`, label: d.course.name }}
            library={d.library ?? 0}
            today={d.attendance_today}
            times={d.times}
            notice={notice}
            noPeople="No one is in this course yet. Invite students with its link, or add your own."
            menu={
              <>
                <MenuItem onClick={() => open('add')}>
                  <Icon name="user-add-line" className="size-4 text-muted-foreground" />
                  Add your students
                </MenuItem>
                <MenuItem onClick={() => open('rename')}>
                  <Icon name="edit-line" className="size-4 text-muted-foreground" />
                  Rename course
                </MenuItem>
                <MenuSeparator />
                <MenuItem onClick={() => open('delete')} className="text-destructive-text">
                  <Icon name="delete-line" className="size-4" />
                  Delete this course
                </MenuItem>
              </>
            }
          />
          {dialog === 'add' && (
            <AddPeopleDialog
              courseId={d.course.id}
              name={d.course.name}
              busy={busy}
              error={error}
              onClose={() => setDialog(null)}
              onAdd={(ids) =>
                void run(
                  () => api.post(`/teacher/courses/${d.course.id}/people`, { student_ids: ids }),
                  () => setNotice(`${count(ids.length, 'person', 'people')} added to ${d.course.name}.`),
                )
              }
            />
          )}
          {dialog === 'rename' && (
            <RenameDialog
              name={d.course.name}
              busy={busy}
              error={error}
              onClose={() => setDialog(null)}
              onSave={(name) => void run(() => api.patch(`/teacher/courses/${d.course.id}`, { name }), () => setNotice('Course renamed.'))}
            />
          )}
          <ConfirmDialog
            open={dialog === 'delete'}
            onOpenChange={(o) => !o && setDialog(null)}
            title="Delete this course?"
            confirm="Delete course"
            destructive
            busy={busy}
            error={error}
            onConfirm={() => void removeCourse()}
          >
            <p>
              This deletes {d.course.name}, its tests{d.library ? ', its Library files' : ''} and everyone&rsquo;s results. The people in it stay as students, with their logins
              and any groups they are in. This cannot be undone.
            </p>
          </ConfirmDialog>
        </>
      )}
    </Page>
  );
}

function RenameDialog({ name, busy, error, onClose, onSave }: { name: string; busy: boolean; error: string | null; onClose: () => void; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Rename course" description="Its tests, people and results stay as they are.">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) onSave(value.trim());
          }}
        >
          <Field id="course-name" label="Course name">
            <Input id="course-name" autoFocus maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy} disabled={!value.trim() || value.trim() === name}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type TuitionStudent = {
  id: string;
  display_name: string;
  username: string;
  class_level: number | null;
  active: boolean;
  subjects: { id: string; name: string }[];
  courses: { id: string; name: string }[];
};

/** The tuition's students, to add to a course: narrowed to a group or to people in no group, searched by name, picked one by one or all at once. */
function AddPeopleDialog({
  courseId,
  name,
  busy,
  error,
  onClose,
  onAdd,
}: {
  courseId: string;
  name: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const s = useSession();
  const all = useQuery({
    queryKey: ['teacher', s.tuitionId, 'students'],
    queryFn: ({ signal }) => api.get<{ students: TuitionStudent[] }>('/teacher/students', { signal }).then((r) => r.students.filter((x) => x.active)),
    enabled: !!s.tuitionId,
  });
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const list = all.data ?? [];
  const groupsOf = (x: TuitionStudent) =>
    x.class_level == null ? [] : x.subjects.map((sub) => ({ key: `${x.class_level}|${sub.id}`, label: groupName(x.class_level!, sub.name, s.levels) }));
  const groups = new Map<string, { label: string; n: number; cls: number }>();
  for (const x of list) for (const g of groupsOf(x)) groups.set(g.key, { label: g.label, n: (groups.get(g.key)?.n ?? 0) + 1, cls: x.class_level! });
  const sortedGroups = [...groups.entries()].sort((a, b) => a[1].cls - b[1].cls || a[1].label.localeCompare(b[1].label));
  const noGroup = list.filter((x) => x.class_level == null).length;
  const inCourse = (x: TuitionStudent) => x.courses.some((c) => c.id === courseId);
  const q = query.trim().toLowerCase();
  const shown = list.filter(
    (x) => (!q || x.display_name.toLowerCase().includes(q)) && (!group || (group === 'none' ? x.class_level == null : groupsOf(x).some((g) => g.key === group))),
  );
  const selectable = shown.filter((x) => !inCourse(x));
  const allPicked = selectable.length > 0 && selectable.every((x) => picked.has(x.id));
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add your students" description={`To ${name}. Adding people here does not take them out of their groups.`} className="w-[min(40rem,calc(100vw-2rem))]">
        {all.isPending ? (
          <LoadingRows rows={4} />
        ) : !all.data ? (
          <ErrorState error={all.error} onRetry={() => void all.refetch()} />
        ) : !list.length ? (
          <EmptyState icon="group-line" title="No students yet">
            Students who joined your tuition show here. Invite new ones with the course&rsquo;s link.
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Input aria-label="Search by name" placeholder="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1" />
              <Select aria-label="Show" value={group} onChange={(e) => setGroup(e.target.value)} className="w-auto">
                <option value="">All students ({list.length})</option>
                {sortedGroups.map(([key, g]) => (
                  <option key={key} value={key}>
                    {g.label} ({g.n})
                  </option>
                ))}
                {noGroup > 0 && <option value="none">In no group ({noGroup})</option>}
              </Select>
            </div>
            <div className="mt-3 flex items-center justify-between text-[0.875rem] text-muted-foreground">
              <span>{count(shown.length, 'student')}</span>
              {selectable.length > 0 && (
                <button
                  type="button"
                  className="cursor-pointer font-medium hover:text-foreground"
                  onClick={() => {
                    const next = new Set(picked);
                    for (const x of selectable) {
                      if (allPicked) next.delete(x.id);
                      else next.add(x.id);
                    }
                    setPicked(next);
                  }}
                >
                  {allPicked ? 'Clear' : `Select all ${selectable.length}`}
                </button>
              )}
            </div>
            <ul className="-mx-5 mt-2 max-h-[min(50dvh,26rem)] overflow-y-auto border-y border-border px-5 py-1">
              {shown.map((x) => {
                const already = inCourse(x);
                const groupsText = groupsOf(x)
                  .map((g) => g.label)
                  .join(', ');
                return (
                  <li key={x.id}>
                    <label className={`flex items-center gap-3 rounded-md px-2 py-2 ${already ? 'opacity-60' : 'cursor-pointer hover:bg-accent'}`}>
                      <Checkbox checked={already || picked.has(x.id)} disabled={already} onChange={() => toggle(x.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-[550]">{x.display_name}</span>
                        <span className="block truncate text-[0.875rem] text-muted-foreground">
                          {groupsText || (x.class_level == null ? 'In no group' : classLabel(x.class_level, s.levels))}
                        </span>
                      </span>
                      {already && <Badge>In this course</Badge>}
                    </label>
                  </li>
                );
              })}
              {!shown.length && <li className="px-2 py-4 text-sm text-muted-foreground">No one matches that.</li>}
            </ul>
          </>
        )}
        {error && <Notice className="mt-3">{error}</Notice>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!picked.size} onClick={() => onAdd([...picked])}>
            {picked.size ? `Add ${count(picked.size, 'person', 'people')}` : 'Add people'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
