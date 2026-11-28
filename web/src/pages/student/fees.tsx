// The student's fees: the month owed first, how much and by when, and how to pay it by UPI (the tutor's own UPI id, paid from the
// payer's own UPI app), then "I have paid", which the tutor confirms. Every month owed or paid, and the receipts. The app never holds
// money and never learns whether a UPI payment went through. The phone app's StudentFeesScreen (app/lib/features/student/fees_screen.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { ReceiptSheet } from '@/components/receipt';
import { Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { canPayHere, copyText, dueDay, methodName, monthLine, monthName, payNote, payRequest, upiLink, type MonthTone, type MyFees, type Owing, type Payment } from '@/lib/fees';
import { dayOf, inr, shortDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { PaperPage } from '../tutor/fees';

const toneClass: Record<MonthTone, string> = { paid: 'text-success-text', waiting: 'text-warning-text', late: 'text-destructive-text', owed: 'text-muted-foreground' };

function useMyFees() {
  const s = useSession();
  return useQuery({
    queryKey: ['student', s.tuitionId, 'fees'],
    queryFn: ({ signal }) => api.get<MyFees>('/student/fees', { signal }),
    enabled: !!s.tuitionId,
    // The tutor confirms at any time.
    refetchInterval: 60_000,
  });
}

export function StudentFeesPage() {
  const s = useSession();
  const qc = useQueryClient();
  const page = useMyFees();
  const d = page.data;
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<Owing | null>(null);
  const [takingBack, setTakingBack] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useTitle('Fees');
  const me = s.user?.display_name?.trim() ?? '';
  const refresh = () => qc.invalidateQueries({ queryKey: ['student', s.tuitionId] });

  const first = d?.owing[0] ?? null;
  const claim = first ? d!.payments.find((p) => p.status === 'claimed' && p.month === first.month) : undefined;
  const receipts = d?.payments.filter((p) => p.status === 'confirmed') ?? [];

  const paid = async (m: Owing, reference: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/student/fees/paid', { month: m.month, ...(reference ? { reference } : {}) });
      setPaying(null);
      setNotice('Marked as paid. It waits for your tutor to confirm it.');
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const takeBack = async (p: Payment) => {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/student/fees/claims/${p.id}`);
      setTakingBack(null);
      setNotice(null);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page className="max-w-4xl">
      <PageHead title="Fees" lead={d?.tuition.name ?? s.tuition?.name} />
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && !paying && !takingBack && <Notice>{error}</Notice>}
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : !d.owing.length && !d.months.length && !receipts.length ? (
        <Card>
          <EmptyState icon="wallet-line" title="No fees here">
            Your tutor has not set a fee in the app.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* Nothing owed: said plainly where the amount to pay would be, so this side of the page is never empty. */}
            {!first && (
              <Card className="flex items-center gap-4 p-5 desk:p-6">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-success-soft text-success-text">
                  <Icon name="check-line" className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">Nothing to pay now</span>
                  <span className="block text-sm text-muted-foreground">Every fee so far is paid. A new one shows up here.</span>
                </span>
              </Card>
            )}
            {first && (
              <Card className="p-4 desk:p-5">
                <p className="text-[0.75rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{monthName(first.month)}</p>
                <p className={cn('mt-2 text-[2rem] font-semibold leading-none tracking-tight tabular-nums', first.late && !claim && 'text-destructive-text')}>{inr(first.left)}</p>
                {first.due_on && (
                  <p className={cn('mt-1.5 text-sm', first.late && !claim ? 'text-destructive-text' : 'text-muted-foreground')}>
                    {first.late ? 'Was due' : 'Due'} {dueDay(first.due_on)}
                  </p>
                )}
                {claim ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <Notice tone="neutral">
                      You said you paid {inr(claim.amount_paise)} on {shortDate(dayOf(claim.paid_on))}. It waits for your tutor to confirm it.
                    </Notice>
                    <Button variant="ghost" size="sm" className="self-start" onClick={() => (setError(null), setTakingBack(claim))}>
                      Take it back
                    </Button>
                  </div>
                ) : !d.upi ? (
                  <p className="mt-4 text-sm text-muted-foreground">Pay your tutor at the class. They will mark it here.</p>
                ) : (
                  <Button size="lg" className="mt-4 w-full" onClick={() => (setError(null), setPaying(first))}>
                    I have paid {inr(first.left)}
                  </Button>
                )}
              </Card>
            )}
            {first && !claim && d.upi && first.status === 'unpaid' && (
              <Card aria-label="Pay by UPI" className="p-4 desk:p-5">
                <p className="font-semibold">Pay by UPI</p>
                <p className="mt-1 text-sm text-muted-foreground">Pay {inr(first.left)} from any UPI app to your tutor&rsquo;s UPI id. The money goes straight to them.</p>
                <div className="mt-3 flex gap-2">
                  <p className="flex h-10 min-w-0 flex-1 items-center truncate rounded-md bg-muted px-3 font-mono text-[1rem]">{d.upi.id}</p>
                  <Button
                    variant="outline"
                    className="h-10"
                    onClick={async () => {
                      setCopied(await copyText(d.upi!.id));
                    }}
                  >
                    <Icon name={copied ? 'check-line' : 'copy-line'} className="size-4" />
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
                  The UPI app shows the name {d.upi.name}. Add the note &ldquo;{payNote(me, first.month)}&rdquo; so your tutor knows the payment.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {canPayHere() && (
                    <a
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium no-underline hover:bg-accent"
                      href={upiLink({ id: d.upi.id, name: d.upi.name ?? '', paise: first.left, note: payNote(me, first.month) })}
                    >
                      <Icon name="share-forward-line" className="size-4" />
                      Pay in a UPI app on this phone
                    </a>
                  )}
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const ok = await copyText(payRequest({ student: me, month: first.month, paise: first.left, upi: d.upi!, tuition: d.tuition.name }));
                      setNotice(ok ? 'The details are copied. Paste them into WhatsApp or a message to a parent.' : null);
                      setError(ok ? null : 'The browser would not copy it. Try again.');
                    }}
                  >
                    <Icon name="copy-line" className="size-4" />
                    Copy the details for a parent
                  </Button>
                </div>
                <p className="mt-3 text-[0.875rem] text-muted-foreground">Once the money has gone, click I have paid. Your tutor checks it and confirms.</p>
              </Card>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {d.months.length > 0 && (
              <Card aria-label="Months">
                <CardHead title="Months" />
                <ul>
                  {d.months.map((m) => {
                    const line = monthLine(m, true);
                    return (
                      <li key={m.month} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                        <span className="font-[550]">{monthName(m.month)}</span>
                        <span className={cn('text-right text-[0.875rem]', toneClass[line.tone])}>{line.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
            {receipts.length > 0 && (
              <Card aria-label="Receipts">
                <CardHead title="Receipts">
                  <Count n={receipts.length} />
                </CardHead>
                <ul>
                  {receipts.map((p) => (
                    <li key={p.id} className="border-t border-border">
                      <Link to={`/s/fees/receipts/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 no-underline hover:bg-accent">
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
        </div>
      )}
      {paying && <PaidDialog m={paying} busy={busy} error={error} onClose={() => setPaying(null)} onPaid={(ref) => void paid(paying, ref)} />}
      <ConfirmDialog
        open={!!takingBack}
        onOpenChange={(o) => !o && setTakingBack(null)}
        title="Take it back?"
        confirm="Take it back"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => takingBack && void takeBack(takingBack)}
      >
        <p>For a payment marked by mistake. Your tutor is no longer asked to confirm it.</p>
      </ConfirmDialog>
    </Page>
  );
}

