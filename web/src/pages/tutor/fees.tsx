// Fees (api/src/routes/fees.ts), for the tuition's owner: a month's fees for everyone, one student's fees, setting a fee, recording a
// payment, confirming a payment a student says they made by UPI, the UPI id parents pay to, and receipts. The app never holds money:
// parents pay the tutor's own UPI id from their own UPI app, or in cash. The phone app's fee screens
// (app/lib/features/teacher/fees_screens.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { ReceiptSheet } from '@/components/receipt';
import { Avatar, Card, CardHead, Count, Notice, Progress } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Tab, TabList, Tabs } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  copyText,
  feeReminder,
  methodName,
  monthLine,
  monthName,
  monthsList,
  ordinalDay,
  shiftMonth,
  thisMonth as monthNow,
  type FeeMonth,
  type FeeStudent,
  type MonthRow,
  type MonthTone,
  type Payment,
} from '@/lib/fees';
import { count, dayOf, day as dayWord, groupName, inr, parseTime, shortDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useTeacherHome } from '@/lib/teacher';
import type { BackTo } from './student';

const toneClass: Record<MonthTone, string> = { paid: 'text-success-text', waiting: 'text-warning-text', late: 'text-destructive-text', owed: 'text-muted-foreground' };

/** Who a fee is being set for: some students, a group, or a course. */
type FeeTarget = { body: Record<string, unknown>; label: string; fee?: number | null; dueDay?: number | null };

const feeStudentPath = (id: string, name: string) => `/t/fees/students/${id}?name=${encodeURIComponent(name)}`;

function useFeeMonth(month: string | null) {
  const s = useSession();
  return useQuery({
    queryKey: ['teacher', s.tuitionId, 'fees', month ?? 'now'],
    queryFn: ({ signal }) => api.get<FeeMonth>(`/teacher/fees${month ? `?month=${month}` : ''}`, { signal }),
    enabled: !!s.tuitionId,
    refetchInterval: 60_000,
  });
}

// ---------------------------------------------------------------- a month's fees

