// The rest of a new tutor's first steps, once the tuition is made: the plans explained with the numbers the server has (the developer
// sets them in the admin app, so none is written here), how students join, and the first test. Each step reads what it shows from
// the server, so a reload keeps the tutor on the step they were on (?step=plan, invite or start).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { ErrorState, LoadingRows, useTitle } from '@/components/page';
import { Badge, Card, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { count, inr } from '@/lib/format';
import { invitation, planTitle, usePlan, useTeacherHome, useTuitionInfo, type HomeCredit, type PlanOffer, type PlanPage } from '@/lib/teacher';
import { OnboardingLayout, StepHead } from '@/pages/setup';

const STEPS = ['plan', 'invite', 'start'] as const;
type Step = (typeof STEPS)[number];

export function WelcomePage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('step') as Step | null;
  const step: Step = asked && STEPS.includes(asked) ? asked : 'plan';
  const first = useRef(true);

  // A new step is read from its heading: the page starts at the top with the focus there.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus();
  }, [step]);

  return (
    <OnboardingLayout
      at={2 + STEPS.indexOf(step)}
      top={
        <Link to="/t" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          Skip to Home
        </Link>
      }
    >
      {step === 'plan' ? (
        <PlanStep onNext={() => setParams({ step: 'invite' })} />
      ) : step === 'invite' ? (
        <InviteStep onBack={() => setParams({ step: 'plan' })} onNext={() => setParams({ step: 'start' })} />
      ) : (
        <StartStep onBack={() => setParams({ step: 'invite' })} />
      )}
    </OnboardingLayout>
  );
}

