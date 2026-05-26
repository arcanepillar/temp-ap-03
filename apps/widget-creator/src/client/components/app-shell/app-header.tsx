'use client';

import { CreditCard } from 'lucide-react';
import Link from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { ChannelSelector } from '@arcane/ui';
import { PlanBadge } from '@/src/client/components/shared/plan-badge';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { useChannels } from '@/hooks/use-channels';

/**
 * Fixed top bar rendered across all feature pages. Shows the app title, current plan
 * badge, channel selector, and a quick-access billing link. The channel selector
 * updates the globally-selected channelId in AppShellContext so all feature pages
 * filter their content to the active channel automatically.
 */
export function AppHeader() {
    const { channelId, setChannelId, plan } = useAppShell();
    const { withContext } = useSession();
    const { data: channelsData, isLoading: channelsLoading } = useChannels();

    return (
        <header className="flex shrink-0 items-center justify-between border-b border-border bg-background px-4 py-2.5">
            <div className="flex items-center gap-3">
                <Link
                    href={withContext('/')}
                    className="text-sm font-semibold tracking-tight hover:text-primary transition-colors"
                >
                    Widget Creator
                </Link>
                <PlanBadge />
                <ChannelSelector
                    value={channelId}
                    onChange={setChannelId}
                    channels={channelsData?.data ?? []}
                    isLoading={channelsLoading}
                    plan={plan}
                />
            </div>
            <div className="flex items-center gap-1">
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
