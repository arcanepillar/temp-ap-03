'use client';

import Link, { useParams } from '@/lib/navigation';
import { ArrowLeft, History, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@arcane/ui';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { MerchantTemplateEditorForm } from '@/src/client/components/widgets/merchant-template-editor-form';
import {
    useMerchantTemplate,
    useMerchantTemplateMutations,
    useMerchantTemplateVersions,
    type MerchantTemplateVersion,
} from '@/hooks/use-merchant-templates';
import { usePlan } from '@/hooks/use-plan';

/**
 * Renders the version history panel for a template when `versionHistoryEnabled` is true
 * (Starter+ plans only). Shows retained snapshot versions with source badges and rollback
 * buttons. Hidden entirely for free-plan stores to avoid fetching version data unnecessarily.
 *
 * Rollback republishes the selected version's template body to BigCommerce and creates
 * a new version record with source='rollback' so the history reflects the operation.
 */
function VersionHistoryPanel({
    templateId,
    versionHistoryEnabled,
}: {
    templateId: number;
    versionHistoryEnabled: boolean;
}) {
    const { data: versions, isLoading } = useMerchantTemplateVersions(templateId, versionHistoryEnabled);
    const { rollbackTemplate } = useMerchantTemplateMutations();
    const [rollingBackId, setRollingBackId] = useState<number | null>(null);
    const [pendingRollback, setPendingRollback] = useState<MerchantTemplateVersion | null>(null);

    if (!versionHistoryEnabled) return null;

    const handleRollback = async () => {
        if (!pendingRollback) return;
        setRollingBackId(pendingRollback.id);
        setPendingRollback(null);
        try {
            await rollbackTemplate(templateId, pendingRollback.id);
            toast.success(`Rolled back to version ${pendingRollback.versionNumber}.`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to roll back widget.');
        } finally {
            setRollingBackId(null);
        }
    };

    return (
        <div className="mb-6 rounded-md border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <History className="size-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold">Version history</h2>
                </div>
                {versions && versions.length > 0 && (
                    <Badge variant="secondary" className="text-xs">
                        {versions.length} retained
                    </Badge>
                )}
            </div>

            {isLoading && (
                <div className="grid gap-2">
                    <Skeleton className="h-12 w-full rounded-md" />
                    <Skeleton className="h-12 w-full rounded-md" />
                </div>
            )}

            {!isLoading && (!versions || versions.length === 0) && (
                <p className="text-sm text-muted-foreground">No retained versions yet.</p>
            )}

            {!isLoading && versions && versions.length > 0 && (
                <div className="grid gap-2">
                    {versions.map((version) => (
                        <div
                            key={version.id}
                            className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
                        >
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <p className="text-sm font-medium">Version {version.versionNumber}</p>
                                    <Badge variant={version.source === 'rollback' ? 'outline' : 'secondary'} className="text-xs">
                                        {version.source}
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {version.name} · {new Date(version.createdAt).toLocaleString()}
                                </p>
                            </div>
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={rollingBackId === version.id}
                                onClick={() => setPendingRollback(version)}
                            >
                                <RotateCcw className="size-3.5" />
                                Roll back
                            </Button>
                        </div>
                    ))}
                </div>
            )}

            <AlertDialog open={!!pendingRollback} onOpenChange={(open) => { if (!open) setPendingRollback(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Roll back to version {pendingRollback?.versionNumber}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will publish version {pendingRollback?.versionNumber} back to BigCommerce and create a new version record.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction variant="default" onClick={handleRollback}>Roll back</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

/**
 * Edit merchant template page. Fetches the template by ID from `useParams`, renders
 * the version history panel (plan-gated), and the editor form pre-populated with the
 * current template state. The `versionHistoryEnabled` flag is derived from plan tier
 * so it's available before the template fetch completes, keeping the UX consistent.
 */
export default function EditMerchantTemplatePage() {
    const params = useParams<{ id: string }>();
    const templateId = Number(params.id);
    const { data: template, isLoading, error } = useMerchantTemplate(
        Number.isInteger(templateId) && templateId > 0 ? templateId : null,
    );
    const { updateTemplate } = useMerchantTemplateMutations();
    const { data: plan } = usePlan();
    const versionHistoryEnabled = plan ? plan.tier !== 'free' : false;

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-7xl">
                <div className="mb-6 flex items-center gap-3">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href="/widgets">
                            <ArrowLeft className="size-4" />
                            Widgets
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-base font-semibold">Edit Custom Widget</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Update the widget used for new placements.
                        </p>
                    </div>
                </div>

                {isLoading && (
                    <div className="flex flex-col gap-4">
                        <Skeleton className="h-20 w-full rounded-lg" />
                        <Skeleton className="h-64 w-full rounded-lg" />
                        <Skeleton className="h-40 w-full rounded-lg" />
                    </div>
                )}

                {error && (
                    <p className="text-sm text-destructive">Failed to load widget.</p>
                )}

                {!isLoading && !error && template && (
                    <>
                        <VersionHistoryPanel
                            templateId={template.id}
                            versionHistoryEnabled={versionHistoryEnabled}
                        />
                        <MerchantTemplateEditorForm
                            initialTemplate={template}
                            submitLabel="Save widget"
                            successMessage="Widget updated."
                            onSave={(data) => updateTemplate(template.id, data)}
                        />
                    </>
                )}
            </div>
        </div>
    );
}
