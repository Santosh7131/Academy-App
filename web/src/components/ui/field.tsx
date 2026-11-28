import { useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '../icon';

/** The field look: white (or the card's colour) inside a grey edge, the edge darker under the pointer and ringed when typed in. */
export const fieldClass =
  'h-10 w-full min-w-0 rounded-md border border-input bg-field px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none hover:border-[color-mix(in_oklab,var(--foreground)_22%,transparent)] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive pointer-coarse:h-11';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('text-[0.875rem] font-medium text-foreground', className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(fieldClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldClass, 'h-auto min-h-20 resize-y py-2 leading-normal', className)} {...props} />;
}

/** A password box with a Show button inside its right end. */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className={cn('pr-[4.5rem]', className)} />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        className="absolute right-1 top-1/2 inline-flex h-7 -translate-y-1/2 cursor-pointer items-center rounded-[0.3rem] px-2.5 text-[0.875rem] font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground pointer-coarse:h-9"
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

/** The browser's own list (keyboard, screen readers and phones all know it), drawn as a field with a chevron. */
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select className={cn(fieldClass, 'cursor-pointer appearance-none pr-9 has-[option[value=""]:checked]:text-muted-foreground [&_option]:text-foreground', className)} {...props}>
        {children}
      </select>
      <Icon name="down-line" className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

/** The browser's own checkbox in the action colour: keyboard, screen readers and phones all know it. */
export function Checkbox({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="checkbox" className={cn('size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed', className)} {...props} />;
}

/** A label over its control, with an optional line of help under it (give the control aria-describedby={`${id}-hint`}). */
export function Field({ id, label, hint, className, children }: { id: string; label: ReactNode; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-[0.875rem] text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * A few choices side by side with one picked, such as Light and Dark: the browser's own radio buttons (the arrow keys move between
 * them, and screen readers know them), drawn as one control.
 */
export function Segmented<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  name: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <fieldset disabled={disabled} className={cn('inline-flex w-fit max-w-full gap-0.5 rounded-md bg-muted p-1', className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            'inline-flex h-8 cursor-pointer select-none items-center whitespace-nowrap rounded-[0.375rem] px-3.5 text-[0.875rem] font-medium text-muted-foreground hover:text-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-foreground has-[:disabled]:cursor-default pointer-coarse:h-10',
            o.value === value && 'bg-background text-foreground shadow-[0_0_0_1px_var(--border)]',
          )}
        >
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
