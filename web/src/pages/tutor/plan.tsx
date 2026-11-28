// The plan and the AI credit. Every feature works on every plan; a plan sets how many students and tutors a tuition can have and how
// much AI comes with it each month. A plan is bought by UPI: the owner pays the developer's UPI id with the tuition's code in the note,
// says so, and the plan starts once the payment is checked. The phone app's PlanScreen, BuyPlanScreen and CreditScreen
// (app/lib/features/teacher/plan_screens.dart, credit_screens.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { canPayHere, copyText, upiLink } from '@/lib/fees';
import { count, dayOf, inr, longDate, nearDay, parseTime, shortDate, time, when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { planTitle, usePlan, useTeacherHome, type PlanName, type PlanOffer, type PlanPage, type PlanRequest } from '@/lib/teacher';

const SIZE: Record<string, number> = { free: 0, basic: 1, pro: 2 };

/** Why a plan cannot be bought here and now, or null when it can. */
function whyNot(d: PlanPage, plan: PlanName): string | null {
  if (plan === 'free') return 'Free needs nothing bought.';
  if (!d.pay.open || !d.pay.for_sale.includes(plan)) return 'Plans go on sale soon.';
  if (!d.pay.here) return d.pay.where === 'web' ? 'Plans are bought in the web version of the app, in a browser.' : 'Plans are bought in the app on a phone.';
  if (!d.owner) return "Only the tuition's owner can buy a plan.";
  if ((SIZE[d.plan.name] ?? 0) > (SIZE[plan] ?? 0)) return `You can move to ${planTitle(plan)} after ${planTitle(d.plan.name)} ends.`;
  return null;
}

const lastDay = (ymd: string | null | undefined) => (ymd ? longDate(dayOf(ymd)) : '');

export function PlanPage() {
  const s = useSession();
  const page = usePlan();
  const home = useTeacherHome();
  const [buying, setBuying] = useState<PlanOffer | null>(null);
  const [sent, setSent] = useState<PlanRequest | null>(null);
  useTitle('Plan');
  const d = page.data;
  const credit = home.data?.credit;
  const pages = (paise: number) => (credit && credit.page_paise > 0 ? Math.floor(paise / credit.page_paise) : null);
  const mine = d?.plans.find((p) => p.name === d.plan.name);
  const balance = d?.ai?.balance_paise ?? credit?.balance_paise ?? 0;

  return (
    <Page>
      <PageHead title="Plan" lead={s.tuition?.name} actions={<Link to="/t/credit" className={buttonVariants({ variant: 'outline' })}>AI credit</Link>} />
      {sent && (
        <Notice tone="success">
          Payment sent: {planTitle(sent.plan)}, {count(sent.months, 'month')}, {inr(sent.amount_paise)}, code {sent.code}. Your plan starts once the payment is checked.
        </Notice>
      )}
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
          <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[22rem_minmax(0,1fr)]">
            <Card aria-label="Your plan">
              <div className="px-4 pt-4 pb-3 desk:px-5">
                <p className="text-[0.875rem] font-medium text-muted-foreground">Your plan</p>
                <p className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-tight">{planTitle(d.plan.name)}</p>
                <p className="text-sm text-muted-foreground">{d.plan.name === 'free' ? 'Free, for as long as you like' : `Until ${lastDay(d.plan.last_day)}`}</p>
              </div>
              <ul>
                <Use icon="group-line" what="Students" used={d.used?.students ?? 0} room={mine?.students ?? 0} />
                <Use icon="user-add-line" what="Tutors" used={d.used?.tutors ?? 0} room={mine?.tutors ?? 0} />
                <li className="flex items-center gap-3 border-t border-border px-4 py-3 desk:px-5">
                  <Icon name="sparkles-line" className="size-[1.125rem] shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-[550]">AI left</span>
                    <span className="block text-[0.875rem] text-muted-foreground">
                      {[pages(balance) != null && `about ${count(pages(balance)!, 'page')}`, d.plan.next_month_on && `more on ${shortDate(dayOf(d.plan.next_month_on))}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{inr(balance)}</span>
                </li>
              </ul>
            </Card>
            <div className="flex min-w-0 flex-col gap-4">
              {d.plan.lapsed && (
                <Notice tone="neutral">
                  Your {planTitle(d.plan.bought ?? 'basic')} plan has ended, so you are on Free. Everyone stays in and nothing is deleted. Adding students or tutors past Free&rsquo;s
                  room waits until you buy a plan again.
                </Notice>
              )}
              <ul aria-label="Plans" className="grid gap-3 desk:grid-cols-3">
                {d.plans.map((o) => {
                  const why = whyNot(d, o.name);
                  const current = o.name === d.plan.name;
                  const waiting = (d.waiting ?? []).filter((w) => w.plan === o.name).reduce((n, w) => n + w.amount_paise, 0);
                  return (
                    <PlanCard key={o.name} o={o} current={current} pages={pages}>
                      {o.name !== 'free' && !why ? (
                        <>
                          {waiting > 0 && (
                            <p className="text-[0.875rem] text-muted-foreground">
                              {inr(waiting)} you paid for {planTitle(o.name)} is waiting to be checked. Paying again adds more months.
                            </p>
                          )}
                          <Button variant={current ? 'outline' : 'primary'} onClick={() => setBuying(o)}>
                            {current ? 'Add months' : `Move to ${planTitle(o.name)}`}
                          </Button>
                        </>
                      ) : (
                        o.name !== 'free' && !current && <p className="text-[0.875rem] text-muted-foreground">{why}</p>
                      )}
                    </PlanCard>
                  );
                })}
              </ul>
              <p className="text-[0.875rem] text-muted-foreground">
                Everything in AnyTutor works on every plan. A plan starts the day its payment is checked. When it ends, you are on Free again: nobody is turned off and nothing is
                deleted.
              </p>
            </div>
          </div>
          {!!d.waiting?.length && (
            <Card aria-label="Waiting to be checked">
              <CardHead title="Waiting to be checked">
                <Count n={d.waiting.length} />
              </CardHead>
              <ul>
                {d.waiting.map((w) => (
                  <li key={w.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                    <Icon name="time-line" className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-[550]">
                        {planTitle(w.plan)}, {count(w.months, 'month')} · {inr(w.amount_paise)}
                      </span>
                      <span className="block text-[0.875rem] text-muted-foreground">
                        Sent {when(parseTime(w.created_at)!)} · {w.code}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
      {buying && d && (
        <BuyDialog
          d={d}
          o={buying}
          onClose={() => setBuying(null)}
          onSent={(r) => {
            setBuying(null);
            setSent(r);
          }}
        />
      )}
    </Page>
  );
}

function Use({ icon, what, used, room }: { icon: IconName; what: string; used: number; room: number }) {
  const full = room > 0 && used >= room;
  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-3 desk:px-5">
      <Icon name={icon} className="size-[1.125rem] shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 font-[550]">{what}</span>
      {full && <Badge tone="warning">Full</Badge>}
      <span className="tabular-nums">
        <span className={cn('font-semibold', full && 'text-warning-text')}>{used}</span>
        <span className="text-sm text-muted-foreground"> of {room}</span>
      </span>
    </li>
  );
}

function PlanCard({ o, current, pages, children }: { o: PlanOffer; current: boolean; pages: (paise: number) => number | null; children?: ReactNode }) {
  const free = o.name === 'free';
  const ai = free ? o.ai_start_paise : o.ai_month_paise;
  const n = ai > 0 ? pages(ai) : null;
  return (
    <li className={cn('flex flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground', current ? 'border-foreground' : 'border-border')}>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="font-semibold">{planTitle(o.name)}</span>
        {current && <Badge>Your plan</Badge>}
      </div>
      <div className="flex min-h-9 items-baseline gap-1.5">
        {free || o.price_month_paise != null ? (
          <>
            <span className="text-[1.75rem] font-[650] leading-none tracking-[-0.02em] tabular-nums">{inr(free ? 0 : o.price_month_paise!)}</span>
            {!free && <span className="text-sm text-muted-foreground">a month</span>}
          </>
        ) : (
          <span className="text-sm font-medium text-muted-foreground">Price soon</span>
        )}
      </div>
      <ul className="flex flex-col gap-2.5 border-t border-border pt-4 text-sm">
        <li className="flex items-start gap-2.5">
          <Icon name="group-line" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            Room for {count(o.students, 'student')} and {count(o.tutors, 'tutor')}
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <Icon name="sparkles-line" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            {ai <= 0 ? 'No AI' : free ? `${inr(ai)} of AI to start` : `${inr(ai)} of AI every month`}
            {n != null && `, about ${count(n, 'page')}`}
          </span>
        </li>
      </ul>
      {children && <div className="mt-auto flex flex-col gap-2">{children}</div>}
    </li>
  );
}

/** How many months, then pay by UPI with the tuition's code in the note, then say so. */
function BuyDialog({ d, o, onClose, onSent }: { d: PlanPage; o: PlanOffer; onClose: () => void; onSent: (r: PlanRequest) => void }) {
  const qc = useQueryClient();
  const { tuitionId } = useSession();
  const months = d.pay.months?.length ? d.pay.months : [1];
  const [n, setN] = useState(months[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const price = o.price_month_paise ?? 0;
  const total = price * n;
  const same = o.name === d.plan.name;
  const upiId = d.pay.upi_id ?? '';
  const code = d.pay.code ?? '';
  const copy = async (text: string) => setCopied((await copyText(text)) ? text : null);
  const paid = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ request: PlanRequest }>('/teacher/plan/requests', { plan: o.name, months: n });
      await qc.invalidateQueries({ queryKey: ['teacher', tuitionId] });
      onSent(r.request);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const step = (k: number, text: string, value?: string) => (
    <li className="flex items-start gap-3 border-t border-border py-3 first:border-t-0">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[0.75rem] font-semibold">{k}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{text}</span>
        {value && (
          <span className="mt-1.5 flex gap-2">
            <span className="flex h-9 min-w-0 flex-1 items-center truncate rounded-md bg-muted px-3 font-mono text-sm">{value}</span>
            <Button variant="outline" size="sm" className="h-9" onClick={() => void copy(value)}>
              <Icon name={copied === value ? 'check-line' : 'copy-line'} className="size-4" />
              {copied === value ? 'Copied' : 'Copy'}
            </Button>
          </span>
        )}
      </span>
    </li>
  );
  return (
    <Dialog open onOpenChange={(o2) => !o2 && onClose()}>
      <DialogContent title={same ? `More of ${planTitle(o.name)}` : `Move to ${planTitle(o.name)}`} className="w-[min(34rem,calc(100vw-2rem))]">
        {same && d.plan.last_day && <p className="text-sm text-muted-foreground">These months are added after your plan&rsquo;s last day, {lastDay(d.plan.last_day)}.</p>}
        <p className="mt-3 mb-1.5 text-[0.875rem] font-medium">How long</p>
        <div className="grid grid-cols-2 gap-2 desk:grid-cols-4" role="radiogroup" aria-label="How long">
          {months.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={m === n}
              onClick={() => setN(m)}
              className={cn(
                'flex cursor-pointer flex-col items-start rounded-md border px-3 py-2 text-left',
                m === n ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-field hover:bg-accent',
              )}
            >
              <span className="text-sm font-medium">{count(m, 'month')}</span>
              <span className="font-semibold tabular-nums">{inr(price * m)}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-[0.875rem] font-medium">How to pay</p>
        <ol className="mt-1">
          {step(1, `Pay ${inr(total)} by UPI to`, upiId)}
          {d.pay.upi_name && <li className="-mt-2 pb-2 pl-9 text-[0.875rem] text-muted-foreground">The UPI app shows the name {d.pay.upi_name}.</li>}
          {step(2, 'Put this code in the payment note', code)}
          {step(3, 'Come back and click I have paid')}
        </ol>
        {canPayHere() && (
          <a
            className={cn(buttonVariants({ variant: 'outline' }), 'mt-2 w-full')}
            href={upiLink({ id: upiId, name: d.pay.upi_name ?? '', paise: total, note: code })}
          >
            Pay in a UPI app on this phone
          </a>
        )}
        {error && <Notice className="mt-3">{error}</Notice>}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-[0.875rem] text-muted-foreground">The plan starts once the payment is checked.</span>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} onClick={() => void paid()}>
            I have paid {inr(total)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- AI credit

type CreditLine = { kind: string; at: string; amount_paise: number; label?: string | null; pages?: number; questions?: number; solutions?: number };
type CreditPage = {
  credit: { balance_paise: number; free_paise: number };
  prices: { page_paise: number; question_paise: number; solution_paise?: number };
  plan: { name: PlanName; last_day: string | null; next_month_on: string | null; plans_on_sale?: PlanName[] };
  waiting: { id: string; amount_paise: number; code: string; upi_id: string; created_at: string }[];
  recent: CreditLine[];
};

/** What AI waits for once it has run out: on Free, a plan; on a plan, its next month, or Pro when it is on sale. */
function aiWaitsFor(c: CreditPage): string {
  const sale = c.plan.plans_on_sale;
  const monthly = c.plan.name === 'basic' || c.plan.name === 'pro';
  if (!monthly) {
    if (sale && !sale.length) return "AI can't read papers or write questions until plans with AI every month go on sale.";
    const names = (sale ?? ['basic', 'pro']).map((p) => (p === 'pro' ? 'Pro' : 'Basic'));
    return `AI can't read papers or write questions until you move to ${names.join(' or ')}, which ${names.length === 1 ? 'gives' : 'give'} AI every month.`;
  }
  const next = c.plan.next_month_on ? shortDate(dayOf(c.plan.next_month_on)) : null;
  const more = c.plan.name === 'basic' && (!sale || sale.includes('pro')) ? ' Or move to Pro for more now.' : '';
  return next ? `Your plan's AI for this month is used up. It comes again on ${next}.${more}` : `Your plan's AI for this month is used up.${more}`;
}

function lineTitle(l: CreditLine): string {
  const label = l.label ? ` · ${l.label}` : '';
  switch (l.kind) {
    case 'page':
      return `Read ${count(l.pages ?? 0, 'page')}${label}`;
    case 'questions':
      return `Wrote ${count(l.questions ?? 0, 'question')}${label}`;
    case 'solutions':
      return `Wrote ${count(l.solutions ?? 0, 'worked solution')}${label}`;
    case 'start':
      return 'Free credit to start';
    case 'plan':
      return `AI for the month${label}`;
    default:
      return 'Credit added';
  }
}

function lineWhen(l: CreditLine): string {
  const t = parseTime(l.at);
  if (!t) return '';
  const near = nearDay(t);
  const w = near === 'today' ? `Today, ${time(t)}` : near === 'yesterday' ? 'Yesterday' : shortDate(t);
  return l.kind === 'topup' ? `${w} · UPI` : w;
}

function Lines({ lines }: { lines: CreditLine[] }) {
  return (
    <ul>
      {lines.map((l, i) => (
        <li key={`${l.at}-${i}`} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          <span className="min-w-0">
            <span className="block truncate font-[550]">{lineTitle(l)}</span>
            <span className="block text-[0.875rem] text-muted-foreground">{lineWhen(l)}</span>
          </span>
          <span className={cn('shrink-0 font-semibold tabular-nums', l.amount_paise >= 0 && 'text-success-text')}>
            {l.amount_paise < 0 ? `−${inr(-l.amount_paise)}` : `+${inr(l.amount_paise)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CreditPage() {
  const s = useSession();
  const page = useQuery({
    queryKey: ['teacher', s.tuitionId, 'credit'],
    queryFn: ({ signal }) => api.get<CreditPage>('/teacher/credit', { signal }),
    enabled: !!s.tuitionId,
  });
  const [older, setOlder] = useState<CreditLine[] | null>(null);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTitle('AI credit');
  const d = page.data;
  const loadMore = async () => {
    setLoading(true);
    setError(null);
    try {
      const all = older ?? [];
      const last = all[all.length - 1];
      const r = await api.get<{ lines: CreditLine[]; more: boolean }>(`/teacher/credit/history${last ? `?before=${encodeURIComponent(last.at)}` : ''}`);
      setOlder([...all, ...r.lines]);
      setMore(r.more);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  };
  const pagesFor = (paise: number) => (d && d.prices.page_paise > 0 ? Math.floor(paise / d.prices.page_paise) : 0);
  const questionsFor = (paise: number) => (d && d.prices.question_paise > 0 ? Math.floor(paise / d.prices.question_paise) : 0);
  const monthly = d?.plan.name === 'basic' || d?.plan.name === 'pro';
  const prices: [IconName, string, string, number | undefined][] = d
    ? [
        ['file-line', 'Reading a page', 'and finding every answer on it', d.prices.page_paise],
        ['pencil-line', 'Writing a question', 'in Let AI write a test', d.prices.question_paise],
        ['edit-line', 'Writing a worked solution', 'for a question in a test', d.prices.solution_paise],
      ]
    : [];
  return (
    <Page className="max-w-4xl">
      <PageHead back={{ to: '/t/plan', label: 'Plan' }} title="AI credit" lead={s.tuition?.name} />
      {page.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={page.error} onRetry={() => void page.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <Card className="p-4 desk:p-5">
              <p className="text-[0.875rem] font-medium text-muted-foreground">You have</p>
              <p className="mt-1 text-[2.5rem] font-semibold leading-none tracking-tight tabular-nums">{inr(d.credit.balance_paise)}</p>
              <p className="mt-3 text-sm text-muted-foreground">
                {pagesFor(d.credit.balance_paise) === 0 && questionsFor(d.credit.balance_paise) === 0
                  ? aiWaitsFor(d)
                  : `about ${count(pagesFor(d.credit.balance_paise), 'page')} or ${count(questionsFor(d.credit.balance_paise), 'question')}`}
              </p>
              {monthly && d.plan.next_month_on && pagesFor(d.credit.balance_paise) > 0 && (
                <p className="mt-1 text-[0.875rem] text-muted-foreground">Your plan gives more on {shortDate(dayOf(d.plan.next_month_on))}</p>
              )}
              <Link to="/t/plan" className={cn(buttonVariants({ variant: 'outline' }), 'mt-4')}>
                See plans
              </Link>
            </Card>
            <p className="text-[0.875rem] text-muted-foreground">AI comes with your plan. Tests, students and results never need it.</p>
            <Card aria-label="What AI costs">
              <CardHead title="What AI costs" />
              <ul>
                {prices
                  .filter(([, , , paise]) => paise != null)
                  .map(([icon, title, meta, paise]) => (
                    <li key={title} className="flex items-center gap-3 border-t border-border px-4 py-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
                        <Icon name={icon} className="size-[1.125rem]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-[550]">{title}</span>
                        <span className="block text-[0.875rem] text-muted-foreground">{meta}</span>
                      </span>
                      <span className="font-semibold tabular-nums">{inr(paise!)}</span>
                    </li>
                  ))}
              </ul>
            </Card>
            <p className="text-[0.875rem] text-muted-foreground">You only pay for work that finishes. A page that fails costs nothing.</p>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {d.waiting.length > 0 && (
              <Card aria-label="Waiting to be checked">
                <CardHead title="Waiting to be checked">
                  <Count n={d.waiting.length} />
                </CardHead>
                <ul>
                  {d.waiting.map((w) => (
                    <li key={w.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                      <Icon name="time-line" className="size-5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-[550]">
                          {inr(w.amount_paise)} · {w.code}
                        </span>
                        <span className="block text-[0.875rem] text-muted-foreground">
                          Sent {when(parseTime(w.created_at)!)} · paid to {w.upi_id}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card aria-label="History">
              <CardHead title={older ? 'Everything' : 'Recent'} />
              {d.recent.length ? <Lines lines={older ?? d.recent} /> : <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">Nothing yet.</p>}
              {d.recent.length >= 5 && more && (
                <div className="border-t border-border px-4 py-2.5">
                  <Button variant="ghost" size="sm" busy={loading} onClick={() => void loadMore()}>
                    {older ? 'Show older' : 'Show everything'}
                  </Button>
                </div>
              )}
            </Card>
            {error && <Notice>{error}</Notice>}
          </div>
        </div>
      )}
    </Page>
  );
}
