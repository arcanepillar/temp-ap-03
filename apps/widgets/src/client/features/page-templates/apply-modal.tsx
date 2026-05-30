'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import { CheckCircle2, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppShell } from '@/context/app-shell';
import type { PageTemplateWithState, ApplyPageTemplateInput, ApplyPageTemplateResult } from '@/hooks/use-page-templates';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

interface BcPage {
    id: number;
    name: string;
    url: string;
    template_file?: string;
}

interface BcRegion {
    name: string;
    label?: string;
}

interface Props {
    template: PageTemplateWithState | null;
    onClose: () => void;
    onApplied: () => void;
    apply: (templateId: number, input: ApplyPageTemplateInput) => Promise<ApplyPageTemplateResult>;
}

/**
 * Modal that walks the merchant through applying a page template to a BC page.
 *
 * Step 1: Choose "New page" or "Existing page".
 * Step 2 (new): Provide a page name + URL slug.
 * Step 2 (existing): Select from the store's BC content pages list.
 * Step 3: Select a non-global region (loaded from BC regions API for the resolved template file).
 *
 * The dependency check panel always shows — the Apply button is disabled until all
 * required widget templates are enabled (use Bulk Enable on the card first).
 */
export default function ApplyModal({ template, onClose, onApplied, apply }: Props) {
    const { channelId } = useAppShell();

    const [mode, setMode] = useState<'new' | 'existing'>('new');

    // New-page fields
    const [pageName, setPageName] = useState('');
    const [pageSlug, setPageSlug] = useState('');

    // Existing-page fields
    const [existingPageId, setExistingPageId] = useState<string>('');

    // Region selection
    const [regionName, setRegionName] = useState('');

    const [applying, setApplying] = useState(false);

    // Load store's BC content pages for the existing-page selector.
    const { data: pagesData, isLoading: pagesLoading } = useSWR<{ data: BcPage[] }>(
        template && mode === 'existing' ? `/api/bc/pages?channel_id=${channelId}` : null,
        fetcher,
    );
    const pages: BcPage[] = pagesData?.data ?? [];

    // For existing mode, BC's pages list API does not reliably return template_file, so
    // we fall back to "pages/page" — the standard template for BC content pages.
    // For new mode, we use "pages/page" to query regions — BC assigns "pages/custom" as
    // the template_file for DB-created content pages, but most themes don't define a
    // pages/custom template. pages/page shares the same regions in practice.
    const selectedPage = pages.find((p) => String(p.id) === existingPageId);
    const templateFile =
        mode === 'existing'
            ? (selectedPage?.template_file ?? (existingPageId ? 'pages/page' : null))
            : 'pages/page';

    // Load BC regions for the resolved template file.
    // BC's /content/regions response only has { name } — there is no global boolean.
    // All returned regions are valid placement targets.
    const { data: regionsData, isLoading: regionsLoading } = useSWR(
        template && templateFile
            ? `/api/bc/regions?template_file=${encodeURIComponent(templateFile)}`
            : null,
        fetcher,
    );
    const regions: BcRegion[] = regionsData?.data ?? [];

    // Reset derived fields when mode changes.
    const handleModeChange = (next: 'new' | 'existing') => {
        setMode(next);
        setExistingPageId('');
        setRegionName('');
    };

    const allDepsEnabled = (template?.dependencies ?? []).every((d) => d.enabled);
    const hasDeps = (template?.dependencies?.length ?? 0) > 0;

    const canSubmit = () => {
        if (!allDepsEnabled) return false;
        if (!regionName) return false;
        if (mode === 'new') return pageName.trim() !== '' && pageSlug.trim() !== '';
        return existingPageId !== '';
    };

    const handleApply = async () => {
        if (!template || !channelId) return;
        setApplying(true);
        try {
            await apply(template.id, {
                channelId,
                mode,
                regionName,
                ...(mode === 'new'
                    ? { pageName: pageName.trim(), pageSlug: pageSlug.trim() }
                    : { existingPageId: Number(existingPageId) }),
            });
            toast.success('Page template applied.');
            onApplied();
            onClose();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Apply failed.');
        } finally {
            setApplying(false);
        }
    };

    return (
        <Dialog open={template !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Apply — {template?.name}</DialogTitle>
                    <DialogDescription>
                        Choose a page and region to apply this template to.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-5 py-2">
                    {/* Dependency readiness panel */}
                    {hasDeps && (
                        <div className="rounded-lg border border-border bg-muted/30 p-3">
                            <p className="mb-2 text-xs font-medium text-muted-foreground">
                                Required widget templates
                            </p>
                            <div className="flex flex-col gap-1.5">
                                {template!.dependencies.map((dep) => (
                                    <div key={dep.id} className="flex items-center gap-2">
                                        {dep.enabled
                                            ? <CheckCircle2 className="size-3.5 shrink-0 text-green-500" />
                                            : <Circle className="size-3.5 shrink-0 text-amber-500" />}
                                        <span className="text-xs">
                                            {dep.widgetTemplate.name}
                                            {!dep.enabled && (
                                                <span className="ml-1 text-muted-foreground">— not enabled</span>
                                            )}
                                        </span>
                                    </div>
                                ))}
                            </div>
                            {!allDepsEnabled && (
                                <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                                    Enable all required widget templates before applying. Use "Enable required widgets" on the template card.
                                </p>
                            )}
                        </div>
                    )}

                    {/* Mode toggle */}
                    <div className="flex flex-col gap-1.5">
                        <Label>Target page</Label>
                        <Select value={mode} onValueChange={(v) => handleModeChange(v as 'new' | 'existing')}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="new">Create a new page</SelectItem>
                                <SelectItem value="existing">Use an existing page</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* New page fields */}
                    {mode === 'new' && (
                        <>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="page-name">Page name</Label>
                                <Input
                                    id="page-name"
                                    placeholder="e.g. Seasonal Landing"
                                    value={pageName}
                                    onChange={(e) => { setPageName(e.target.value); setRegionName(''); }}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="page-slug">URL slug</Label>
                                <Input
                                    id="page-slug"
                                    placeholder="e.g. seasonal-landing"
                                    value={pageSlug}
                                    onChange={(e) => setPageSlug(e.target.value)}
                                />
                                <p className="text-xs text-muted-foreground">
                                    The page is created as hidden; publish it from the BC admin when ready.
                                </p>
                            </div>
                        </>
                    )}

                    {/* Existing page selector */}
                    {mode === 'existing' && (
                        <div className="flex flex-col gap-1.5">
                            <Label>Page</Label>
                            {pagesLoading ? (
                                <Skeleton className="h-9 w-full" />
                            ) : pages.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No pages found in this channel.</p>
                            ) : (
                                <Select
                                    value={existingPageId}
                                    onValueChange={(v) => { setExistingPageId(v); setRegionName(''); }}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select a page" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {pages.map((p) => (
                                            <SelectItem key={p.id} value={String(p.id)}>
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    )}

                    {/* Region selector — always shown for new pages; shown after page selection for existing pages */}
                    {(mode === 'new' || (mode === 'existing' && existingPageId)) && (
                        <div className="flex flex-col gap-1.5">
                            <Label>Region</Label>
                            {regionsLoading ? (
                                <Skeleton className="h-9 w-full" />
                            ) : regions.length > 0 ? (
                                <Select value={regionName} onValueChange={setRegionName}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select a region" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {regions.map((r) => (
                                            <SelectItem key={r.name} value={r.name}>
                                                {r.label ?? r.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : (
                                // Fallback: regions API returned nothing (theme may not define
                                // regions for this template file). Let the merchant type the region name.
                                <Input
                                    placeholder="e.g. home_below_carousel"
                                    value={regionName}
                                    onChange={(e) => setRegionName(e.target.value)}
                                />
                            )}
                            <p className="text-xs text-muted-foreground">
                                The template content will be placed into this region on the page.
                            </p>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={applying}>
                        Cancel
                    </Button>
                    <Button onClick={handleApply} disabled={applying || !canSubmit()}>
                        {applying ? 'Applying…' : 'Apply'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