/** "I have paid": with the UPI reference number if they have it. */
function PaidDialog({ m, busy, error, onClose, onPaid }: { m: Owing; busy: boolean; error: string | null; onClose: () => void; onPaid: (reference: string) => void }) {
  const [ref, setRef] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Paid ${inr(m.left)}?`} description="Your tutor checks that it reached them, then confirms it.">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onPaid(ref.trim());
          }}
        >
          <Field id="paid-ref" label="UPI reference number" hint="Optional. It is the 12-digit number the UPI app shows after paying.">
            <Input id="paid-ref" autoFocus inputMode="numeric" maxLength={60} value={ref} aria-describedby="paid-ref-hint" onChange={(e) => setRef(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Yes, I have paid
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StudentReceiptPage() {
  const { pid } = useParams();
  const s = useSession();
  const navigate = useNavigate();
  const page = useMyFees();
  const p = page.data?.payments.find((x) => x.id === pid && x.status === 'confirmed');
  useTitle(p ? `Receipt ${p.receipt_no}` : 'Receipt');
  return (
    <PaperPage
      back={{ to: '/s/fees', label: 'Fees' }}
      note="On white whatever your screen shows. In the print box, choose your printer, or Save as PDF to keep it."
      actions={
        p && (
          <Button onClick={() => window.print()}>
            <Icon name="print-line" className="size-4" />
            Print or save as PDF
          </Button>
        )
      }
    >
      {page.isPending ? (
        <Card className="mx-auto max-w-[30rem]">
          <LoadingRows rows={5} />
        </Card>
      ) : !page.data ? (
        <Card className="mx-auto max-w-[30rem]">
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : !p ? (
        <Card className="mx-auto flex max-w-[30rem] flex-col items-start gap-3 p-6 text-sm text-muted-foreground">
          This receipt is not here any more.
          <Button variant="outline" size="sm" onClick={() => navigate('/s/fees')}>
            Back to Fees
          </Button>
        </Card>
      ) : (
        <ReceiptSheet p={p} tuition={page.data.tuition.name} classLevel={s.classLevel} levels={s.levels} />
      )}
    </PaperPage>
  );
}
