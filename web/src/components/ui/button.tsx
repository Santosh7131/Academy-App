import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** The app's buttons: the blue one for the main action, outlined and quiet ones beside it. */
const variants = cva(
  'inline-flex max-w-full shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent font-medium leading-none no-underline outline-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:opacity-90',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-accent',
        outline: 'border-input bg-transparent text-foreground hover:bg-accent',
        ghost: 'bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
        destructive: 'bg-destructive text-destructive-foreground hover:opacity-90',
        link: 'h-auto border-0 bg-transparent p-0 font-medium text-foreground underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8.5 px-3 text-[0.875rem] pointer-coarse:min-h-11',
        md: 'h-10 px-4 text-sm pointer-coarse:min-h-11',
        lg: 'h-11 px-5 text-[1rem] pointer-coarse:min-h-11',
        icon: 'size-10 pointer-coarse:size-11',
        none: '',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0 pointer-coarse:min-h-0' }],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

/**
 * The classes for a button, merged so a variant's border or colour replaces the base one. Used as is on a link that looks like a
 * button (<Link className={buttonVariants({ variant: 'outline' })}>).
 */
export const buttonVariants = ({ className, ...v }: VariantProps<typeof variants> & { className?: string } = {}) => cn(variants(v), className);

export type ButtonProps = ComponentProps<'button'> & VariantProps<typeof variants> & { busy?: boolean };

/** A button. While [busy] it says so in words (no spinner: nothing on these pages moves) and cannot be pressed again. */
export function Button({ className, variant, size, busy, disabled, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(variants({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {children}
    </button>
  );
}
