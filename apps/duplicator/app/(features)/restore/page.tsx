'use client';

import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { RestorePage } from '@/app/components/restore/restore-page';

export default function RestoreRoute() {
    return (
        <PlanGate requiredTier="starter">
            <RestorePage />
        </PlanGate>
    );
}
