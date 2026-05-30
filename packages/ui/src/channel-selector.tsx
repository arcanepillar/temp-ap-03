'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Badge } from './badge';
import { Skeleton } from './skeleton';

export interface ChannelOption {
    id: number;
    name: string;
}

export interface ChannelSelectorPlanInfo {
    tier: string;
    lockedChannelId: number | null;
    activatedChannelIds: number[];
    channelCount: number;
}

interface Props {
    value: number;
    onChange: (channelId: number) => void;
    /** Channel list from the store. Pass the raw data array from your channels hook. */
    channels: ChannelOption[];
    isLoading: boolean;
    /** Plan info used to determine which channels are locked or need an add-on. */
    plan: ChannelSelectorPlanInfo | undefined;
}

/**
 * Channel selector scoped by both the store's available channels and the current
 * subscription entitlement. Purely presentational — caller passes `channels` and
 * `isLoading` from their own `useChannels()` hook.
 *
 * Free plan: locked to the first channel used; all others are disabled.
 * Paid plan: uses the explicit activatedChannelIds allowlist if configured, otherwise
 * falls back to position-based coverage (first channelCount channels by index).
 */
export function ChannelSelector({ value, onChange, channels, isLoading, plan }: Props) {
    if (isLoading) {
        return <Skeleton className="h-8 w-40 rounded-md" />;
    }

    // A single-channel store has no meaningful choice to present.
    if (channels.length <= 1) return null;

    const isFree = plan?.tier === 'free';
    const lockedChannelId = plan?.lockedChannelId ?? null;
    const activatedIds = plan?.activatedChannelIds ?? [];
    const coveredChannels = plan?.channelCount ?? 1;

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
                                            + Add channel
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
            {!isFree && channels.some((ch, idx) =>
                activatedIds.length > 0 ? !activatedIds.includes(ch.id) : idx + 1 > coveredChannels
            ) && (
                <p className="text-[10px] text-muted-foreground/70">
                    Channels marked "+ Add channel" require a paid add-on. Manage them in Billing.
                </p>
            )}
        </div>
    );
}
