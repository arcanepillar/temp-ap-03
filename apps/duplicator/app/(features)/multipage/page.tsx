'use client';

import { useAppShell } from '@/context/app-shell';
import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { MultiPageTab } from '@/app/components/page-duplicator/multi-page-tab';

export default function MultiPagePage() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="plus">
            <MultiPageTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}
