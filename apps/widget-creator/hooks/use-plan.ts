/**
 * @module use-plan
 *
 * SWR hook that exposes the current store's plan entitlements to all UI components.
 * This is the primary client-side entitlement source used by PlanGate, PlanBadge,
 * ChannelSelector, and any component that needs to know tier, channelCount, or
 * lockedChannelId. The server always re-enforces these limits independently.
 */
import useSWR from 'swr';
import type { PlanInfo } from '@/types';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Shared entitlement source for the UI. A short refresh interval keeps free-plan usage
 * and webhook-driven upgrades reasonably fresh without wiring custom polling everywhere.
 *
 * @returns SWR response containing the store's current plan tier, channel configuration,
 * and billing status. Components should treat the absence of `data` (loading state) as
 * "not yet known" rather than defaulting to free-plan behavior.
 */
export function usePlan() {
    return useSWR<PlanInfo>('/api/plan', fetcher, { refreshInterval: 30_000 });
}
