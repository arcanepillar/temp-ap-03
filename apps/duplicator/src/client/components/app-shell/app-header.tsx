'use client';

import { CreditCard, History } from 'lucide-react';
import Link from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { ChannelSelector } from '@/src/client/components/page-duplicator/channel-selector';
import { PlanBadge } from '@/src/client/components/page-duplicator/plan-badge';
import { PlanGate } from '@/src/client/components/page-duplicator/plan-gate';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';

/**
 * Shared header rendered on every route. Owns channel selection (which must persist
 * across route navigations) and quick-access links to history and billing.
 */
export function AppHeader() {
    const { channelId, setChannelId, plan } = useAppShell();
    const { withContext } = useSession();

    return (
        <header className="flex shrink-0 items-center justify-between border-b border-border bg-background px-4 py-2.5">
            <div className="flex items-center gap-3">
                <Link
                    href={withContext('/')}
                    className="text-sm font-semibold tracking-tight hover:text-primary transition-colors"
                >
                    Page Duplicator
                </Link>
                <PlanBadge />
                <ChannelSelector value={channelId} onChange={setChannelId} plan={plan} />
            </div>
            <div className="flex items-center gap-1">
                <PlanGate requiredTier="starter" fallback={null}>
                    <Button variant="ghost" size="sm" asChild>
                        <Link href={withContext('/history')}>
                            <History />
                            History
                        </Link>
                    </Button>
                </PlanGate>
                <Button variant="ghost" size="sm" asChild>
                    <Link href={withContext('/billing')}>
                        <CreditCard />
                        Billing
                    </Link>
                </Button>
            </div>
        </header>
    );
}
