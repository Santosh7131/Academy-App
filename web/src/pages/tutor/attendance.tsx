// Attendance (api/src/routes/attendance.ts): a class's register for a day, everyone marked here until the tutor marks the ones who
// are away, and a month of registers. The app keeps no phone numbers, so a parent is told with a message the tutor copies into
// WhatsApp or anywhere else. The phone app's AttendanceScreen and AttendanceMonthScreen (app/lib/features/teacher/attendance_screens.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Avatar, Badge, Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { attendancePath, awayMessage, classBody, classFromParams, classQuery, dayKey, dayTitle, type ClassRef } from '@/lib/classes';
import { count, dayOf, percent, shortDate, time, parseTime } from '@/lib/format';
import { monthName, shiftMonth } from '@/lib/fees';
import { useSession } from '@/lib/session';
import { coursePath, groupPath, useRefreshTeacher } from '@/lib/teacher';
import { cn } from '@/lib/cn';

type Mark = { id: string; display_name: string; username: string; present: boolean | null; in_class: boolean };
type Register = { day: string; today: string; register: { taken_at: string | null; taken_by: string | null } | null; students: Mark[] };

const classPage = (r: ClassRef) => (r.kind === 'course' ? coursePath(r.id) : groupPath(r.cls, r.subjectId));

