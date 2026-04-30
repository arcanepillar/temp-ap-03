'use client';

import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { LayoutsPage } from '@/app/components/layouts/layouts-page';

export default function LayoutsRoute() {
    return (
        <PlanGate requiredTier="pro">
            <LayoutsPage />
        </PlanGate>
    );
}
