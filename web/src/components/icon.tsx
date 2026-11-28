import { cn } from '@/lib/cn';
import { iconPaths, type IconName } from './icon-paths';

export type { IconName };

/**
 * A MingCute line icon in the text colour. The paths are our own copy (icon-paths.ts), never text from the server, so setting them
 * as markup is safe. Decorative unless given a label.
 */
export function Icon({ name, className, label }: { name: IconName; className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('size-[1.125rem] shrink-0', className)}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: iconPaths[name] }}
    />
  );
}
