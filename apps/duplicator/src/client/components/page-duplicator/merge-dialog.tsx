'use client';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Layers, Trash2 } from 'lucide-react';

interface Props {
    isOpen: boolean;
    onSelect: (strategy: 'overwrite' | 'merge') => void;
    onClose: () => void;
    isLoading?: boolean;
}

/**
 * Lower-tier confirmation dialog for copying into an existing destination page.
 */
export function MergeDialog({ isOpen, onSelect, onClose, isLoading }: Props) {
    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>Copy to existing page</DialogTitle>
                    <DialogDescription>
                        Choose how to handle existing content on the destination page.
                    </DialogDescription>
                </DialogHeader>

                <div className="mt-2 flex flex-col gap-3">
                    <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => onSelect('overwrite')}
                        className="flex items-start gap-3 rounded-lg border border-border p-4 text-left transition-colors hover:bg-muted/50 disabled:opacity-50"
                    >
                        <Trash2 className="mt-0.5 size-4 shrink-0 text-destructive" />
                        <div>
                            <p className="text-sm font-medium">Overwrite</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Replace all existing content with the source page content.
                            </p>
                        </div>
                    </button>

                    <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => onSelect('merge')}
                        className="flex items-start gap-3 rounded-lg border border-border p-4 text-left transition-colors hover:bg-muted/50 disabled:opacity-50"
                    >
                        <Layers className="mt-0.5 size-4 shrink-0 text-primary" />
                        <div>
                            <p className="text-sm font-medium">Merge</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Append source content after existing content on each region.
                            </p>
                        </div>
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
