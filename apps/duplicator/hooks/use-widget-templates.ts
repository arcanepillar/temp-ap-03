import useSWR from 'swr';
import type { BCWidgetTemplate } from '@/lib/services/bigcommerce-content';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Fetches widget templates available in the given channel. The channel_id filter
 * is essential — each channel can have a different theme with different enabled
 * widget templates. Pass `enabled=false` to skip the fetch until needed.
 */
export function useWidgetTemplates(channelId: number, enabled = true) {
    return useSWR<{ data: BCWidgetTemplate[] }>(
        enabled ? `/api/bc/widget-templates?channel_id=${channelId}` : null,
        fetcher,
    );
}
