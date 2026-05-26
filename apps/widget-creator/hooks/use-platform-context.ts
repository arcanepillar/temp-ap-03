/**
 * @module use-platform-context
 *
 * SWR hook that fetches the Platform API context for the current store,
 * including installed apps, marketing banners, promotions, and campaign
 * eligibility keys used for targeted cross-sells.
 *
 * Focus-revalidation is disabled because the context changes only via
 * background Platform API events, not via user interaction.
 */
import useSWR from 'swr';
import type { PlatformContext } from '@/lib/platform';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Returns the platform context for the current store. The data is used by the
 * billing page and feature home to show CMS banners, promotions, and
 * companion-app cross-sells based on the store's eligibility keys.
 */
export function usePlatformContext() {
    return useSWR<PlatformContext>('/api/platform/context', fetcher, {
        revalidateOnFocus: false,
    });
}
