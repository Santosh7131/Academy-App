// The small pieces every page uses: cards, badges, notices, progress bars, avatars and tables.
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { Icon, type IconName } from '../icon';

export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('overflow-hidden rounded-lg border border-border bg-card text-card-foreground', className)} {...props} />;
}

/** A card's heading row: its title on the left, anything else (a count, a link, tabs) on the right. */
export function CardHead({ title, className, children }: { title?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <div className={cn('flex min-h-13 items-center justify-between gap-3 px-4 py-3', className)}>
      {typeof title === 'string' ? <h2 className="text-[1.0625rem] font-semibold">{title}</h2> : title}
      {children}
    </div>
  );
}

export const badgeVariants = cva('inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-0.5 text-[0.75rem] font-medium leading-[1.4]', {
  variants: {
    tone: {
      neutral: 'bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)] text-secondary-foreground',
      success: 'bg-success-soft text-success-text',
      warning: 'bg-warning-soft text-warning-text',
      danger: 'bg-destructive-soft text-destructive-text',
      info: 'bg-info-soft text-info-text',
      outline: 'border border-border text-foreground',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({ className, tone, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

const noticeTones = {
  danger: ['bg-destructive-soft text-destructive-text', 'warning-line'],
  success: ['bg-success-soft text-success-text', 'check-circle-line'],
  warning: ['bg-warning-soft text-warning-text', 'warning-line'],
  info: ['bg-info-soft text-info-text', 'information-line'],
  neutral: ['bg-muted text-foreground', 'information-line'],
} as const satisfies Record<string, readonly [string, IconName]>;

/** A line that says what happened or what is wrong, in the colour of its news. A problem is read out as soon as it shows. */
export function Notice({ tone = 'danger', className, children, action }: { tone?: keyof typeof noticeTones; className?: string; children: ReactNode; action?: ReactNode }) {
  const [colours, icon] = noticeTones[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-md px-3 py-2.5 text-sm', colours, className)}>
      <Icon name={icon} className="mt-px size-4" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

/** A bar for how much of something is done; [value] from 0 to 1. */
export function Progress({ value, label, className }: { value: number; label?: string; className?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100);
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('block h-2.5 overflow-hidden rounded-full bg-track', className)}
    >
      <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </span>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[0.875rem] font-semibold text-secondary-foreground', className)}>
      {initials(name)}
    </span>
  );
}

/** The kit's table: small capital headings, rows ruled apart, the first and last columns a little further in. */
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    <table
      className={cn(
        'w-full border-collapse text-[0.875rem] [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-3 [&_td]:align-middle [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th]:border-b [&_th]:border-border [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[0.75rem] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-[0.04em] [&_th]:text-muted-foreground [&_th:first-child]:pl-4 [&_th:last-child]:pr-4 [&_tbody_tr:last-child_td]:border-b-0',
        className,
      )}
      {...props}
    />
  );
}

/** A count beside a label, in the muted colour with figures that line up. */
export function Count({ n, className }: { n: number | string; className?: string }) {
  return <span className={cn('text-xs tabular-nums text-muted-foreground', className)}>{n}</span>;
}
