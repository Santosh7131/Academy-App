// What every page is made of: the AnyTutor mark, the page's column and heading, and what a page shows while it loads, when it could
// not load, and when there is nothing in it yet. Nothing spins: a page that is loading shows quiet grey rows.
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './icon';
import { Button } from './ui/button';

/** The AnyTutor mark: a tick in a square of the action colour. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn('grid size-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground', className)}>
      <Icon name="check-line" className="size-[1.125rem]" />
    </span>
  );
}

/** The mark and the name, with the tuition's name under it when there is one. */
export function Brand({ to, sub, className }: { to: string; sub?: string | null; className?: string }) {
  return (
    <Link to={to} className={cn('flex min-w-0 items-center gap-2.5 text-[1rem] font-[650] tracking-[-0.01em] text-foreground no-underline', className)}>
      <BrandMark />
      {sub ? (
        <span className="min-w-0 leading-tight">
          AnyTutor
          <small className="block truncate text-xs font-medium tracking-normal text-muted-foreground">{sub}</small>
        </span>
      ) : (
        'AnyTutor'
      )}
    </Link>
  );
}

/** The browser tab's title: "Home · AnyTutor". */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · AnyTutor` : 'AnyTutor';
  }, [title]);
}

export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return <main className={cn('mx-auto flex w-full max-w-[75rem] flex-col gap-6 px-4 pb-12 pt-5 desk:px-8 desk:pb-16 desk:pt-7', className)}>{children}</main>;
}

/** A page's heading, the line under it, and its actions on the right. [back] is a link above the heading to the page it came from. */
export function PageHead({ title, lead, actions, back }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="mb-2 inline-flex items-center gap-1 text-[0.875rem] font-medium text-muted-foreground no-underline hover:text-foreground">
            <Icon name="left-line" className="size-4" />
            {back.label}
          </Link>
        )}
        <h1 className="text-[1.625rem] font-[650] leading-tight tracking-[-0.02em]">{title}</h1>
        {lead && <p className="mt-1 text-muted-foreground">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Grey rows where a list will be, while it loads. They do not move. */
export function LoadingRows({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 p-4', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="h-3.5 flex-1 rounded bg-muted" style={{ maxWidth: `${70 - i * 12}%` }} />
          <div className="h-3.5 w-12 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

/** What a page or a card shows when it could not load, with a way to try again. */
export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn('flex flex-col items-start gap-3 p-4', className)} role="alert">
      <p className="flex items-start gap-2 text-sm">
        <Icon name="warning-line" className="mt-px size-4 text-destructive" />
        {messageOf(error)}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <Icon name="refresh-1-line" className="size-4" />
          Try again
        </Button>
      )}
    </div>
  );
}

/** What a list says when there is nothing in it yet, and the step that fills it. */
export function EmptyState({ icon, title, children, action, className }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-start gap-3 px-4 py-8 desk:px-6', className)}>
      {icon && (
        <span className="grid size-10 place-items-center rounded-lg bg-secondary text-secondary-foreground">
          <Icon name={icon} />
        </span>
      )}
      <div>
        <h3 className="text-[1rem] font-semibold">{title}</h3>
        {children && <p className="mt-1 max-w-[36rem] text-sm text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}
