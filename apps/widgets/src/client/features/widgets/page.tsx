'use client';

import { useMemo, useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useWidgetTemplates, useWidgetTemplateMutations } from '@/hooks/use-widget-templates';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { getMaxEnabledTemplates } from '@/lib/services/plan-enforcer';
import { WidgetTemplateCard } from '@/src/client/components/widgets/widget-template-card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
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
import { cn } from '@/lib/utils';

type FilterMode = 'all' | 'enabled' | 'locked';

export default function WidgetsPage() {
    const { data: templates, isLoading, error } = useWidgetTemplates();
    const { enableTemplate, disableTemplate, updateTemplate, updateOutdatedTemplates } = useWidgetTemplateMutations();
    const { plan } = useAppShell();
    const { withContext } = useSession();
    const router = useRouter();

    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<FilterMode>('all');
    const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
    const [bulkUpdating, setBulkUpdating] = useState(false);
    const [bulkCreateNewVersion, setBulkCreateNewVersion] = useState(true);

    const templateList = useMemo(
        () => Array.isArray(templates) ? templates : [],
        [templates],
    );

    const filteredTemplates = useMemo(() => {
        const q = search.trim().toLowerCase();
        return templateList
            .filter((t) => !q || t.name.toLowerCase().includes(q) || (t.description?.toLowerCase().includes(q)))
            .filter((t) =>
                filter === 'all' ||
                (filter === 'enabled' && t.enabled) ||
                (filter === 'locked' && t.locked),
            );
    }, [templateList, search, filter]);

    const outdatedTemplates = useMemo(
        () => templateList.filter(template => template.updateAvailable && !template.locked),
        [templateList],
    );

    /** Enabled-template usage for the plan cap indicator. */
    const enabledCount = useMemo(() => templateList.filter((t) => t.enabled).length, [templateList]);
    const maxEnabled = plan ? getMaxEnabledTemplates(plan.tier) : null;
    const atOrNearCap = maxEnabled !== null && enabledCount >= maxEnabled;

    // The SPA router accepts string paths, so flatten withContext output before pushing.
    const navTo = (path: string, extra?: Record<string, string | number>) => {
        const nav = withContext(path, extra);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleAddPlacement = (templateId: number, configId: number) => {
        navTo('/placements/new', { templateId, configId });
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

    const FILTERS: { value: FilterMode; label: string }[] = [
        { value: 'all', label: 'All' },
        { value: 'enabled', label: 'Enabled' },
        { value: 'locked', label: 'Locked' },
    ];

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-base font-semibold">Widget Templates</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Enable templates for this channel, then add placements to your pages.
                        </p>
                        {/* Usage indicator — shown once templates have loaded */}
                        {!isLoading && templateList.length > 0 && (
                            <p className={cn(
                                'mt-1 text-xs',
                                atOrNearCap ? 'text-destructive font-medium' : 'text-muted-foreground',
                            )}>
                                {maxEnabled === null
                                    ? `${enabledCount} template${enabledCount === 1 ? '' : 's'} enabled`
                                    : `${enabledCount} of ${maxEnabled} templates enabled`}
                            </p>
                        )}
                    </div>
                    {outdatedTemplates.length > 0 && (
                        <Button size="sm" variant="outline" onClick={() => setBulkDialogOpen(true)}>
                            <RefreshCw className="size-3.5" />
                            Update {outdatedTemplates.length}
                        </Button>
                    )}
                </div>

                {/* Search + filter row */}
                {!isLoading && templateList.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-40">
                            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                className="pl-8 h-8 text-sm"
                                placeholder="Search templates…"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        <div className="flex items-center gap-1">
                            {FILTERS.map((f) => (
                                <Button
                                    key={f.value}
                                    size="sm"
                                    variant={filter === f.value ? 'default' : 'outline'}
                                    className="h-8 px-3 text-xs"
                                    onClick={() => setFilter(f.value)}
                                >
                                    {f.label}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}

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

                {!isLoading && !error && templateList.length > 0 && filteredTemplates.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        No templates match your search.
                    </p>
                )}

                {!isLoading && !error && filteredTemplates.length > 0 && (
                    <div className="flex flex-col gap-3">
                        {filteredTemplates.map((template) => (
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
