'use client';

import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { HistoryPage } from '@/app/components/history/history-page';

export default function HistoryRoute() {
    return (
        <PlanGate requiredTier="starter">
            <HistoryPage />
        </PlanGate>
    );
}