/** Copies a message, saying so; false when the browser would not. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function AttendancePage() {
  const [params, setParams] = useSearchParams();
  const ref = classFromParams(params);
  const name = params.get('name') ?? 'Class';
  useTitle(`Attendance · ${name}`);
  if (!ref) {
    return (
      <Page>
        <PageHead back={{ to: '/t/classes', label: 'Groups & courses' }} title="Attendance" />
        <Card>
          <EmptyState icon="list-check-line" title="Which class?">
            Open a group or a course, then its Attendance.
          </EmptyState>
        </Card>
      </Page>
    );
  }
  const day = params.get('day');
  return (
    <Register
      key={`${classQuery(ref)}:${day ?? ''}`}
      cref={ref}
      name={name}
      day={day}
      goTo={(d) => {
        const next = new URLSearchParams(params);
        next.set('day', d);
        setParams(next, { replace: true });
      }}
    />
  );
}

function Register({ cref, name, day, goTo }: { cref: ClassRef; name: string; day: string | null; goTo: (day: string) => void }) {
  const s = useSession();
  const qc = useQueryClient();
  const refreshTeacher = useRefreshTeacher();
  const key = ['teacher', s.tuitionId, 'attendance', classQuery(cref), day ?? 'today'];
  const reg = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.get<Register>(`/teacher/attendance?${classQuery(cref)}${day ? `&day=${day}` : ''}`, { signal }),
    enabled: !!s.tuitionId,
  });
  const d = reg.data;
  // The students marked away here, not yet saved, or as saved; null until the tutor changes a mark.
  const [away, setAway] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; display_name: string }[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'leave' | 'takeAway' | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const inClass = d?.students.filter((x) => x.in_class) ?? [];
  const left = d?.students.filter((x) => !x.in_class) ?? [];
  const savedAway = new Set(inClass.filter((x) => x.present === false).map((x) => x.id));
  const marks = away ?? savedAway;
  const changed = away !== null;
  const taken = !!d?.register;
  const here = inClass.length - marks.size;
  const thisDay = d?.day ?? day ?? dayKey(new Date());
  const today = d?.today ?? dayKey(new Date());

  const toggle = (id: string) => {
    const next = new Set(marks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setAway(next);
    setSaved(null);
    setCopied(null);
  };
  const go = (to: string) => {
    if (changed) {
      setLeaveTo(to);
      setDialog('leave');
    } else goTo(to);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.put<{ absent: { id: string; display_name: string }[] }>('/teacher/attendance', { ...classBody(cref), day: thisDay, absent: [...marks] });
      await qc.invalidateQueries({ queryKey: key });
      void refreshTeacher();
      setAway(null);
      setSaved(r.absent);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const takeAway = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/teacher/attendance?${classQuery(cref)}&day=${thisDay}`);
      await qc.invalidateQueries({ queryKey: key });
      void refreshTeacher();
      setAway(null);
      setSaved(null);
      setDialog(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const shift = (by: number) => {
    const t = dayOf(thisDay);
    return dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + by));
  };
  const earliest = (() => {
    const t = dayOf(today);
    return dayKey(new Date(t.getFullYear() - 1, t.getMonth(), t.getDate()));
  })();

  return (
    <Page className="max-w-4xl">
      <PageHead
        back={{ to: classPage(cref), label: name }}
        title="Attendance"
        lead={name}
        actions={
          <Link to={attendancePath(cref, name, { month: thisDay.slice(0, 7) })} className={buttonVariants({ variant: 'outline' })}>
            <Icon name="calendar-line" className="size-4" />
            This month&rsquo;s registers
          </Link>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <Button variant="outline" size="icon" aria-label="The day before" onClick={() => go(shift(-1))}>
            <Icon name="left-line" className="size-4" />
          </Button>
          <div className="min-w-0 flex-1 text-center">
            <p className="font-semibold">{dayTitle(dayOf(thisDay))}</p>
          </div>
          <Button variant="outline" size="icon" aria-label="The day after" disabled={thisDay >= today} onClick={() => go(shift(1))}>
            <Icon name="right-line" className="size-4" />
          </Button>
          <label className="sr-only" htmlFor="register-day">
            Register for
          </label>
          <Input
            id="register-day"
            type="date"
            className="w-auto"
            min={earliest}
            max={today}
            value={thisDay}
            onChange={(e) => e.target.value && e.target.value <= today && go(e.target.value)}
          />
        </div>
        {reg.isPending ? (
          <LoadingRows rows={4} className="border-t border-border" />
        ) : !d ? (
          <ErrorState error={reg.error} onRetry={() => void reg.refetch()} className="border-t border-border" />
        ) : (
          <>
            <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
              {taken
                ? `Taken${d.register!.taken_by ? ` by ${d.register!.taken_by}` : ''}${d.register!.taken_at ? ` at ${time(parseTime(d.register!.taken_at)!)}` : ''}. Click anyone to change their mark.`
                : 'Not taken yet. Everyone is marked here; click anyone who is away.'}
            </p>
            {inClass.length ? (
              <ul className="grid grid-cols-1 border-t border-border desk:grid-cols-2">
                {inClass.map((x) => {
                  const isAway = marks.has(x.id);
                  return (
                    <li key={x.id} className="border-b border-border desk:odd:border-r">
                      <button
                        type="button"
                        aria-pressed={isAway}
                        aria-label={isAway ? `${x.display_name} is away. Click to mark here.` : `${x.display_name} is here. Click to mark away.`}
                        onClick={() => toggle(x.id)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-accent"
                      >
                        <Avatar name={x.display_name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-[550]">{x.display_name}</span>
                          <span className={cn('block text-[0.875rem] font-medium', isAway ? 'text-destructive-text' : 'text-success-text')}>{isAway ? 'Away' : 'Here'}</span>
                        </span>
                        <Icon name={isAway ? 'close-circle-line' : 'check-circle-line'} className={cn('size-6 shrink-0', isAway ? 'text-destructive' : 'text-success')} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">Nobody is in this class yet. Invite students with its link, then take the register.</p>
            )}
            {inClass.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">{here}</span> here · <span className="font-semibold text-foreground tabular-nums">{marks.size}</span> away
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {taken && (
                    <Button variant="ghost" onClick={() => setDialog('takeAway')} className="text-destructive-text">
                      Take this register away
                    </Button>
                  )}
                  <Button busy={busy && dialog === null} disabled={taken && !changed} onClick={() => void save()}>
                    {taken && !changed ? 'Saved' : 'Save the register'}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      {error && dialog === null && <Notice>{error}</Notice>}
      {saved && !saved.length && <Notice tone="success">Saved. Everyone was here.</Notice>}
      {saved && saved.length > 0 && (
        <Card aria-label="Tell parents">
          <CardHead title="Tell parents">
            <Count n={saved.length} />
          </CardHead>
          <p className="border-t border-border px-4 py-2.5 text-[0.875rem] text-muted-foreground">
            A message is ready for each one. Copy it, then send it to the parent on WhatsApp or anywhere else.
          </p>
          {copied && (
            <div className="px-4 pb-2">
              <Notice tone="success">{copied}</Notice>
            </div>
          )}
          <ul>
            {saved.map((x) => (
              <li key={x.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                <Avatar name={x.display_name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-[550]">{x.display_name}</span>
                  <span className="block text-[0.875rem] text-muted-foreground">Away {thisDay === today ? 'today' : shortDate(dayOf(thisDay))}</span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const ok = await copy(awayMessage({ student: x.display_name, className: name, day: thisDay, today, tuition: s.tuition?.name ?? '' }));
                    setCopied(ok ? `${x.display_name}'s message is copied. Paste it into WhatsApp or a message.` : 'The browser would not copy it. Try again.');
                  }}
                >
                  <Icon name="copy-line" className="size-4" />
                  Copy message
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {left.length > 0 && (
        <Card aria-label="No longer in this class">
          <CardHead title="No longer in this class" />
          <ul>
            {left.map((x) => (
              <li key={x.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                <Avatar name={x.display_name} />
                <span className="min-w-0 flex-1 truncate font-[550]">{x.display_name}</span>
                <Badge tone={x.present ? 'success' : 'danger'}>{x.present ? 'Here' : 'Away'}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ConfirmDialog
        open={dialog === 'leave'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Leave without saving?"
        confirm="Leave"
        onConfirm={() => {
          setDialog(null);
          setAway(null);
          if (leaveTo) goTo(leaveTo);
        }}
      >
        <p>The marks on this register have not been saved.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'takeAway'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Take this register away?"
        confirm="Take it away"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void takeAway()}
      >
        <p>
          {dayTitle(dayOf(thisDay))}&rsquo;s register for {name} goes, with every mark on it.
        </p>
      </ConfirmDialog>
    </Page>
  );
}

type Month = { month: string; today: string; days: { day: string; present: number; absent: number }[] };

export function AttendanceMonthPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const ref = classFromParams(params);
  const name = params.get('name') ?? 'Class';
  const s = useSession();
  const asked = params.get('month');
  useTitle(`Registers · ${name}`);
  const page = useQuery({
    queryKey: ['teacher', s.tuitionId, 'attendance-month', ref ? classQuery(ref) : '', asked ?? 'now'],
    queryFn: ({ signal }) => api.get<Month>(`/teacher/attendance/month?${classQuery(ref!)}${asked ? `&month=${asked}` : ''}`, { signal }),
    enabled: !!s.tuitionId && !!ref,
  });
  if (!ref) return <AttendancePage />;
  const d = page.data;
  const month = d?.month ?? asked;
  const thisMonth = (d?.today ?? dayKey(new Date())).slice(0, 7);
  const goTo = (m: string) => {
    const next = new URLSearchParams(params);
    next.set('month', m);
    setParams(next, { replace: true });
  };
  const here = d?.days.reduce((n, x) => n + x.present, 0) ?? 0;
  const all = d?.days.reduce((n, x) => n + x.present + x.absent, 0) ?? 0;
  return (
    <Page className="max-w-3xl">
      <PageHead back={{ to: attendancePath(ref, name), label: 'Attendance' }} title="Registers" lead={name} />
      <Card>
        <div className="flex items-center gap-2 px-4 py-3">
          <Button variant="outline" size="icon" aria-label="The month before" disabled={!month} onClick={() => month && goTo(shiftMonth(month, -1))}>
            <Icon name="left-line" className="size-4" />
          </Button>
          <p className="min-w-0 flex-1 text-center font-semibold">{month ? monthName(month) : ''}</p>
          <Button variant="outline" size="icon" aria-label="The month after" disabled={!month || month >= thisMonth} onClick={() => month && goTo(shiftMonth(month, 1))}>
            <Icon name="right-line" className="size-4" />
          </Button>
        </div>
        {page.isPending ? (
          <LoadingRows rows={4} className="border-t border-border" />
        ) : !d ? (
          <ErrorState error={page.error} onRetry={() => void page.refetch()} className="border-t border-border" />
        ) : !d.days.length ? (
          <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">No registers taken this month.</p>
        ) : (
          <>
            <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
              {count(d.days.length, 'register')} taken.{all ? ` Students were here ${percent(here / all)} of the time.` : ''}
            </p>
            <ul>
              {d.days.map((x) => (
                <li key={x.day} className="border-t border-border">
                  <button
                    type="button"
                    onClick={() => navigate(attendancePath(ref, name, { day: x.day }))}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-accent"
                  >
                    <span className="font-[550]">{dayTitle(dayOf(x.day))}</span>
                    <span className={cn('flex items-center gap-2 text-[0.875rem] tabular-nums', x.absent ? 'text-muted-foreground' : 'text-success-text')}>
                      {x.present} here · {x.absent} away
                      <Icon name="right-line" className="size-4 text-muted-foreground" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </Page>
  );
}
