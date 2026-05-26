'use client';

import { Download, Pencil, Plus, Trash2, Upload, Search, Code2 } from 'lucide-react';
import { toast } from 'sonner';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useMerchantTemplates, useMerchantTemplateMutations, type MerchantTemplateExport } from '@/hooks/use-merchant-templates';
import { useSWRConfig } from 'swr';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';
import { usePlan } from '@/hooks/use-plan';
import { getPlanFeatures } from '@/lib/services/plan-enforcer';

interface Props {
    onAddPlacement: (merchantTemplateId: number) => void;
}

/**
 * Widgets list section shown on the main widgets page. Lists all merchant-created custom
 * templates with inline actions: edit, delete, export, and "Add Placement".
 *
 * Import/export is a plan-gated feature (pro/plus only) — the import button and export
 * icon are hidden when the plan doesn't qualify. The import uses a visually hidden file
 * input triggered programmatically so the button can be styled with shadcn/ui.
 *
 * `onAddPlacement` is a callback to the parent page so the new-placement flow can be
 * initiated with the template pre-selected without navigating away from the list.
 */
export function MerchantTemplateSection({ onAddPlacement }: Props) {
    const { data: templates, isLoading, error } = useMerchantTemplates();
    const { mutate } = useSWRConfig();
    const { deleteTemplate, exportTemplate, importTemplate } = useMerchantTemplateMutations();
    const { withContext } = useSession();
    const router = useRouter();
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [exportingId, setExportingId] = useState<number | null>(null);
    const [importing, setImporting] = useState(false);
    const [search, setSearch] = useState('');
    const importInputRef = useRef<HTMLInputElement | null>(null);
    const { data: plan } = usePlan();
    const importExportEnabled = plan?.tier === 'pro' || plan?.tier === 'plus';

    const features = getPlanFeatures(plan?.tier ?? 'free');
    const publishedCount = templates?.length ?? 0;
    // maxPublishedTemplates is always a finite number (not null) in this app's catalog
    const maxPublished = features.maxPublishedTemplates;
    const atOrNearCap = publishedCount >= maxPublished;

    const filteredTemplates = (templates ?? []).filter((mt) =>
        !search ||
        mt.name.toLowerCase().includes(search.toLowerCase()) ||
        (mt.description ?? '').toLowerCase().includes(search.toLowerCase()),
    );

    const handleDelete = async (id: number) => {
        setDeletingId(id);
        try {
            await deleteTemplate(id);
            toast.success('Widget deleted.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete widget.');
        } finally {
            setDeletingId(null);
        }
    };

    const handleNew = () => {
        const nav = withContext('/widgets/new-template');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleEdit = (id: number) => {
        const nav = withContext(`/widgets/templates/${id}/edit`);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    /**
     * Triggers a browser file download for the exported template JSON. Uses a transient
     * anchor element rather than `window.open` so the download disposition header from
     * the JSON blob is respected and the file saves with a sensible name.
     */
    const downloadExport = (data: MerchantTemplateExport) => {
        const filename = `${data.template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'widget'}.widget.json`;
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);
    };

    const handleExport = async (id: number) => {
        setExportingId(id);
        try {
            downloadExport(await exportTemplate(id));
            toast.success('Widget exported.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to export widget.');
        } finally {
            setExportingId(null);
        }
    };

    const handleImportFile = async (file: File | undefined) => {
        if (!file) return;
        setImporting(true);
        try {
            const parsed = JSON.parse(await file.text()) as MerchantTemplateExport;
            await importTemplate(parsed);
            toast.success('Widget imported.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to import widget.');
        } finally {
            setImporting(false);
            if (importInputRef.current) importInputRef.current.value = '';
        }
    };

    return (
        <div>
            <div className="mb-3 flex items-center justify-between">
                <div>
                    <h2 className="text-sm font-semibold">My Widgets</h2>
                    <p className={`text-xs ${atOrNearCap ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
                        {publishedCount} of {maxPublished} widget{maxPublished === 1 ? '' : 's'} published
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {importExportEnabled && (
                        <>
                            <input
                                ref={importInputRef}
                                type="file"
                                accept="application/json,.json"
                                className="sr-only"
                                onChange={(event) => handleImportFile(event.target.files?.[0])}
                            />
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={importing}
                                onClick={() => importInputRef.current?.click()}
                            >
                                <Upload className="size-3.5" />
                                Import
                            </Button>
                        </>
                    )}
                    <Button size="sm" onClick={handleNew}>
                        <Plus className="size-3.5" />
                        New widget
                    </Button>
                </div>
            </div>

            {!isLoading && templates && templates.length > 0 && (
                <div className="relative mb-3">
                    <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder="Search widgets…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-8 pl-8 text-sm"
                    />
                </div>
            )}

            {isLoading && (
                <div className="flex flex-col gap-3">
                    {[...Array(2)].map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}
                </div>
            )}

            {error && (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-destructive">Failed to load. Check your connection.</p>
                    <Button size="sm" variant="outline" onClick={() => mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/merchant/templates'))}>
                        Retry
                    </Button>
                </div>
            )}

            {!isLoading && !error && (!templates || templates.length === 0) && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-12 text-center">
                    <Code2 className="size-8 text-muted-foreground/40" />
                    <div>
                        <p className="text-sm font-medium">No widgets yet</p>
                        <p className="mt-1 text-xs text-muted-foreground">Create your first custom widget to get started.</p>
                    </div>
                    <Button size="sm" onClick={handleNew}>Create Widget</Button>
                </div>
            )}

            {!isLoading && !error && templates && templates.length > 0 && filteredTemplates.length === 0 && (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
                    <p className="text-sm text-muted-foreground">No widgets match your search.</p>
                </div>
            )}

            {!isLoading && filteredTemplates.length > 0 && (
                <div className="flex flex-col gap-3">
                    {filteredTemplates.map((mt) => (
                        <div
                            key={mt.id}
                            className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
                        >
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                    <p className="text-sm font-medium">{mt.name}</p>
                                    <Badge variant="secondary" className="text-xs">Custom</Badge>
                                    {mt.placementCount > 0 && (
                                        <Badge variant="outline" className="text-xs">
                                            {mt.placementCount} {mt.placementCount === 1 ? 'placement' : 'placements'}
                                        </Badge>
                                    )}
                                </div>
                                {mt.description && (
                                    <p className="text-xs text-muted-foreground">{mt.description}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onAddPlacement(mt.id)}
                                >
                                    Add Placement
                                </Button>
                                {importExportEnabled && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={exportingId === mt.id}
                                        onClick={() => handleExport(mt.id)}
                                    >
                                        <Download className="size-3.5" />
                                    </Button>
                                )}
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleEdit(mt.id)}
                                >
                                    <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-destructive hover:text-destructive"
                                    disabled={deletingId === mt.id}
                                    onClick={() => handleDelete(mt.id)}
                                >
                                    <Trash2 className="size-3.5" />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