export function FeesPage() {
  const s = useSession();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const asked = params.get('month');
  const page = useFeeMonth(asked);
  const d = page.data;
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [turningDown, setTurningDown] = useState<Payment | null>(null);
  const [setting, setSetting] = useState<FeeTarget | null>(null);
  const [picking, setPicking] = useState(false);
  const [upi, setUpi] = useState(false);
  useTitle('Fees');

  const refresh = () => qc.invalidateQueries({ queryKey: ['teacher', s.tuitionId] });
  const month = d?.month ?? asked;
  const goTo = (m: string) => {
    const next = new URLSearchParams(params);
    next.set('month', m);
    setParams(next, { replace: true });
    setNotice(null);
  };
  const confirm = async (p: Payment) => {
    setActing(p.id);
    setError(null);
    try {
      const r = await api.post<{ payment: Payment }>(`/teacher/fees/payments/${p.id}/confirm`);
      setNotice(`Confirmed. ${p.student_name} gets receipt ${r.payment.receipt_no}.`);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setActing(null);
    }
  };
  const turnDown = async (p: Payment) => {
    setActing(p.id);
    setError(null);
    try {
      await api.del(`/teacher/fees/payments/${p.id}`);
      setTurningDown(null);
      setNotice(`Taken away. ${p.student_name} is asked to check with you.`);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setActing(null);
    }
  };

  const owed = (d?.students ?? []).filter((x) => x.status === 'unpaid').sort((a, b) => Number(b.late) - Number(a.late));
  const paid = (d?.students ?? []).filter((x) => x.status === 'paid' || x.status === 'none');
  const t = d?.totals;
  const counts = t
    ? [t.paid > 0 && `${t.paid} paid`, t.unpaid > 0 && `${t.unpaid} to pay`, t.late > 0 && `${t.late} late`, t.waiting > 0 && `${inr(t.waiting)} to confirm`].filter(Boolean).join(' · ')
    : '';
  const names = (people: { display_name: string }[]) =>
    people.length <= 3 ? people.map((x) => x.display_name).join(', ') : `${people.slice(0, 2).map((x) => x.display_name).join(', ')} and ${people.length - 2} more`;

  return (
    <Page>
      <PageHead
        title="Fees"
        lead={s.tuition?.name}
        actions={
          d && (
            <>
              <Button variant="outline" onClick={() => setUpi(true)}>
                <Icon name="wallet-line" className="size-4" />
                {d.upi ? `UPI id: ${d.upi.id}` : 'Add your UPI id'}
              </Button>
              <Button onClick={() => setPicking(true)}>
                <Icon name="add-line" className="size-4" />
                Set fees for a group or course
              </Button>
            </>
          )
        }
      />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="The month before" disabled={!month} onClick={() => month && goTo(shiftMonth(month, -1))}>
          <Icon name="left-line" className="size-4" />
        </Button>
        <p className="min-w-40 text-center font-semibold">{month ? monthName(month) : ''}</p>
        <Button variant="outline" size="icon" aria-label="The month after" disabled={!month || !d || month > d.this_month} onClick={() => month && goTo(shiftMonth(month, 1))}>
          <Icon name="right-line" className="size-4" />
        </Button>
      </div>
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && !turningDown && <Notice>{error}</Notice>}
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-5">
            {d.claims.length > 0 && (
              <section aria-label="To confirm" className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  To confirm <Count n={d.claims.length} />
                </h2>
                <div className="grid grid-cols-1 gap-3 desk:grid-cols-2">
                  {d.claims.map((p) => (
                    <ClaimCard key={p.id} p={p} busy={acting === p.id} onConfirm={() => void confirm(p)} onTurnDown={() => (setError(null), setTurningDown(p))} />
                  ))}
                </div>
              </section>
            )}
            {owed.length > 0 && (
              <StudentList title="Not paid" rows={owed} />
            )}
            {paid.length > 0 && <StudentList title="Paid" rows={paid} />}
            {d.others.length > 0 && (
              <Card aria-label="No longer here">
                <CardHead title="No longer here">
                  <Count n={d.others.length} />
                </CardHead>
                <ul>
                  {d.others.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate font-[550]">{p.student_name}</span>
                        <span className="block text-[0.875rem] text-muted-foreground">
                          {p.status === 'claimed' ? `${inr(p.amount_paise)} to confirm` : `${inr(p.amount_paise)} · ${methodName(p.method)} · Receipt ${p.receipt_no}`}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {d.no_fee.length > 0 && (
              <Card aria-label="No fee yet">
                <CardHead title="No fee yet">
                  <Count n={d.no_fee.length} />
                </CardHead>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-3 border-t border-border px-4 py-3 text-left hover:bg-accent"
                  onClick={() =>
                    setSetting({
                      body: { student_ids: d.no_fee.map((x) => x.id) },
                      label: d.no_fee.length === 1 ? d.no_fee[0].display_name : count(d.no_fee.length, 'student'),
                    })
                  }
                >
                  <Icon name="add-line" className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-[550]">{d.no_fee.length === 1 ? `Set a fee for ${d.no_fee[0].display_name}` : `Set a fee for these ${d.no_fee.length} students`}</span>
                    <span className="block truncate text-[0.875rem] text-muted-foreground">{names(d.no_fee)}</span>
                  </span>
                  <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </Card>
            )}
            {!d.students.length && !d.claims.length && !d.others.length && !d.no_fee.length && (
              <Card>
                <EmptyState icon="wallet-line" title="No students yet">
                  Once students join, set their monthly fee here and keep track of who has paid.
                </EmptyState>
              </Card>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {(t!.expected > 0 || t!.collected > 0) && (
              <Card className="p-4 desk:p-5" aria-label="Paid so far">
                <p className="text-[0.875rem] font-medium text-muted-foreground">Paid so far</p>
                <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-[2rem] font-semibold leading-none tracking-tight tabular-nums">{inr(t!.collected)}</span>
                  {t!.expected > 0 && <span className="text-sm font-semibold text-muted-foreground tabular-nums">of {inr(t!.expected)}</span>}
                </p>
                {t!.expected > 0 && <Progress value={t!.collected / t!.expected} label="Paid so far" className="mt-3" />}
                {counts && <p className="mt-3 text-[0.875rem] text-muted-foreground">{counts}</p>}
              </Card>
            )}
            {!d.upi && (
              <button type="button" onClick={() => setUpi(true)} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-accent">
                <Icon name="wallet-line" className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block font-[550]">Add your UPI id</span>
                  <span className="block text-[0.875rem] text-muted-foreground">Parents can then pay you from the app</span>
                </span>
                <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!turningDown}
        onOpenChange={(o) => !o && setTurningDown(null)}
        title="Not received?"
        confirm="Not received"
        destructive
        busy={!!turningDown && acting === turningDown.id}
        error={error}
        onConfirm={() => turningDown && void turnDown(turningDown)}
      >
        {turningDown && (
          <p>
            {turningDown.student_name} said they paid {inr(turningDown.amount_paise)} for {monthName(turningDown.month)}. If it has not reached you, this takes it away and tells
            them to check with you.
          </p>
        )}
      </ConfirmDialog>
      {picking && (
        <TargetDialog
          noFee={d?.no_fee ?? []}
          onClose={() => setPicking(false)}
          onPick={(target) => {
            setPicking(false);
            setSetting(target);
          }}
        />
      )}
      {setting && (
        <SetFeeDialog
          target={setting}
          onClose={() => setSetting(null)}
          onSaved={async (text) => {
            setSetting(null);
            setNotice(text);
            await refresh();
          }}
        />
      )}
      {upi && d && (
        <UpiDialog
          now={d.upi}
          onClose={() => setUpi(false)}
          onSaved={async (text) => {
            setUpi(false);
            setNotice(text);
            await refresh();
          }}
        />
      )}
    </Page>
  );
}

function StudentList({ title, rows }: { title: string; rows: FeeMonth['students'] }) {
  return (
    <Card aria-label={title}>
      <CardHead title={title}>
        <Count n={rows.length} />
      </CardHead>
      <ul>
        {rows.map((x) => {
          const line = monthLine(x);
          return (
            <li key={x.id} className="border-t border-border">
              <Link to={feeStudentPath(x.id, x.display_name)} className="flex items-center gap-3 px-4 py-2.5 no-underline hover:bg-accent">
                <Avatar name={x.display_name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-[550]">
                    {x.display_name}
                    {!x.active && ' (turned off)'}
                  </span>
                  <span className={cn('block truncate text-[0.875rem]', toneClass[line.tone])}>{line.text}</span>
                </span>
                <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** A payment a student says they made by UPI: who, how much, for which month, the reference they gave, and the two answers. */
function ClaimCard({ p, busy, onConfirm, onTurnDown }: { p: Payment; busy: boolean; onConfirm: () => void; onTurnDown: () => void }) {
  const at = parseTime(p.created_at);
  return (
    <Card className="flex flex-col gap-1 p-4">
      <div className="flex items-start justify-between gap-3">
        {p.student_id ? (
          <Link to={feeStudentPath(p.student_id, p.student_name)} className="font-semibold no-underline hover:underline">
            {p.student_name}
          </Link>
        ) : (
          <p className="font-semibold">{p.student_name}</p>
        )}
        <p className="text-[1.0625rem] font-semibold tabular-nums">{inr(p.amount_paise)}</p>
      </div>
      <p className="text-sm text-muted-foreground">{[`Says they paid by UPI for ${monthName(p.month)}`, at && dayWord(at)].filter(Boolean).join(' · ')}</p>
      {p.reference && <p className="font-mono text-[0.875rem] font-semibold">Reference {p.reference}</p>}
      <p className="mt-2 text-[0.875rem] text-muted-foreground">Check your UPI app or bank for it first.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button busy={busy} onClick={onConfirm}>
          Confirm
        </Button>
        <Button variant="outline" disabled={busy} onClick={onTurnDown}>
          Not received
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- one student's fees

export function FeeStudentPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const loc = useLocation();
  const navigate = useNavigate();
  const s = useSession();
  const qc = useQueryClient();
  const key = ['teacher', s.tuitionId, 'fees-student', id];
  const page = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.get<FeeStudent>(`/teacher/fees/students/${id}`, { signal }),
    enabled: !!s.tuitionId && !!id,
    refetchInterval: 60_000,
  });
  const d = page.data;
  const name = d?.student.display_name ?? params.get('name') ?? 'Student';
  const back: BackTo = (loc.state as { back?: BackTo } | null)?.back ?? { to: '/t/fees', label: 'Fees' };
  const [dialog, setDialog] = useState<'fee' | 'record' | null>(null);
  const [turningDown, setTurningDown] = useState<Payment | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useTitle(`Fees · ${name}`);
  const refresh = () => qc.invalidateQueries({ queryKey: ['teacher', s.tuitionId] });
  const receiptPath = (p: Payment) => `/t/fees/students/${id}/receipts/${p.id}`;

  const confirm = async (p: Payment) => {
    setActing(p.id);
    setError(null);
    try {
      await api.post(`/teacher/fees/payments/${p.id}/confirm`);
      await refresh();
      navigate(receiptPath(p));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setActing(null);
    }
  };
  const turnDown = async (p: Payment) => {
    setActing(p.id);
    setError(null);
    try {
      await api.del(`/teacher/fees/payments/${p.id}`);
      setTurningDown(null);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setActing(null);
    }
  };

  const claims = d?.payments.filter((p) => p.status === 'claimed') ?? [];
  const receipts = d?.payments.filter((p) => p.status === 'confirmed') ?? [];
  const unpaid = d?.owing.filter((m) => m.status === 'unpaid') ?? [];

  return (
    <Page>
      <PageHead
        back={back}
        title="Fees"
        lead={name}
        actions={
          d && (
            <Button onClick={() => (setError(null), setDialog('record'))}>
              <Icon name="add-line" className="size-4" />
              Record a payment
            </Button>
          )
        }
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && !turningDown && !dialog && <Notice>{error}</Notice>}
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-5">
            {claims.map((p) => (
              <ClaimCard key={p.id} p={{ ...p, student_name: name }} busy={acting === p.id} onConfirm={() => void confirm(p)} onTurnDown={() => (setError(null), setTurningDown(p))} />
            ))}
            <Card aria-label="Months">
              <CardHead title="Months" />
              {d.months.length ? (
                <ul>
                  {d.months.map((m) => {
                    const line = monthLine(m);
                    return (
                      <li key={m.month} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                        <span className="font-[550]">{monthName(m.month)}</span>
                        <span className={cn('text-right text-[0.875rem]', toneClass[line.tone])}>{line.text}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">Nothing owed or paid yet.</p>
              )}
            </Card>
            {receipts.length > 0 && (
              <Card aria-label="Payments">
                <CardHead title="Payments">
                  <Count n={receipts.length} />
                </CardHead>
                <ul>
                  {receipts.map((p) => (
                    <li key={p.id} className="border-t border-border">
                      <Link to={receiptPath(p)} className="flex items-center gap-3 px-4 py-2.5 no-underline hover:bg-accent">
                        <Icon name="file-line" className="size-5 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-[550]">
                            {inr(p.amount_paise)} · {monthName(p.month)}
                          </span>
                          <span className="block text-[0.875rem] text-muted-foreground">
                            {methodName(p.method)} · {shortDate(dayOf(p.paid_on))} · Receipt {p.receipt_no}
                          </span>
                        </span>
                        <Icon name="right-line" className="size-4 shrink-0 text-muted-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <Card className="p-4">
              <p className="text-[0.875rem] font-medium text-muted-foreground">Monthly fee</p>
              <p className="mt-1 text-[1.375rem] font-semibold tabular-nums">{d.fee == null ? (d.set ? 'No fee now' : 'No fee set') : `${inr(d.fee)} a month`}</p>
              {d.fee != null && d.due_day != null && <p className="mt-0.5 text-[0.875rem] text-muted-foreground">Due on {ordinalDay(d.due_day)} of each month</p>}
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setDialog('fee')}>
                {d.fee == null ? 'Set a monthly fee' : 'Change the fee'}
              </Button>
            </Card>
            {d.left > 0 && (
              <Card className="p-4">
                <p className={cn('text-[1.75rem] font-semibold leading-tight tabular-nums', d.owing.some((m) => m.late) && 'text-destructive-text')}>{inr(d.left)}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">still to pay for {monthsList(unpaid.map((m) => m.month))}</p>
                <Button
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={async () => {
                    const ok = await copyText(feeReminder({ student: name, owing: unpaid, upi: d.upi, tuition: s.tuition?.name ?? '' }));
                    setNotice(ok ? 'The message is copied. Paste it into WhatsApp or a message to the parents.' : null);
                    setError(ok ? null : 'The browser would not copy it. Try again.');
                  }}
                >
                  <Icon name="copy-line" className="size-4" />
                  Copy a reminder for the parents
                </Button>
              </Card>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!turningDown}
        onOpenChange={(o) => !o && setTurningDown(null)}
        title="Not received?"
        confirm="Not received"
        destructive
        busy={!!turningDown && acting === turningDown.id}
        error={error}
        onConfirm={() => turningDown && void turnDown(turningDown)}
      >
        {turningDown && (
          <p>
            {name} said they paid {inr(turningDown.amount_paise)} for {monthName(turningDown.month)}. If it has not reached you, this takes it away and tells them to check with you.
          </p>
        )}
      </ConfirmDialog>
      {d && dialog === 'fee' && (
        <SetFeeDialog
          target={{ body: { student_ids: [d.student.id] }, label: name, fee: d.fee, dueDay: d.due_day }}
          onClose={() => setDialog(null)}
          onSaved={async (text) => {
            setDialog(null);
            setNotice(text);
            await refresh();
          }}
        />
      )}
      {d && dialog === 'record' && (
        <RecordDialog
          d={d}
          onClose={() => setDialog(null)}
          onSaved={async (p) => {
            setDialog(null);
            await refresh();
            navigate(receiptPath(p));
          }}
        />
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- dialogs

/** Who a fee is for: the students with none yet, or a group or a course with people in it. */
function TargetDialog({ noFee, onClose, onPick }: { noFee: FeeMonth['no_fee']; onClose: () => void; onPick: (t: FeeTarget) => void }) {
  const s = useSession();
  const home = useTeacherHome();
  const options: { key: string; label: string; n: number; target: FeeTarget }[] = [];
  if (noFee.length)
    options.push({ key: 'nofee', label: 'Everyone with no fee yet', n: noFee.length, target: { body: { student_ids: noFee.map((x) => x.id) }, label: `${count(noFee.length, 'student')} with no fee` } });
  for (const g of home.data?.groups ?? []) {
    if (!g.students) continue;
    const label = groupName(g.class_level, g.subject, s.levels);
    options.push({ key: `g:${g.class_level}:${g.subject_id}`, label, n: g.students, target: { body: { class_level: g.class_level, subject_id: g.subject_id }, label } });
  }
  for (const c of home.data?.courses ?? []) {
    if (!c.people) continue;
    options.push({ key: `c:${c.id}`, label: c.name, n: c.people, target: { body: { course_id: c.id }, label: c.name } });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={options.length || home.isPending ? 'Set a fee for' : 'No students yet'} description={options.length ? "Everyone in it gets the same monthly fee. You can change one student's on their page." : undefined}>
        {home.isPending ? (
          <LoadingRows rows={3} />
        ) : !options.length ? (
          <p className="text-sm text-muted-foreground">Add students to a group or a course first. Then their fee can be set here.</p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {options.map((o) => (
              <li key={o.key}>
                <button type="button" onClick={() => onPick(o.target)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-2.5 text-left hover:bg-accent">
                  <span className="font-[550]">{o.label}</span>
                  <span className="text-[0.875rem] text-muted-foreground tabular-nums">{count(o.n, 'student')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A monthly fee from this month or the next on, due on a day from 1 to 28. A fee of 0 stops it. */
function SetFeeDialog({ target, onClose, onSaved }: { target: FeeTarget; onClose: () => void; onSaved: (text: string) => Promise<void> }) {
  const [fee, setFee] = useState(target.fee ? String(Math.floor(target.fee / 100)) : '');
  const [due, setDue] = useState(String(target.dueDay ?? 5));
  const [next, setNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = monthNow();
  const rupees = fee.trim() === '' ? null : Number(fee.trim());
  const save = async () => {
    const dueDay = Number(due.trim());
    if (rupees == null || !Number.isInteger(rupees) || rupees < 0) return setError('Write the monthly fee in rupees, like 1500.');
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) return setError('The fee can be due on a day from 1 to 28.');
    setBusy(true);
    setError(null);
    try {
      const r = await api.put<{ students: number }>('/teacher/fees/rates', { ...target.body, fee_paise: rupees * 100, due_day: dueDay, from: next ? shiftMonth(now, 1) : now });
      await onSaved(
        rupees === 0
          ? `No fee for ${target.label} from ${monthName(next ? shiftMonth(now, 1) : now)}.`
          : `${inr(rupees * 100)} a month for ${r.students === 1 ? target.label : count(r.students, 'student')}, from ${monthName(next ? shiftMonth(now, 1) : now)}.`,
      );
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={target.fee == null ? 'Set a fee' : 'Change the fee'} description={target.label}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field id="fee" label="Monthly fee">
              <Input id="fee" inputMode="numeric" placeholder="Rupees, like 1500" maxLength={6} autoFocus value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field id="due" label="Due on day">
              <Input id="due" inputMode="numeric" placeholder="1 to 28" maxLength={2} value={due} onChange={(e) => setDue(e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>
          <p className="-mt-2 text-[0.875rem] text-muted-foreground">The day of the month it is due, from 1 to 28, so every month has it.</p>
          <div>
            <p className="mb-1.5 text-[0.875rem] font-medium">Starting</p>
            <Tabs value={next ? 'next' : 'this'} onValueChange={(v) => setNext(v === 'next')}>
              <TabList>
                <Tab value="this">{monthName(now)}</Tab>
                <Tab value="next">{monthName(shiftMonth(now, 1))}</Tab>
              </TabList>
            </Tabs>
            <p className="mt-2 text-[0.875rem] text-muted-foreground">
              {rupees === 0 ? 'No fee from then on. The months before keep the fee they had.' : 'The months before keep the fee they had. Nothing is owed for a month before a student joined.'}
            </p>
          </div>
          {error && <Notice>{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy} variant={rupees === 0 ? 'destructive' : 'primary'}>
              {rupees == null ? 'Save' : rupees === 0 ? 'Stop the fee' : `Save ${inr(rupees * 100)} a month`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A payment the tutor has received: the month it is for (the oldest one owed first), the amount, how and when, and a note. */
function RecordDialog({ d, onClose, onSaved }: { d: FeeStudent; onClose: () => void; onSaved: (p: Payment) => Promise<void> }) {
  const owedMonths = d.months.filter((m) => m.status === 'unpaid' || m.status === 'claimed');
  const rowOf = (m: string): MonthRow | undefined => d.months.find((x) => x.month === m);
  const amountFor = (m: string) => {
    const r = rowOf(m);
    const paise = !r ? (d.fee ?? 0) : r.status === 'paid' || r.status === 'none' ? 0 : r.left;
    return paise > 0 ? String(Math.floor(paise / 100)) : '';
  };
  const first = owedMonths.length ? owedMonths[owedMonths.length - 1].month : d.this_month;
  const [month, setMonth] = useState(first);
  const [amount, setAmount] = useState(() => amountFor(first));
  const [method, setMethod] = useState<'cash' | 'upi' | 'other'>('cash');
  const [paidOn, setPaidOn] = useState(d.today);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choices = [...new Set([...owedMonths.map((m) => m.month), d.this_month, shiftMonth(d.this_month, 1), shiftMonth(d.this_month, -1)])].sort((a, b) => b.localeCompare(a));
  const rupees = amount.trim() === '' ? null : Number(amount);
  const earliest = (() => {
    const t = dayOf(d.today);
    return `${t.getFullYear() - 2}-${String(t.getMonth() + 1).padStart(2, '0')}-01`;
  })();
  const save = async () => {
    if (rupees == null || !Number.isInteger(rupees) || rupees <= 0) return setError('Write the amount in rupees, like 1500.');
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ payment: Payment }>('/teacher/fees/payments', {
        student_id: d.student.id,
        month,
        amount_paise: rupees * 100,
        method,
        paid_on: paidOn,
        ...(note.trim() ? { reference: note.trim() } : {}),
      });
      await onSaved(r.payment);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record a payment" description={d.student.display_name}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field id="pay-month" label="For">
            <Select
              id="pay-month"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setAmount(amountFor(e.target.value));
              }}
            >
              {choices.map((m) => {
                const r = rowOf(m);
                return (
                  <option key={m} value={m}>
                    {monthName(m)}
                    {r ? ` · ${monthLine(r).text}` : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
          {rowOf(month)?.status === 'claimed' && <Notice tone="neutral">The student said they paid this month by UPI. Saving confirms their payment.</Notice>}
          <div className="grid grid-cols-2 gap-3">
            <Field id="pay-amount" label="Amount">
              <Input id="pay-amount" inputMode="numeric" placeholder="Rupees, like 1500" maxLength={7} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field id="pay-day" label="Paid on">
              <Input id="pay-day" type="date" min={earliest} max={d.today} value={paidOn} onChange={(e) => e.target.value && setPaidOn(e.target.value)} />
            </Field>
          </div>
          <div>
            <p className="mb-1.5 text-[0.875rem] font-medium">Paid by</p>
            <Tabs value={method} onValueChange={(v) => setMethod(v as 'cash' | 'upi' | 'other')}>
              <TabList>
                <Tab value="cash">Cash</Tab>
                <Tab value="upi">UPI</Tab>
                <Tab value="other">Other</Tab>
              </TabList>
            </Tabs>
          </div>
          <Field id="pay-note" label="Note">
            <Input id="pay-note" placeholder="UPI reference or a note (optional)" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              {rupees == null || rupees <= 0 ? 'Save' : `Save ${inr(rupees * 100)}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The UPI id parents pay to, and the name their UPI app shows. */
function UpiDialog({ now, onClose, onSaved }: { now: FeeMonth['upi']; onClose: () => void; onSaved: (text: string) => Promise<void> }) {
  const [id, setId] = useState(now?.id ?? '');
  const [name, setName] = useState(now?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const save = async (remove = false) => {
    if (!remove && !id.trim()) return setError('Write your UPI id, like priya@okaxis.');
    setBusy(true);
    setError(null);
    try {
      await api.put('/teacher/fees/upi', remove ? { upi_id: '' } : { upi_id: id.trim(), upi_name: name.trim() });
      await onSaved(remove ? 'The UPI id is taken away.' : 'UPI id saved. Students can now pay you from the app.');
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <>
      <Dialog open={!removing} onOpenChange={(o) => !o && onClose()}>
        <DialogContent title="Your UPI id" description="Parents pay this UPI id from their own UPI app, and the money goes straight to you. The app never holds it.">
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field id="upi-id" label="UPI id">
              <Input id="upi-id" type="email" autoFocus placeholder="priya@okaxis" maxLength={120} value={id} onChange={(e) => setId(e.target.value)} />
            </Field>
            <Field id="upi-name" label="Name shown" hint="The name is what the payer's UPI app shows. Left empty, it is the tuition's name.">
              <Input id="upi-name" placeholder="Optional" maxLength={50} value={name} aria-describedby="upi-name-hint" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Notice tone="info">
              Students and parents see this UPI id. If it has your phone number in it, like 98xxxxxx10@ybl, they see your number. A UPI id with your name keeps your number private.
            </Notice>
            {error && <Notice>{error}</Notice>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {now && (
                <Button variant="ghost" className="mr-auto text-destructive-text" disabled={busy} onClick={() => setRemoving(true)}>
                  Take the UPI id away
                </Button>
              )}
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" busy={busy}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing}
        onOpenChange={(o) => !o && setRemoving(false)}
        title="Take the UPI id away?"
        confirm="Take it away"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void save(true)}
      >
        <p>Students then cannot pay you from the app. Payments already made stay.</p>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- a receipt

/** A page with a paper on it, to print or save as a PDF: the bar across the top, the paper, and a line under the bar. */
export function PaperPage({ back, actions, note, children }: { back: BackTo; actions?: ReactNode; note: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted print:bg-white">
      <div className="sticky top-0 z-[1] flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 print:hidden desk:px-8">
        <Link to={back.to} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <Icon name="left-line" className="size-4" />
          Back to {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      <p className="px-4 pt-4 text-center text-[0.875rem] text-muted-foreground print:hidden">{note}</p>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[52rem] px-4 py-6 outline-none print:max-w-none print:p-0">
        {children}
      </main>
    </div>
  );
}

export function FeeReceiptPage() {
  const { id, pid } = useParams();
  const s = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const page = useQuery({
    queryKey: ['teacher', s.tuitionId, 'fees-student', id],
    queryFn: ({ signal }) => api.get<FeeStudent>(`/teacher/fees/students/${id}`, { signal }),
    enabled: !!s.tuitionId && !!id,
  });
  const d = page.data;
  const p = d?.payments.find((x) => x.id === pid && x.status === 'confirmed');
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTitle(p ? `Receipt ${p.receipt_no}` : 'Receipt');
  const back = { to: feeStudentPath(id ?? '', d?.student.display_name ?? ''), label: d?.student.display_name ?? 'the fees' };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/teacher/fees/payments/${pid}`);
      await qc.invalidateQueries({ queryKey: ['teacher', s.tuitionId] });
      navigate(back.to, { replace: true });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <PaperPage
      back={back}
      note="This is the receipt parents get, on white whatever your screen shows. In the print box, choose your printer, or Save as PDF to send it."
      actions={
        p && (
          <>
            <Button variant="ghost" className="text-destructive-text" onClick={() => setRemoving(true)}>
              Take this payment away
            </Button>
            <Button onClick={() => window.print()}>
              <Icon name="print-line" className="size-4" />
              Print or save as PDF
            </Button>
          </>
        )
      }
    >
      {page.isPending ? (
        <Card className="mx-auto max-w-[30rem]">
          <LoadingRows rows={5} />
        </Card>
      ) : !d ? (
        <Card className="mx-auto max-w-[30rem]">
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : !p ? (
        <Card className="mx-auto max-w-[30rem] p-6 text-sm text-muted-foreground">This payment is not here any more.</Card>
      ) : (
        <ReceiptSheet p={p} tuition={s.tuition?.name ?? ''} classLevel={d.student.class_level} levels={s.levels} />
      )}
      {p && (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title="Take this payment away?"
          confirm="Take it away"
          destructive
          busy={busy}
          error={error}
          onConfirm={() => void remove()}
        >
          <p>
            For a payment recorded by mistake. {inr(p.amount_paise)} for {monthName(p.month)} is then owed again, and receipt {p.receipt_no} is not given to another payment.
          </p>
        </ConfirmDialog>
      )}
    </PaperPage>
  );
}
