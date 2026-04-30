'use client';

import { useState } from 'react';
import { ArrowRight, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MergeDialog } from './merge-dialog';
import { toast } from 'sonner';

type CopyMode = 'full' | 'selective';

interface Props {
    canCopy: boolean;
    canCopySelected: boolean;
    canFullCopy: boolean;
    isNewDest: boolean;
    onCopy: (mergeStrategy: 'overwrite' | 'merge', mode: CopyMode) => Promise<void>;
    isLoading: boolean;
    isPro: boolean;
    // Plan info passed from PageDuplicator (which owns usePlan) — avoids a second
    // usePlan() call here that would cause a server/client hydration mismatch.
    planTier: string | undefined;
    planRemaining: number | undefined;
}

/**
 * Owns the final action semantics for each plan tier. Pro saves the current draft,
 * while lower tiers still choose between overwrite and merge for full-page copy.
 */
export function ActionBar({
    canCopy,
    canCopySelected,
    canFullCopy,
    isNewDest,
    onCopy,
    isLoading,
    isPro,
    planTier,
    planRemaining,
}: Props) {
    const [showMerge, setShowMerge] = useState(false);
    const [pendingMode, setPendingMode] = useState<CopyMode>('full');

    const hitFreeLimit = planTier === 'free' && (planRemaining ?? 1) <= 0;

    const runCopy = async (strategy: 'overwrite' | 'merge', mode: CopyMode) => {
        setPendingMode(mode);
        await onCopy(strategy, mode);
    };

    const handleFullClick = () => {
        if (hitFreeLimit) {
            toast.error("You've used all 5 free duplications. Upgrade to continue.");
            return;
        }
        // New-page copies have no existing content to merge with, so skip the dialog entirely.
        if (isNewDest) {
            void runCopy('overwrite', 'full');
            return;
        }
        setPendingMode('full');
        setShowMerge(true);
    };

    const handleSelectiveClick = () => {
        void runCopy('overwrite', 'selective');
    };

    const handleMergeSelect = async (strategy: 'overwrite' | 'merge') => {
        setShowMerge(false);
        await runCopy(strategy, pendingMode);
    };

    const duplicateDisabled = !canCopy || !canFullCopy || isLoading || hitFreeLimit;
    const saveDisabled = !canCopySelected || isLoading || hitFreeLimit;

    return (
        <>
            <div className="flex items-center justify-between border-t border-border bg-background px-4 py-3">
                {planTier === 'free' && planRemaining !== undefined && (
                    <span className="text-xs text-muted-foreground">
                        {planRemaining} duplication{planRemaining !== 1 ? 's' : ''} remaining
                    </span>
                )}

                <div className="ml-auto flex items-center gap-2">
                    {isPro ? (
                        <Button
                            size="sm"
                            onClick={handleSelectiveClick}
                            disabled={saveDisabled}
                        >
                            {isLoading && pendingMode === 'selective' ? (
                                <Loader2 className="animate-spin" />
                            ) : (
                                <Save />
                            )}
                            Save
                        </Button>
                    ) : (
                        <Button
                            size="sm"
                            onClick={handleFullClick}
                            disabled={duplicateDisabled}
                        >
                            {isLoading && pendingMode === 'full' ? (
                                <Loader2 className="animate-spin" />
                            ) : (
                                <ArrowRight />
                            )}
                            Duplicate
                        </Button>
                    )}
                </div>
            </div>

            {!isPro && showMerge && (
                <MergeDialog
                    isOpen={showMerge}
                    onSelect={handleMergeSelect}
                    onClose={() => setShowMerge(false)}
                    isLoading={isLoading}
                />
            )}
        </>
    );
}
