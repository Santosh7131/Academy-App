import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names, a later Tailwind class winning over an earlier one that sets the same thing. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
