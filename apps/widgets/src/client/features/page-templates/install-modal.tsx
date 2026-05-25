'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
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
import { usePageTemplateMutations, type PageTemplateGroupWithState } from '@/hooks/use-page-templates';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

interface BcPage {
    id: number;
    name: string;
    url: string;
    template_file?: string;
}

interface Props {
    group: PageTemplateGroupWithState | null;
    onClose: () => void;
    onInstalled: (placementIds: number[]) => void;
}

/**
 * Modal that walks the merchant through installing a page template group onto a BC page.
 *
 * Step 1: Choose "New page" or "Existing page".
 * Step 2 (new): Provide a page name + URL slug.
 * Step 2 (existing): Select from the store's BC pages list.
 * Step 3: Select a region (loaded from BC regions API for the resolved template file).
 *
 * On submit the install API handles auto-enabling templates and creating placements.
 */
export function InstallModal({ group, onClose, onInstalled }: Props) {
    const { channelId } = useAppShell();
    const { install } = usePageTemplateMutations();

    const [mode, setMode] = useState<'new' | 'existing'>('new');

    // new-page fields
    const [pageName, setPageName] = useState('');
    const [pageSlug, setPageSlug] = useState('');

    // existing-page fields
    const [existingPageId, setExistingPageId] = useState<string>('');

    // region selection
    const [regionName, setRegionName] = useState('');

    const [installing, setInstalling] = useState(false);

    // Load store's BC pages for the existing-page selector.
    const { data: pagesData, isLoading: pagesLoading } = useSWR<{ data: BcPage[] }>(
        mode === 'existing' ? `/api/bc/pages?channel_id=${channelId}` : null,
        fetcher,
    );
    const pages: BcPage[] = pagesData?.data ?? [];

    // Derive the template file from the selected existing page so the regions
    // API call uses the right template file.
    const selectedPage = pages.find((p) => String(p.id) === existingPageId);
    const templateFile = mode === 'existing' ? (selectedPage?.template_file ?? null) : null;

    // Load BC regions for the resolved template file when in existing mode.
    const { data: regionsData, isLoading: regionsLoading } = useSWR(
        templateFile ? `/api/bc/regions?template_file=${encodeURIComponent(templateFile)}` : null,
        fetcher,
    );
    const regions: Array<{ name: string }> = regionsData?.data ?? [];

    // Reset derived fields when mode changes.
    const handleModeChange = (next: 'new' | 'existing') => {
        setMode(next);
        setExistingPageId('');
        setRegionName('');
    };

    const canSubmit = () => {
        if (mode === 'new') return pageName.trim() !== '' && pageSlug.trim() !== '';
        return existingPageId !== '' && regionName !== '';
    };

    const handleInstall = async () => {
        if (!group) return;
        setInstalling(true);
        try {
            const result = await install(group.id, {
                channelId,
                mode,
                ...(mode === 'new'
                    ? { pageName: pageName.trim(), pageSlug: pageSlug.trim() }
                    : { existingPageId: Number(existingPageId), regionName }),
                // For new pages, regionName is handled by the server (it uses items[].regionName).
                // For existing pages, we pass the selected region.
                regionName: mode === 'existing' ? regionName : '',
            });
            toast.success(`Installed ${result.placementIds.length} placement${result.placementIds.length === 1 ? '' : 's'}.`);
            onInstalled(result.placementIds);
            onClose();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Install failed.');
        } finally {
            setInstalling(false);
        }
    };

    return (
        <Dialog open={group !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Install — {group?.name}</DialogTitle>
                    <DialogDescription>
                        Choose a page to install this template bundle onto.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-5 py-2">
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
                                    onChange={(e) => setPageName(e.target.value)}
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
                                    The page is created as hidden; you can publish it from the BC admin.
                                </p>
                            </div>
                        </>
                    )}

                    {/* Existing page fields */}
                    {mode === 'existing' && (
                        <>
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

                            {existingPageId && (
                                <div className="flex flex-col gap-1.5">
                                    <Label>Region</Label>
                                    {regionsLoading ? (
                                        <Skeleton className="h-9 w-full" />
                                    ) : regions.length === 0 ? (
                                        <p className="text-xs text-muted-foreground">
                                            No regions found for this page's template.
                                        </p>
                                    ) : (
                                        <Select value={regionName} onValueChange={setRegionName}>
                                            <SelectTrigger>
                                                <SelectValue placeholder="Select a region" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {regions.map((r) => (
                                                    <SelectItem key={r.name} value={r.name}>
                                                        {r.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={installing}>
                        Cancel
                    </Button>
                    <Button onClick={handleInstall} disabled={installing || !canSubmit()}>
                        {installing ? 'Installing…' : 'Install'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
