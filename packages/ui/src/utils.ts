/**
 * Tailwind class merge utility combining `clsx` (conditional class application)
 * with `tailwind-merge` (deduplication of conflicting Tailwind classes).
 *
 * Use `cn` everywhere instead of raw string concatenation to ensure Tailwind's
 * conflict resolution (e.g. `p-2` + `p-4` → `p-4`) works correctly.
 */
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
