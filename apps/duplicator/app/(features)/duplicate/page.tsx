'use client';

import { useAppShell } from '@/context/app-shell';
import { DuplicateTab } from '@/app/components/page-duplicator/duplicate-tab';

export default function DuplicatePage() {
    const { channelId, plan } = useAppShell();
    return <DuplicateTab channelId={channelId} plan={plan} />;
}
