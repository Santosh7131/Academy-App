// Dialogs, menus and tabs on Base UI's primitives (focus kept inside, Escape to close, arrow keys between tabs and items), drawn in
// the kit's black and white. Nothing slides or fades in: they appear and go.
import { Dialog as D } from '@base-ui/react/dialog';
import { Menu as M } from '@base-ui/react/menu';
import { Tabs as T } from '@base-ui/react/tabs';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '../icon';
import { Button } from './button';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/** A dialog's box, centred over a dimmed page, with its title, a close button and whatever it asks. */
export function DialogContent({
  title,
  description,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <D.Portal>
      <D.Backdrop className="fixed inset-0 bg-scrim" />
      {/* React passes events up through a portal to the page under it: a form in a dialog must not also submit the page's form. */}
      <D.Popup
        onSubmit={(e) => e.stopPropagation()}
        className={cn(
          'fixed left-1/2 top-1/2 z-10 max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-popover p-5 text-popover-foreground shadow-overlay outline-none',
          className,
        )}
      >
        <div className="mb-4 min-w-0 pr-8">
          <D.Title className="text-[1.0625rem] font-semibold leading-snug">{title}</D.Title>
          {description && <D.Description className="mt-1 text-sm text-muted-foreground">{description}</D.Description>}
        </div>
        {children}
        {/* Last in the box, so the keyboard starts on the first field; drawn in the top corner. */}
        <D.Close render={<Button variant="ghost" size="icon" aria-label="Close" className="absolute right-3 top-3 size-8" />}>
          <Icon name="close-line" />
        </D.Close>
      </D.Popup>
    </D.Portal>
  );
}

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({
  side = 'top',
  align = 'start',
  className,
  children,
}: {
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  className?: string;
  children: ReactNode;
}) {
  return (
    <M.Portal>
      <M.Positioner side={side} align={align} sideOffset={6} className="z-20 outline-none">
        <M.Popup className={cn('min-w-56 rounded-lg bg-popover p-1 text-popover-foreground shadow-menu outline-none', className)}>{children}</M.Popup>
      </M.Positioner>
    </M.Portal>
  );
}

export function MenuItem({ className, ...props }: Omit<ComponentProps<typeof M.Item>, 'className'> & { className?: string }) {
  return (
    <M.Item
      className={cn(
        'flex h-8 cursor-default select-none items-center gap-2 rounded-md px-2 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent pointer-coarse:h-11',
        className,
      )}
      {...props}
    />
  );
}

export function MenuSeparator() {
  return <M.Separator className="-mx-1 my-1 h-px bg-border" />;
}

/** A heading line inside a menu (not an item: arrow keys pass over it). */
export function MenuHeading({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">{children}</div>;
}

export const Tabs = T.Root;
export const TabPanel = T.Panel;

export function TabList({ className, ...props }: Omit<ComponentProps<typeof T.List>, 'className'> & { className?: string }) {
  // On a phone a long row of tabs scrolls sideways, without a scroll bar under it (a tab moved to with the keys scrolls into view).
  return <T.List className={cn('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md bg-muted p-1 [scrollbar-width:none]', className)} {...props} />;
}

export function Tab({ className, ...props }: Omit<ComponentProps<typeof T.Tab>, 'className'> & { className?: string }) {
  return (
    <T.Tab
      className={cn(
        'inline-flex h-7 cursor-pointer items-center whitespace-nowrap rounded-[0.375rem] px-3 text-[0.875rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground data-[active]:bg-background data-[active]:text-foreground data-[active]:shadow-[0_0_0_1px_var(--border)] pointer-coarse:h-10',
        className,
      )}
      {...props}
    />
  );
}

/** Asks before something that cannot be taken back: what will happen, and the two ways out. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirm,
  cancel = 'Cancel',
  destructive,
  busy,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children?: ReactNode;
  confirm: string;
  cancel?: string;
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        {children && <div className="flex flex-col gap-3 text-sm text-muted-foreground">{children}</div>}
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-destructive-soft px-3 py-2.5 text-sm text-destructive-text">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {cancel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'primary'} busy={busy} onClick={onConfirm}>
            {confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
