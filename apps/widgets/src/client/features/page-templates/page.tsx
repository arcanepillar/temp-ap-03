'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageTemplates, type PageTemplateGroupWithState } from '@/hooks/use-page-templates';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';
import { InstallModal } from './install-modal';

const TIER_LABELS: Record<string, string> = {
    pro: 'Pro',
    plus: 'Plus',
};

/**
 * Merchant-facing page template browser.
 *
 * Shows admin-curated page template groups as cards. Locked groups (plan tier
 * below minTier) show an upgrade prompt instead of an install button.
 * Pro+ merchants get the one-click install modal.
 */
export default function PageTemplatesPage() {
    const { data: groups, isLoading, error } = usePageTemplates();
    const { withContext } = useSession();
    const router = useRouter();

    const [installTarget, setInstallTarget] = useState<PageTemplateGroupWithState | null>(null);

    const groupList = Array.isArray(groups) ? groups : [];

    const goToBilling = () => {
        const nav = withContext('/billing');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6">
                    <h1 className="text-base font-semibold">Page Templates</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Install a curated widget bundle onto a new or existing page in one click.
                    </p>
                </div>

                {isLoading && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        {[...Array(4)].map((_, i) => (
                            <Skeleton key={i} className="h-48 w-full rounded-xl" />
                        ))}
                    </div>
                )}

                {error && (
                    <p className="text-sm text-destructive">Failed to load page templates.</p>
                )}

                {!isLoading && !error && groupList.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        No page templates available yet.
                    </p>
                )}

                {!isLoading && !error && groupList.length > 0 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        {groupList.map((group) => (
                            <PageTemplateCard
                                key={group.id}
                                group={group}
                                onInstall={() => setInstallTarget(group)}
                                onUpgrade={goToBilling}
                            />
                        ))}
                    </div>
                )}
            </div>

            <InstallModal
                group={installTarget}
                onClose={() => setInstallTarget(null)}
                onInstalled={() => setInstallTarget(null)}
            />
        </div>
    );
}

interface CardProps {
    group: PageTemplateGroupWithState;
    onInstall: () => void;
    onUpgrade: () => void;
}

/** Single page template group card with thumbnail, description, tier badge, and action. */
function PageTemplateCard({ group, onInstall, onUpgrade }: CardProps) {
    return (
        <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
            {group.thumbnailUrl ? (
                <img
                    src={group.thumbnailUrl}
                    alt={group.name}
                    className="h-36 w-full object-cover"
                />
            ) : (
                <div className="flex h-36 w-full items-center justify-center bg-muted">
                    <span className="text-xs text-muted-foreground">No preview</span>
                </div>
            )}

            <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium leading-snug">{group.name}</p>
                    {group.locked && (
                        <Badge variant="secondary" className="shrink-0 gap-1 text-xs">
                            <Lock className="size-2.5" />
                            {TIER_LABELS[group.minTier] ?? group.minTier}+
                        </Badge>
                    )}
                </div>

                {group.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        {group.description}
                    </p>
                )}

                <p className="text-xs text-muted-foreground">
                    {group.items.length} widget{group.items.length === 1 ? '' : 's'}
                </p>

                <div className="mt-auto">
                    {group.locked ? (
                        <Button size="sm" variant="outline" className="w-full" onClick={onUpgrade}>
                            Upgrade to install
                        </Button>
                    ) : (
                        <Button size="sm" className="w-full" onClick={onInstall}>
                            Install
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
