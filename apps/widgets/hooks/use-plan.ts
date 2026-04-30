import useSWR from 'swr';
import type { PlanInfo } from '@/types';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Shared entitlement source for the UI. A short refresh interval keeps free-plan usage
 * and webhook-driven upgrades reasonably fresh without wiring custom polling everywhere.
 */
export function usePlan() {
    return useSWR<PlanInfo>('/api/plan', fetcher, { refreshInterval: 30_000 });
}
