'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useWidgetTemplates, useWidgetTemplateMutations } from '@/hooks/use-widget-templates';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { canPerformAction } from '@/lib/services/plan-enforcer';
import { WidgetTemplateCard } from '@/app/components/widgets/widget-template-card';
import { MerchantTemplateSection } from '@/app/components/widgets/merchant-template-section';
import { Button } from '@/components/ui/button';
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
import { Skeleton } from '@/components/ui/skeleton';

export default function WidgetsPage() {
    const { data: templates, isLoading, error } = useWidgetTemplates();
    const { enableTemplate, disableTemplate, updateTemplate, updateOutdatedTemplates } = useWidgetTemplateMutations();
    const { withContext } = useSession();
    const { plan } = useAppShell();
    const router = useRouter();
    const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
    const [bulkUpdating, setBulkUpdating] = useState(false);
    const [bulkCreateNewVersion, setBulkCreateNewVersion] = useState(true);

    const planTier = typeof plan?.tier === 'string' ? plan.tier.toLowerCase() : undefined;
    const canUseMerchantTemplates = !planTier || Boolean(plan?.isAdmin) || canPerformAction(planTier, 'merchantTemplates');
    const templateList = useMemo(
        () => Array.isArray(templates) ? templates : [],
        [templates],
    );
    const outdatedTemplates = useMemo(
        () => templateList.filter(template => template.updateAvailable && !template.locked),
        [templateList],
    );

    // App Router router.push only accepts strings; convert withContext output manually.
    const navTo = (path: string, extra?: Record<string, string | number>) => {
        const nav = withContext(path, extra);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleAddPlacement = (templateId: number, configId: number) => {
        navTo('/placements/new', { templateId, configId });
    };

    const handleAddMerchantPlacement = (merchantTemplateId: number) => {
        navTo('/placements/new', { merchantTemplateId });
    };

    const handleBulkUpdate = async () => {
        if (templateList.length === 0) return;
        setBulkUpdating(true);
        try {
            const result = await updateOutdatedTemplates(templateList, bulkCreateNewVersion);
            if (result.failed > 0) {
                toast.error(`${result.failed} of ${result.attempted} template updates failed.`);
            } else {
                toast.success(`${result.attempted} template${result.attempted === 1 ? '' : 's'} updated.`);
                setBulkDialogOpen(false);
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to update templates.');
        } finally {
            setBulkUpdating(false);
        }
    };

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-base font-semibold">Widget Templates</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Enable templates for this channel, then add placements to your pages.
                        </p>
                    </div>
                    {outdatedTemplates.length > 0 && (
                        <Button size="sm" variant="outline" onClick={() => setBulkDialogOpen(true)}>
                            <RefreshCw className="size-3.5" />
                            Update {outdatedTemplates.length}
                        </Button>
                    )}
                </div>

                {isLoading && (
                    <div className="flex flex-col gap-3">
                        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}
                    </div>
                )}

                {error && (
                    <p className="text-sm text-destructive">Failed to load templates.</p>
                )}

                {!isLoading && !error && templateList.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        No templates available yet. Ask the app admin to create some.
                    </p>
                )}

                {!isLoading && !error && templateList.length > 0 && (
                    <div className="flex flex-col gap-3">
                        {templateList.map((template) => (
                            <WidgetTemplateCard
                                key={template.id}
                                template={template}
                                onEnable={enableTemplate}
                                onDisable={disableTemplate}
                                onUpdate={updateTemplate}
                                onAddPlacement={handleAddPlacement}
                            />
                        ))}
                    </div>
                )}

                {/* Merchant templates — Plus+ only */}
                {canUseMerchantTemplates && (
                    <div className="mt-10 border-t border-border pt-8">
                        <MerchantTemplateSection onAddPlacement={handleAddMerchantPlacement} />
                    </div>
                )}

                <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Update outdated templates</DialogTitle>
                            <DialogDescription>
                                Push {outdatedTemplates.length} outdated template{outdatedTemplates.length === 1 ? '' : 's'} to BigCommerce.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="flex items-center gap-3 rounded-md border border-border p-3">
                            <Checkbox
                                id="bulk-create-new-version"
                                checked={bulkCreateNewVersion}
                                onCheckedChange={(checked) => setBulkCreateNewVersion(checked === true)}
                            />
                            <Label htmlFor="bulk-create-new-version" className="text-sm font-normal">
                                Create new BigCommerce template versions
                            </Label>
                        </div>

                        <DialogFooter>
                            <Button variant="outline" onClick={() => setBulkDialogOpen(false)} disabled={bulkUpdating}>
                                Cancel
                            </Button>
                            <Button onClick={handleBulkUpdate} disabled={bulkUpdating || outdatedTemplates.length === 0}>
                                <RefreshCw className="size-3.5" />
                                Update all
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