/** Back to the step before (none on the plan: the tuition is made by then) and on to the next one. */
function Steps({ onBack, onNext }: { onBack?: () => void; onNext?: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {onBack && (
        <Button variant="outline" size="lg" onClick={onBack}>
          <Icon name="arrow-left-line" className="size-4" />
          Back
        </Button>
      )}
      {onNext && (
        <Button size="lg" onClick={onNext}>
          Continue
          <Icon name="arrow-right-line" className="size-4" />
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the plan

/** Where a plan can be bought, as the phone app says it (app/lib/features/teacher/plan_screens.dart). */
function buyNote(p: PlanPage): string {
  if (!p.pay.open || !p.pay.for_sale.length) return 'Plans go on sale soon.';
  if (p.pay.here) return 'You can buy a plan any time from Plan, in Settings.';
  return p.pay.where === 'web' ? 'Plans are bought in the web version of the app, in a browser.' : 'Plans are bought in the app on a phone.';
}

function PlanStep({ onNext }: { onNext: () => void }) {
  useTitle('Your plan');
  const plan = usePlan();
  const home = useTeacherHome();
  if (plan.isPending || plan.isError) {
    return (
      <>
        <StepHead title="Your plan" />
        <Card>{plan.isPending ? <LoadingRows rows={3} /> : <ErrorState error={plan.error} onRetry={() => void plan.refetch()} />}</Card>
      </>
    );
  }
  const p = plan.data;
  const credit = home.data?.credit;
  const pages = (paise: number) => (credit && credit.page_paise > 0 ? Math.floor(paise / credit.page_paise) : null);
  return (
    <>
      <StepHead title={p.plan.name === 'free' ? 'You start on the Free plan' : `You are on the ${planTitle(p.plan.name)} plan`}>
        Everything in AnyTutor works on every plan. A plan sets how many students and tutors your tuition can have, and how much AI comes
        with it.
      </StepHead>
      <ul aria-label="Plans" className="grid gap-3 desk:grid-cols-3">
        {p.plans.map((o) => (
          <PlanCard key={o.name} o={o} current={o.name === p.plan.name} pages={pages} />
        ))}
      </ul>
      <Notice tone="neutral">{buyNote(p)}</Notice>
      {credit && <AiPrices credit={credit} />}
      <Steps onNext={onNext} />
    </>
  );
}

function PlanCard({ o, current, pages }: { o: PlanOffer; current: boolean; pages: (paise: number) => number | null }) {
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
        <Fact icon="group-line">
          Room for {count(o.students, 'student')} and {count(o.tutors, 'tutor')}
        </Fact>
        <Fact icon="sparkles-line">
          {ai <= 0 ? 'No AI' : free ? `${inr(ai)} of AI to start` : `${inr(ai)} of AI every month`}
          {n != null && `, about ${count(n, 'page')}`}
        </Fact>
      </ul>
    </li>
  );
}

function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon name={icon} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>{children}</span>
    </li>
  );
}

function AiPrices({ credit }: { credit: HomeCredit }) {
  const rows: [string, number][] = [
    ['AI reads a page of a question paper', credit.page_paise],
    ['AI writes a question', credit.question_paise],
    ['AI writes a worked solution', credit.solution_paise],
  ];
  return (
    <section aria-labelledby="ai-prices" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ai-prices" className="font-semibold">
          What AI costs
        </h2>
        <span className="text-sm text-muted-foreground">
          Your AI credit now: <span className="font-semibold tabular-nums text-foreground">{inr(credit.balance_paise)}</span>
        </span>
      </div>
      <Card>
        <ul>
          {rows.map(([label, paise]) => (
            <li key={label} className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 text-sm last:border-b-0">
              <span>{label}</span>
              <span className="font-semibold tabular-nums">{inr(paise)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <p className="text-sm text-muted-foreground">AI is paid for from your tuition's AI credit, and only finished work is charged. If the credit runs out, AI stops and tells you why.</p>
    </section>
  );
}

// ---------------------------------------------------------------- inviting students

function InviteStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  useTitle('Invite students');
  const t = useTuitionInfo();
  const [note, setNote] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  if (t.isPending || t.isError) {
    return (
      <>
        <StepHead title="Invite your students" />
        <Card>{t.isPending ? <LoadingRows rows={2} /> : <ErrorState error={t.error} onRetry={() => void t.refetch()} />}</Card>
      </>
    );
  }
  const info = t.data;
  const message = invitation(info);
  return (
    <>
      <StepHead title="Invite your students">
        Students make an account in AnyTutor, then type this code to ask to join {info.name}. You choose their class when you let them in.
      </StepHead>
      <Card className="flex flex-col items-center gap-2 px-5 py-9">
        <span className="text-[2.5rem] font-semibold leading-none tracking-[0.18em] tabular-nums">{info.join_code_shown}</span>
        <span className="text-[0.875rem] text-muted-foreground">Your tuition's join code</span>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            void navigator.clipboard.writeText(message).then(
              () => setNote({ tone: 'success', text: 'Invitation copied. Paste it into a message to your students.' }),
              () => setNote({ tone: 'danger', text: 'Could not copy here. Select the code and copy it yourself.' }),
            )
          }
        >
          <Icon name="copy-line" className="size-4" />
          Copy an invitation
        </Button>
        <Link to="/t/invite" className={buttonVariants({ variant: 'ghost' })}>
          <Icon name="link-line" className="size-4" />
          A link for each group
        </Link>
      </div>
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      <Steps onBack={onBack} onNext={onNext} />
    </>
  );
}

// ---------------------------------------------------------------- the first test

function StartStep({ onBack }: { onBack: () => void }) {
  useTitle('Your first test');
  return (
    <>
      <StepHead title="Make your first test">
        Photograph a question paper or choose a PDF of one. AI reads the questions and finds the answers, you check them, and then you post
        the test to a group.
      </StepHead>
      <div className="grid gap-3 desk:grid-cols-2">
        <Choice to="/t/make" icon="camera-line" title="Make a test from a paper" primary>
          Photos or a PDF of a question paper.
        </Choice>
        <Choice to="/t" icon="home-3-line" title="Go to Home">
          Your groups, tests and join requests.
        </Choice>
      </div>
      <Steps onBack={onBack} />
    </>
  );
}

function Choice({ to, icon, title, primary, children }: { to: string; icon: IconName; title: string; primary?: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(
        'flex flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground no-underline hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        primary ? 'border-foreground' : 'border-border',
      )}
    >
      <span className={cn('grid size-10 place-items-center rounded-md', primary ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground')}>
        <Icon name={icon} className="size-5" />
      </span>
      <span className="flex items-center gap-2 font-semibold">
        {title}
        <Icon name="arrow-right-line" className="size-4 text-muted-foreground" />
      </span>
      <span className="text-sm text-muted-foreground">{children}</span>
    </Link>
  );
}
