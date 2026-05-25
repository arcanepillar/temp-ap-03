'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useChannels } from '@/hooks/use-channels';
import { useHydrated } from '@/hooks/use-hydrated';
import type { PlanInfo } from '@/types';

interface Props {
    value: number;
    onChange: (channelId: number) => void;
    plan: PlanInfo | undefined;
}

/**
 * Channel selector scoped by both the store's available channels and the current
 * subscription entitlement.
 */
export function ChannelSelector({ value, onChange, plan }: Props) {
    const isHydrated = useHydrated();
    const { data, isLoading } = useChannels();
    const channels = data?.data ?? [];

    const isFree = plan?.tier === 'free';
    const lockedChannelId = plan?.lockedChannelId ?? null;
    // Paid plans: if the merchant has explicitly configured an allowlist, use it.
    // If empty (not yet configured), fall back to the first channelCount channels by index.
    const activatedIds = plan?.activatedChannelIds ?? [];
    const coveredChannels = plan?.channelCount ?? 1;

    if (!isHydrated || isLoading) {
        return <Skeleton className="h-8 w-40 rounded-md" />;
    }

    // A single-channel store has no meaningful choice to present.
    if (channels.length <= 1) return null;

    return (
        <div className="flex flex-col gap-1">
            <Select
                value={String(value)}
                onValueChange={(v) => onChange(Number(v))}
            >
                <SelectTrigger className="h-8 w-44 text-sm">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {channels.map((ch, idx) => {
                        // Free plan: locked to the first channel used; all others are disabled.
                        const lockedOut = isFree && lockedChannelId !== null && ch.id !== lockedChannelId;
                        // Paid plans: use the explicit allowlist if configured, otherwise fall
                        // back to position-based (first channelCount channels).
                        const needsAddOn = !isFree && (
                            activatedIds.length > 0
                                ? !activatedIds.includes(ch.id)
                                : idx + 1 > coveredChannels
                        );
                        const isDisabled = lockedOut || needsAddOn;
                        return (
                            <SelectItem
                                key={ch.id}
                                value={String(ch.id)}
                                disabled={isDisabled}
                            >
                                <span className="flex items-center gap-2">
                                    {ch.name}
                                    {lockedOut && (
                                        <Badge variant="outline" className="text-[10px]">
                                            Upgrade
                                        </Badge>
                                    )}
                                    {needsAddOn && (
                                        <Badge variant="outline" className="text-[10px]">
                                            Add-on
                                        </Badge>
                                    )}
                                </span>
                            </SelectItem>
                        );
                    })}
                </SelectContent>
            </Select>
            {isFree && lockedChannelId === null && (
                <p className="text-[10px] text-muted-foreground/70">
                    Free plan locks to the first channel you use.
                </p>
            )}
            {isFree && lockedChannelId !== null && (
                <p className="text-[10px] text-muted-foreground/70">
                    Free plan is locked to this channel. Upgrade to use others.
                </p>
            )}
        </div>
    );
}
