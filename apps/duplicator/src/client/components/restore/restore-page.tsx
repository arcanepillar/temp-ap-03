'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { useAppShell } from '@/context/app-shell';
import { useRestorePoints } from '@/hooks/use-restore-points';
import { RestorePointCard } from './restore-point-card';

/**
 * Lists all restore points for the active channel, grouped by template+entity.
 * Every duplication auto-captures a snapshot of the destination, so this list
 * fills naturally as merchants use the app.
 */
export function RestorePage() {
    const { channelId } = useAppShell();
    const { data, isLoading, mutate } = useRestorePoints(true, channelId);
    const points = data?.data ?? [];

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Restore Points</h2>
                    <p className="text-xs text-muted-foreground">
                        Channel {channelId} · Snapshots captured before each copy
                    </p>
                </div>

                <div className="flex flex-col gap-3">
                    {isLoading && Array.from({ length: 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}

                    {!isLoading && points.length === 0 && (
                        <p className="py-16 text-center text-sm text-muted-foreground">
                            No restore points yet. They are captured automatically before each duplication.
                        </p>
                    )}

                    {points.map((point) => (
                        <RestorePointCard
                            key={point.id}
                            point={point}
                            // Revalidate after a restore so the list reflects that the
                            // page content has been rolled back.
                            onRestored={() => mutate()}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}
