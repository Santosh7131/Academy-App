// Groups & courses: every group (a class learning a subject, like 10th Maths) and every course (any set of people, like a batch),
// with how many are in each and what is open now, and adding new ones. Read from the tutor's Home.
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, CardHead, Count, Notice, Table } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api, isApiError, messageOf } from '@/lib/api';
import { groupName } from '@/lib/format';
import { session, useSession } from '@/lib/session';
import { coursePath, groupPath, useRefreshTeacher, useSubjects, useTeacherHome } from '@/lib/teacher';

/** Adds a group: a class (1 to 12, one the tuition named, or a new name) and a subject (taught here, a listed one, or a new name). */
function AddGroup({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const s = useSession();
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const subjects = useSubjects();
  const catalogue = useQuery({
    queryKey: ['teacher', s.tuitionId, 'subject-catalogue'],
    queryFn: ({ signal }) => api.get<{ subjects: { id: string; name: string }[] }>('/teacher/subject-catalogue', { signal }).then((r) => r.subjects),
    enabled: open,
  });
  const [cls, setCls] = useState('');
  const [otherClass, setOtherClass] = useState('');
  const [subject, setSubject] = useState('');
  const [otherSubject, setOtherSubject] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setCls('');
      setOtherClass('');
      setSubject('');
      setOtherSubject('');
      setError(null);
    }
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (!cls || (cls === 'other' && !otherClass.trim())) return setError('Choose a class.');
    if (!subject || (subject === 'other' && !otherSubject.trim())) return setError('Choose a subject.');
    setBusy(true);
    setError(null);
    try {
      const level =
        cls === 'other' ? (await api.post<{ level: { code: number } }>('/teacher/levels', { label: otherClass.trim() })).level.code : Number(cls);
      let subjectId = subject;
      if (subject === 'other' || subject.startsWith('cat:')) {
        const name = subject === 'other' ? otherSubject.trim() : subject.slice(4);
        const have = subjects.data?.find((x) => x.name.toLowerCase() === name.toLowerCase());
        subjectId = have ? have.id : (await api.post<{ subject: { id: string } }>('/teacher/subjects', { name })).subject.id;
      }
      const r = await api.post<{ group: { class_level: number; subject_id: string } }>('/teacher/groups', { class_level: level, subject_id: subjectId });
      // A class named here is one of the tuition's levels now: the session reads them again.
      if (cls === 'other') await session.refresh();
      await refresh();
      close(false);
      navigate(groupPath(r.group.class_level, r.group.subject_id));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent title="Add a group" description="A group is one class learning one subject, like 10th Maths.">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="g-cls" label="Class">
            <Select id="g-cls" value={cls} onChange={(e) => (setCls(e.target.value), setError(null))}>
              <option value="" disabled>
                Choose a class
              </option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Class {i + 1}
                </option>
              ))}
              {s.levels.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
              <option value="other">Another class…</option>
            </Select>
          </Field>
          {cls === 'other' && (
            <Field id="g-other-class" label="Name of the class" hint="Like LKG, or NEET 2027">
              <Input id="g-other-class" maxLength={30} autoFocus aria-describedby="g-other-class-hint" value={otherClass} onChange={(e) => setOtherClass(e.target.value)} />
            </Field>
          )}
          <Field id="g-subject" label="Subject">
            <Select id="g-subject" value={subject} onChange={(e) => (setSubject(e.target.value), setError(null))}>
              <option value="" disabled>
                Choose a subject
              </option>
              {(subjects.data ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              {(catalogue.data ?? []).length > 0 && (
                <optgroup label="More subjects">
                  {catalogue.data!.map((x) => (
                    <option key={x.id} value={`cat:${x.name}`}>
                      {x.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="other">Another subject…</option>
            </Select>
          </Field>
          {subject === 'other' && (
            <Field id="g-other-subject" label="Name of the subject" hint="Like Accountancy">
              <Input id="g-other-subject" maxLength={40} autoFocus aria-describedby="g-other-subject-hint" value={otherSubject} onChange={(e) => setOtherSubject(e.target.value)} />
            </Field>
          )}
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} className="mt-1">
            {busy ? 'Adding…' : 'Add group'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddCourse({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const refresh = useRefreshTeacher();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (!name.trim()) return setError('Type a name for the course.');
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ course: { id: string } }>('/teacher/courses', { name: name.trim() });
      await refresh();
      onOpenChange(false);
      setName('');
      navigate(coursePath(r.course.id));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (onOpenChange(o), !o && (setName(''), setError(null)))}>
      <DialogContent title="Add a course" description="A course is any set of people learning together, like a spoken English batch. It has no class.">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="c-name" label="Name of the course">
            <Input id="c-name" maxLength={60} autoFocus placeholder="Spoken English, Batch 1" value={name} onChange={(e) => (setName(e.target.value), setError(null))} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} className="mt-1">
            {busy ? 'Adding…' : 'Add course'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ClassesPage() {
  useTitle('Groups & courses');
  const s = useSession();
  const navigate = useNavigate();
  const home = useTeacherHome();
  const [adding, setAdding] = useState<'group' | 'course' | null>(null);
  const d = home.data;
  const groups = d?.groups ?? [];
  const courses = d?.courses ?? [];

  return (
    <Page>
      <PageHead
        title="Groups & courses"
        lead="A group is one class learning one subject. A course is any set of people, like a batch."
        actions={
          <>
            <Button variant="outline" onClick={() => setAdding('course')}>
              <Icon name="add-line" className="size-4" />
              Add a course
            </Button>
            <Button onClick={() => setAdding('group')}>
              <Icon name="add-line" className="size-4" />
              Add a group
            </Button>
          </>
        }
      />
      <AddGroup open={adding === 'group'} onOpenChange={(o) => setAdding(o ? 'group' : null)} />
      <AddCourse open={adding === 'course'} onOpenChange={(o) => setAdding(o ? 'course' : null)} />
      {home.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : home.isError && !d ? (
        <Card>
          <ErrorState error={home.error} onRetry={() => void home.refetch()} />
        </Card>
      ) : (
        <>
          <Card aria-label="Groups">
            <CardHead title="Groups">
              <Count n={groups.length} />
            </CardHead>
            {groups.length ? (
              <Table>
                <thead>
                  <tr>
                    <th>Group</th>
                    <th className="text-right!">Students</th>
                    <th className="text-right!">Open now</th>
                    <th className="w-6" aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const to = groupPath(g.class_level, g.subject_id);
                    return (
                      <tr key={to} onClick={() => navigate(to)} className="cursor-pointer hover:[&>td]:bg-accent">
                        <td>
                          <Link to={to} onClick={(e) => e.stopPropagation()} className="text-sm font-[550] text-card-foreground no-underline hover:underline">
                            {groupName(g.class_level, g.subject, s.levels)}
                          </Link>
                        </td>
                        <td className="text-right tabular-nums text-muted-foreground">{g.students}</td>
                        <td className="text-right tabular-nums text-muted-foreground">{g.live.length || '–'}</td>
                        <td className="text-right text-muted-foreground">
                          <Icon name="right-line" className="ml-auto size-4" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <EmptyState title="No groups yet" className="border-t border-border py-6">
                Add one for each class and subject you teach, like 10th Maths.
              </EmptyState>
            )}
          </Card>
          <Card aria-label="Courses">
            <CardHead title="Courses">
              <Count n={courses.length} />
            </CardHead>
            {courses.length ? (
              <Table>
                <thead>
                  <tr>
                    <th>Course</th>
                    <th className="text-right!">People</th>
                    <th className="text-right!">Open now</th>
                    <th className="w-6" aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {courses.map((c) => (
                    <tr key={c.id} onClick={() => navigate(coursePath(c.id))} className="cursor-pointer hover:[&>td]:bg-accent">
                      <td>
                        <Link to={coursePath(c.id)} onClick={(e) => e.stopPropagation()} className="text-sm font-[550] text-card-foreground no-underline hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="text-right tabular-nums text-muted-foreground">{c.people}</td>
                      <td className="text-right tabular-nums text-muted-foreground">{c.live.length || '–'}</td>
                      <td className="text-right text-muted-foreground">
                        <Icon name="right-line" className="ml-auto size-4" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <EmptyState title="No courses yet" className="border-t border-border py-6">
                A course suits people who are not one class, like a spoken English batch.
              </EmptyState>
            )}
          </Card>
          {isApiError(home.error) && <Notice tone="warning">{home.error.message}</Notice>}
        </>
      )}
    </Page>
  );
}
