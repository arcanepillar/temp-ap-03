'use client';

import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { ComparePage } from '@/app/components/compare/compare-page';

export default function CompareRoute() {
    return (
        <PlanGate requiredTier="pro">
            <ComparePage />
        </PlanGate>
    );
}
