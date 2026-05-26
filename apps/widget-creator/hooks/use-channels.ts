/**
 * @module use-channels
 *
 * SWR hook for listing the store's available BigCommerce channels.
 * Used by the header channel selector and by billing components
 * that need to display channel names next to channel IDs.
 */
import useSWR from 'swr';
import type { BCChannel } from '@/lib/services/bigcommerce-content';

export type { BCChannel };

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Loads the store's available channels for the header selector.
 */
export function useChannels() {
    return useSWR<{ data: BCChannel[] }>('/api/bc/channels', fetcher);
}
