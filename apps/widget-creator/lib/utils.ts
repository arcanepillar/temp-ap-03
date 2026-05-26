import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/**
 * Merges conditional Tailwind class strings while collapsing conflicting utilities.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Deduplicates, validates, and sorts a channel ID list into a canonical form.
 * Used by billing routes, DB helpers, and billing UI components to guarantee
 * consistent comparison and storage semantics across the stack.
 */
export const normalizeChannelIds = (channelIds: number[]) =>
    [...new Set(channelIds)]
        .filter((id) => Number.isInteger(id) && id > 0)
        .sort((a, b) => a - b);
