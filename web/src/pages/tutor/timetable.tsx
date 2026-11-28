// The timetable (api/src/routes/timetable.ts): a class's times, each on some weekdays at one time of day, with an optional link to
// join the class online (the tutor's own Google Meet, Zoom or Jitsi). The class's students see today's classes, or the next one, on
// their Home, with a Join button when there is a link. The phone app's TimetableScreen and ClassTimeScreen
// (app/lib/features/teacher/timetable_screens.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, CardHead, Count } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import {
  classBody,
  classFromParams,
  classQuery,
  isOpenableLink,
  lengthLabel,
  linkHost,
  MAX_TIMES_PER_CLASS,
  timeLine,
  WEEKDAY_SHORT,
  type ClassRef,
  type ClassTime,
} from '@/lib/classes';
import { cn } from '@/lib/cn';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, useRefreshTeacher } from '@/lib/teacher';

const LENGTHS = [30, 45, 60, 90, 120];

export function TimetablePage() {
  const [params] = useSearchParams();
  const ref = classFromParams(params);
  const name = params.get('name') ?? 'Class';
  const s = useSession();
  const qc = useQueryClient();
  const refreshTeacher = useRefreshTeacher();
  useTitle(`Timetable · ${name}`);
  const key = ['teacher', s.tuitionId, 'class-times', ref ? classQuery(ref) : ''];
  const times = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.get<{ times: ClassTime[] }>(`/teacher/class-times?${classQuery(ref!)}`, { signal }).then((r) => r.times),
    enabled: !!s.tuitionId && !!ref,
  });
  const [editing, setEditing] = useState<ClassTime | 'new' | null>(null);
  const back = !ref ? { to: '/t/classes', label: 'Groups & courses' } : { to: ref.kind === 'course' ? coursePath(ref.id) : groupPath(ref.cls, ref.subjectId), label: name };
  const list = times.data;
  const full = (list?.length ?? 0) >= MAX_TIMES_PER_CLASS;

  return (
    <Page className="max-w-3xl">
      <PageHead
        back={back}
        title="Timetable"
        lead={name}
        actions={
          ref &&
          list &&
          !full && (
            <Button onClick={() => setEditing('new')}>
              <Icon name="add-line" className="size-4" />
              Add a class time
            </Button>
          )
        }
      />
      <p className="-mt-2 text-sm text-muted-foreground">
        When the class meets each week, and the link to join it online. Its students see today&rsquo;s classes on their Home, with a Join button when there is a link.
      </p>
      <Card>
        {!ref ? (
          <EmptyState icon="calendar-line" title="Which class?">
            Open a group or a course, then its Timetable.
          </EmptyState>
        ) : times.isPending ? (
          <LoadingRows rows={2} />
        ) : !list ? (
          <ErrorState error={times.error} onRetry={() => void times.refetch()} />
        ) : !list.length ? (
          <EmptyState
            icon="calendar-line"
            title="No class times yet"
            action={
              <Button onClick={() => setEditing('new')}>
                <Icon name="add-line" className="size-4" />
                Add a class time
              </Button>
            }
          >
            Add when the class meets, and the link to your Google Meet, Zoom or Jitsi class if you teach online.
          </EmptyState>
        ) : (
          <>
            <CardHead title="Each week">
              <Count n={list.length} />
            </CardHead>
            <ul>
              {list.map((t) => (
                <li key={t.id} className="border-t border-border">
                  <button type="button" onClick={() => setEditing(t)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-accent">
                    <Icon name="time-line" className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-[550]">{timeLine(t)}</span>
                      <span className="block truncate text-[0.875rem] text-muted-foreground">
                        {[t.join_url ? `Join on ${linkHost(t.join_url)}` : 'No link to join online', t.note].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Icon name="edit-line" className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
            {full && <p className="border-t border-border px-4 py-3 text-[0.875rem] text-muted-foreground">A class can have up to {MAX_TIMES_PER_CLASS} times. Change one to add another.</p>}
          </>
        )}
      </Card>
      {ref && editing && (
        <TimeDialog
          cref={ref}
          name={name}
          time={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await qc.invalidateQueries({ queryKey: key });
            void refreshTeacher();
          }}
        />
      )}
    </Page>
  );
}

/** Adding a time to a class, or changing one. */
function TimeDialog({ cref, name, time, onClose, onSaved }: { cref: ClassRef; name: string; time: ClassTime | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [days, setDays] = useState<Set<number>>(new Set(time?.weekdays ?? []));
  const [start, setStart] = useState(time?.starts_at.slice(0, 5) ?? '16:00');
  const [minutes, setMinutes] = useState(time?.minutes ?? 60);
  const [link, setLink] = useState(time?.join_url ?? '');
  const [note, setNote] = useState(time?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [takingOff, setTakingOff] = useState(false);
  const lengths = [...new Set([...LENGTHS, minutes])].sort((a, b) => a - b);

  const toggle = (d: number) => {
    const next = new Set(days);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    setDays(next);
  };
  const save = async () => {
    if (!days.size || busy) return;
    const url = link.trim();
    // The server says the same; saying it here saves a round trip for the commonest slip, a link copied without its start.
    if (url && !isOpenableLink(url)) return setProblem('The link must start with https://. Copy it from your Google Meet, Zoom or Jitsi class.');
    setBusy(true);
    setProblem(null);
    const body = { weekdays: [...days].sort((a, b) => a - b), starts_at: start, minutes, join_url: url, note: note.trim() };
    try {
      if (time) await api.put(`/teacher/class-times/${time.id}`, body);
      else await api.post('/teacher/class-times', { ...classBody(cref), ...body });
      await onSaved();
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };
  const takeOff = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api.del(`/teacher/class-times/${time!.id}`);
      await onSaved();
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={!takingOff} onOpenChange={(o) => !o && onClose()}>
        <DialogContent title={time ? 'Class time' : 'Add a class time'} description={name}>
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset>
              <legend className="mb-1.5 text-[0.875rem] font-medium">Days</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_SHORT.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={days.has(i + 1)}
                    onClick={() => toggle(i + 1)}
                    className={cn(
                      'h-8 min-w-12 cursor-pointer rounded-md border px-3 text-sm font-medium',
                      days.has(i + 1) ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-field hover:bg-accent',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <Field id="starts" label="Starts at">
                <Input id="starts" type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
              </Field>
              <Field id="length" label="Runs for">
                <Select id="length" value={String(minutes)} onChange={(e) => setMinutes(Number(e.target.value))}>
                  {lengths.map((m) => (
                    <option key={m} value={m}>
                      {lengthLabel(m)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              id="join"
              label="Link to join online"
              hint="Paste the link of your Google Meet, Zoom or Jitsi class if you teach online: students click Join to open it. Leave it empty for a class in person."
            >
              <Input
                id="join"
                type="url"
                inputMode="url"
                placeholder="https://meet.google.com/…"
                value={link}
                aria-describedby="join-hint"
                onChange={(e) => {
                  setLink(e.target.value);
                  setProblem(null);
                }}
              />
            </Field>
            <Field id="note" label="A note for students" hint='Optional, such as "Bring the lab book".'>
              <Input id="note" maxLength={80} value={note} aria-describedby="note-hint" onChange={(e) => setNote(e.target.value)} />
            </Field>
            {problem && (
              <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2.5 text-sm text-destructive-text">
                {problem}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
              {time && (
                <Button variant="ghost" className="mr-auto text-destructive-text" disabled={busy} onClick={() => setTakingOff(true)}>
                  <Icon name="delete-line" className="size-4" />
                  Take this time off
                </Button>
              )}
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" busy={busy} disabled={!days.size}>
                Save
              </Button>
            </div>
            {!days.size && <p className="-mt-2 text-right text-[0.875rem] text-muted-foreground">Choose the days the class meets.</p>}
          </form>
        </DialogContent>
      </Dialog>
      {time && (
        <ConfirmDialog
          open={takingOff}
          onOpenChange={(o) => !o && setTakingOff(false)}
          title="Take this time off?"
          confirm="Take off"
          destructive
          busy={busy}
          error={problem}
          onConfirm={() => void takeOff()}
        >
          <p>{timeLine(time)}. Students stop seeing it on their Home.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
