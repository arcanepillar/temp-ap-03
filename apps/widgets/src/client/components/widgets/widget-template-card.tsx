'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Link from '@/lib/navigation';
import { useSession } from '@/context/session';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { TemplateTierBadge } from './template-tier-badge';
import type { TemplateWithState } from '@/hooks/use-widget-templates';
import { formatTemplateVersion } from '@/lib/template-version';

const COMPATIBILITY_VARIANTS: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
    safe: 'outline',
    review: 'secondary',
    breaking: 'destructive',
};

const getCompatibilityLabel = (level: string) => {
    if (level === 'review') return 'Review';
    if (level === 'breaking') return 'Breaking';
    return 'Safe';
};

interface Props {
    template: TemplateWithState;
    onEnable: (id: number) => Promise<void>;
    onDisable: (id: number) => Promise<void>;
    onUpdate: (id: number, createNewVersion: boolean) => Promise<void>;
    onAddPlacement: (templateId: number, configId: number) => void;
}

export function WidgetTemplateCard({ template, onEnable, onDisable, onUpdate, onAddPlacement }: Props) {
    const { withContext } = useSession();
    const [toggling, setToggling] = useState(false);
    const [updating, setUpdating] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
    const [createNewVersion, setCreateNewVersion] = useState(true);
    const [previewOpen, setPreviewOpen] = useState(false);

    const handleToggle = async () => {
        setToggling(true);
        try {
            if (template.enabled) {
                await onDisable(template.id);
            } else {
                await onEnable(template.id);
                setExpanded(true);
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to update template.');
        } finally {
            setToggling(false);
        }
    };

    const handleUpdate = async () => {
        setUpdating(true);
        try {
            await onUpdate(template.id, createNewVersion);
            toast.success('Template updated.');
            setUpdateDialogOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to update template.');
        } finally {
            setUpdating(false);
        }
    };

    return (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
            {/* Update-available strip — shown at the top of the card for high visibility */}
            {template.updateAvailable && !template.locked && (
                <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-900 dark:bg-amber-950/30">
                    <span className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                        <RefreshCw className="size-3" />
                        Update available — v{formatTemplateVersion(template.version)} ready to push
                    </span>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
                        onClick={() => setUpdateDialogOpen(true)}
                        disabled={updating}
                    >
                        Update
                    </Button>
                </div>
            )}
            {/* Header */}
            <div className="flex flex-wrap items-start gap-3 p-4">
                {template.thumbnailUrl && (
                    <button
                        type="button"
                        className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted ring-offset-background transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        onClick={() => setPreviewOpen(true)}
                        title="Preview thumbnail"
                    >
                        <img
                            src={template.thumbnailUrl}
                            alt={template.name}
                            className="size-full object-cover"
                        />
                    </button>
                )}
                <div className="min-w-0 flex-[1_1_14rem]">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">{template.name}</span>
                        <Badge variant="outline" className="text-xs">Latest v{formatTemplateVersion(template.version)}</Badge>
                        <Badge
                            variant={COMPATIBILITY_VARIANTS[template.compatibilityLevel] ?? 'outline'}
                            className="text-xs"
                        >
                            {getCompatibilityLabel(template.compatibilityLevel)}
                        </Badge>
                        <TemplateTierBadge minTier={template.minTier} locked={template.locked} />
                        {template.enabled && (
                            <Badge variant="secondary" className="text-xs">Enabled</Badge>
                        )}
                        {template.enabled && !template.updateAvailable && template.storeVersion !== null && (
                            <Badge variant="outline" className="text-xs">Current</Badge>
                        )}
                        {template.enabled && template.storeVersion !== null && (
                            <Badge
                                variant={template.updateAvailable ? 'destructive' : 'outline'}
                                className="text-xs"
                            >
                                Store v{formatTemplateVersion(template.storeVersion)}
                            </Badge>
                        )}
                        {template.placementCount > 0 && (
                            <Badge variant="outline" className="text-xs">
                                {template.placementCount} {template.placementCount === 1 ? 'placement' : 'placements'}
                            </Badge>
                        )}
                    </div>
                    {template.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{template.description}</p>
                    )}
                    {template.storeUpdateError && (
                        <p className="mt-1 text-xs text-destructive line-clamp-2">
                            Last update failed: {template.storeUpdateError}
                        </p>
                    )}
                </div>
                <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
                    {template.locked ? (
                        <Button variant="outline" size="sm" asChild>
                            <Link href={withContext('/billing')}>
                                <Zap className="size-3.5" />
                                Upgrade
                            </Link>
                        </Button>
                    ) : (
                        <>
                            {template.updateAvailable && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setUpdateDialogOpen(true)}
                                    disabled={updating}
                                >
                                    <RefreshCw className="size-3.5" />
                                    Update
                                </Button>
                            )}
                            <Switch
                                checked={template.enabled}
                                onCheckedChange={handleToggle}
                                disabled={toggling || updating}
                            />
                        </>
                    )}
                    {template.enabled && template.configs.length > 0 && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpanded((v) => !v)}
                        >
                            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                        </Button>
                    )}
                </div>
            </div>

            {/* Config list — only shown when enabled and expanded */}
            {template.enabled && expanded && template.configs.length > 0 && (
                <div className="border-t border-border divide-y divide-border">
                    {template.configs.map((config) => (
                        <div key={config.id} className="flex items-center gap-3 px-4 py-3">
                            {config.previewImageUrl && (
                                <div className="relative size-10 shrink-0 overflow-hidden rounded bg-muted">
                                    <img
                                        src={config.previewImageUrl}
                                        alt={config.name}
                                        className="size-full object-cover"
                                    />
                                </div>
                            )}
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium">{config.name}</p>
                                {config.description && (
                                    <p className="text-xs text-muted-foreground">{config.description}</p>
                                )}
                            </div>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onAddPlacement(template.id, config.id)}
                            >
                                Add Placement
                            </Button>
                        </div>
                    ))}
                </div>
            )}

            {template.enabled && template.configs.length === 0 && (
                <div className="border-t border-border px-4 py-3">
                    <Badge variant="outline" className="text-xs text-muted-foreground">No configs available</Badge>
                </div>
            )}

            {/* Thumbnail preview lightbox */}
            {template.thumbnailUrl && (
                <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                    <DialogContent className="max-w-2xl p-0 overflow-hidden">
                        <DialogHeader className="px-4 pt-4 pb-2">
                            <DialogTitle className="text-sm">{template.name}</DialogTitle>
                            {template.description && (
                                <DialogDescription className="text-xs">{template.description}</DialogDescription>
                            )}
                        </DialogHeader>
                        <img
                            src={template.thumbnailUrl}
                            alt={template.name}
                            className="w-full object-contain max-h-[70vh]"
                        />
                    </DialogContent>
                </Dialog>
            )}

            <Dialog open={updateDialogOpen} onOpenChange={setUpdateDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Update BigCommerce template</DialogTitle>
                        <DialogDescription>
                            Store v{template.storeVersion === null ? '-' : formatTemplateVersion(template.storeVersion)} to v{formatTemplateVersion(template.version)}
                        </DialogDescription>
                    </DialogHeader>

                    {template.versionNotes && (
                        <div className="rounded-md border border-border bg-muted/30 p-3">
                            <p className="mb-1 text-xs font-medium text-muted-foreground">Version notes</p>
                            <p className="whitespace-pre-wrap text-sm">{template.versionNotes}</p>
                        </div>
                    )}

                    <div className="flex items-center gap-2">
                        <Badge
                            variant={COMPATIBILITY_VARIANTS[template.compatibilityLevel] ?? 'outline'}
                            className="text-xs"
                        >
                            {getCompatibilityLabel(template.compatibilityLevel)}
                        </Badge>
                        {template.storeUpdateAttemptAt && (
                            <span className="text-xs text-muted-foreground">
                                Last attempted {new Date(template.storeUpdateAttemptAt).toLocaleString()}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-3 rounded-md border border-border p-3">
                        <Checkbox
                            id={`create-new-version-${template.id}`}
                            checked={createNewVersion}
                            onCheckedChange={(checked) => setCreateNewVersion(checked === true)}
                        />
                        <Label
                            htmlFor={`create-new-version-${template.id}`}
                            className="text-sm font-normal"
                        >
                            Create new BigCommerce template version
                        </Label>
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setUpdateDialogOpen(false)}
                            disabled={updating}
                        >
                            Cancel
                        </Button>
                        <Button onClick={handleUpdate} disabled={updating}>
                            <RefreshCw className="size-3.5" />
                            Update
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
