'use client';

import { useAppShell } from '@/context/app-shell';
import { PlanGate } from '@/app/components/page-duplicator/plan-gate';
import { WidgetEditorTab } from '@/app/components/page-duplicator/widget-editor-tab';

export default function EditorPage() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="pro">
            <WidgetEditorTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}
