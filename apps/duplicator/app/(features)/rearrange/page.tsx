'use client';

import { useAppShell } from '@/context/app-shell';
import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { RearrangeTab } from '@/app/components/page-duplicator/rearrange-tab';

export default function RearrangePage() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="pro">
            <RearrangeTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}
