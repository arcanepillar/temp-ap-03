/**
 * @module use-platform-context
 * SWR hook that fetches the shared Platform API context for the active store.
 * The context includes cross-app metadata (e.g. CRM contact id, companion app
 * install status) used for upgrade prompts and cross-sell surfaces.
 *
 * `revalidateOnFocus` is disabled because the platform context changes rarely
 * and the extra network round-trip on tab re-focus would be wasted in an
 * embedded iframe that frequently loses and regains focus as the merchant
 * interacts with the surrounding BC admin panel.
 */
import useSWR from 'swr';
import type { PlatformContext } from '@/lib/platform';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Returns the Platform API context for the currently authenticated store.
 * Callers can use the `data` field to check companion-app install state or
 * read the CRM contact ID for analytics events.
 */
export function usePlatformContext() {
    return useSWR<PlatformContext>('/api/platform/context', fetcher, {
        revalidateOnFocus: false,
    });
}
