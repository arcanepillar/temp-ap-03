'use client';

import { useState } from 'react';
import { Settings2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSWRConfig } from 'swr';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { useChannels } from '@/hooks/use-channels';
import type { PlanInfo } from '@/types';

interface Props {
    plan: PlanInfo;
}

/**
 * Popover that lets a paid-plan merchant explicitly choose which channels their
 * subscription covers. The selection is capped at plan.channelCount. On save it
 * PATCHes /api/bc/channels/activate and revalidates the plan SWR cache so the
 * channel selector reflects the change immediately.
 */
export function ChannelManager({ plan }: Props) {
    const { data } = useChannels();
    const channels = data?.data ?? [];
    const { mutate } = useSWRConfig();

    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    // Initialise selection from existing activated IDs, or the first channelCount channels.
    const defaultSelection = (): Set<number> => {
        if (plan.activatedChannelIds.length > 0) {
            return new Set(plan.activatedChannelIds);
        }
        return new Set(channels.slice(0, plan.channelCount).map((ch) => ch.id));
    };

    const [selected, setSelected] = useState<Set<number>>(defaultSelection);

    // Re-seed when popover opens so it always reflects the latest saved state.
    const handleOpenChange = (next: boolean) => {
        if (next) setSelected(defaultSelection());
        setOpen(next);
    };

    const toggle = (id: number) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else if (next.size < plan.channelCount) {
                next.add(id);
            }
            return next;
        });
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await fetch('/api/bc/channels/activate', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channelIds: Array.from(selected) }),
            });
            if (!res.ok) {
                const err = await res.json() as { error?: string };
                throw new Error(err.error ?? 'Failed to save channel selection.');
            }
            await mutate('/api/plan');
            toast.success('Channel selection saved.');
            setOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save.');
        } finally {
            setSaving(false);
        }
    };

    if (channels.length <= 1) return null;

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            {/* Styled directly — avoid asChild+Slot.Root which crashes with React.Children.only */}
            <PopoverTrigger
                aria-label="Manage active channels"
                className="inline-flex size-7 items-center justify-center rounded-[min(var(--radius-md),12px)] border-transparent bg-transparent text-sm font-medium transition-all hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
            >
                <Settings2 className="size-3.5" />
            </PopoverTrigger>
            <PopoverContent className="w-72 p-4" align="start">
                <div className="mb-3">
                    <p className="text-sm font-semibold">Active channels</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Select up to {plan.channelCount} channel{plan.channelCount !== 1 ? 's' : ''} covered by your plan.
                    </p>
                </div>

                <div className="flex flex-col gap-2">
                    {channels.map((ch) => {
                        const isChecked = selected.has(ch.id);
                        const isDisabled = !isChecked && selected.size >= plan.channelCount;
                        return (
                            <div key={ch.id} className="flex items-center gap-2">
                                <Checkbox
                                    id={`ch-${ch.id}`}
                                    checked={isChecked}
                                    onCheckedChange={() => toggle(ch.id)}
                                    disabled={isDisabled || saving}
                                />
                                <Label
                                    htmlFor={`ch-${ch.id}`}
                                    className={isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
                                >
                                    {ch.name}
                                </Label>
                            </div>
                        );
                    })}
                </div>

                <p className="mt-3 text-[11px] text-muted-foreground">
                    {selected.size} / {plan.channelCount} selected
                </p>

                <Button
                    size="sm"
                    className="mt-3 w-full"
                    onClick={handleSave}
                    disabled={saving || selected.size === 0}
                >
                    {saving && <Loader2 className="animate-spin" />}
                    Save
                </Button>
            </PopoverContent>
        </Popover>
    );
}
