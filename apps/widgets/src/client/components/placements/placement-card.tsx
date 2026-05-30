'use client';

import { useState } from 'react';
import { ExternalLink, Copy, Trash2, MoreHorizontal, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import type { PlacementRow } from '@/hooks/use-placements';

interface Channel {
    id: number;
    name: string;
}

interface Props {
    placement: PlacementRow;
    channels?: Channel[];
    storeHash?: string;
    channelId?: number;
    onUpdate: (id: number, data: { label?: string | null; sortOrder?: number; overrideJson?: object | null }) => Promise<unknown>;
    onDelete: (id: number) => Promise<void>;
    onCopy: (id: number, targetChannelId: number) => Promise<unknown>;
}

/** Strips leading/trailing slashes from a BC page URL slug for use as redirectIframeUrl. */
function normalizePageSlug(url: string): string {
    return url.replace(/^\/+|\/+$/g, '');
}

/**
 * Builds the BC Page Builder deep-link for a placement.
 *
 * Format: https://store-{hash}.mybigcommerce.com/manage/page-builder?channelId={id}&redirectIframeUrl={slug}/
 *
 * redirectIframeUrl must be the actual storefront URL slug for the target page — BC doesn't
 * derive it from the template file. For content pages (pages/page), entitySlug holds the
 * page's URL slug (e.g. "test02/"). For other page types, we use the conventional path.
 */
function pageBuilderUrl(storeHash: string, channelId: number, templateFile: string, entityId?: string | null, entitySlug?: string | null): string {
    const slug = templateFile.replace(/^pages\//, '');
    const iframeUrl = (() => {
        if (slug === 'home' || slug === 'index') return '/';
        if (slug === 'product') return entityId ? `products/${entityId}/` : 'products/';
        if (slug === 'category') return entityId ? `categories/${entityId}/` : 'categories/';
        if (slug === 'brand') return entityId ? `brands/${entityId}/` : 'brands/';
        if (slug === 'blog-post') return entityId ? `blog/${entityId}/` : 'blog/';
        if (slug === 'cart') return 'cart/';
        if (slug === 'search') return 'search/';
        // For content pages (pages/page), use the stored URL slug — not a template-derived path.
        // entitySlug comes from the BC pages API response (e.g. "/test02" → "test02/").
        if (slug === 'page' && entitySlug) return normalizePageSlug(entitySlug);
        // Custom template files — strip pages/ prefix.
        return `${slug}/`;
    })();
    const params = new URLSearchParams({ channelId: String(channelId), redirectIframeUrl: iframeUrl });
    return `https://store-${storeHash}.mybigcommerce.com/manage/page-builder?${params}`;
}

/**
 * Returns a best-effort storefront URL for a placement's page template.
 * BC template file paths map to storefront routes predictably for common page types.
 * Entity ID is appended for specific-entity placements (e.g. a product page).
 */
function storefrontUrl(storeHash: string, templateFile: string, entityId: string | null): string {
    const base = `https://store-${storeHash}.mybigcommerce.com`;
    const slug = templateFile
        .replace(/^pages\//, '')  // strip leading "pages/"
        .replace(/\.html$/, '');  // strip .html extension if present
    const path = (() => {
        if (slug === 'home' || slug === 'index') return '/';
        if (slug === 'product' && entityId) return `/product.php?productId=${entityId}`;
        if (slug === 'category' && entityId) return `/categories.php?categoryId=${entityId}`;
        if (slug === 'brand' && entityId) return `/brand/${entityId}/`;
        if (slug === 'cart') return '/cart.php';
        if (slug === 'search') return '/search.php';
        return `/${slug}/`;
    })();
    return `${base}${path}`;
}

export function PlacementCard({ placement, channels = [], storeHash, channelId, onUpdate, onDelete, onCopy }: Props) {
    const [deleting, setDeleting] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [targetChannelId, setTargetChannelId] = useState<string>('');
    const [copying, setCopying] = useState(false);

    // Edit dialog state
    const [editOpen, setEditOpen] = useState(false);
    const [editLabel, setEditLabel] = useState('');
    const [editSortOrder, setEditSortOrder] = useState('0');
    const [editOverride, setEditOverride] = useState('');
    const [overrideError, setOverrideError] = useState('');
    const [saving, setSaving] = useState(false);

    const [prevEditOpen, setPrevEditOpen] = useState(editOpen);
    const [prevPlacement, setPrevPlacement] = useState(placement);
    if (prevEditOpen !== editOpen || prevPlacement !== placement) {
        setPrevEditOpen(editOpen);
        setPrevPlacement(placement);
        if (editOpen) {
            setEditLabel(placement.label ?? '');
            setEditSortOrder(String(placement.sortOrder));
            setEditOverride(
                placement.overrideJson
                    ? JSON.stringify(placement.overrideJson, null, 2)
                    : '',
            );
            setOverrideError('');
        }
    }

    const handleSave = async () => {
        let overrideJson: object | null = null;
        const trimmed = editOverride.trim();
        if (trimmed) {
            try {
                overrideJson = JSON.parse(trimmed);
            } catch {
                setOverrideError('Invalid JSON');
                return;
            }
        }
        setOverrideError('');
        setSaving(true);
        try {
            await onUpdate(placement.id, {
                label: editLabel.trim() || null,
                sortOrder: Number(editSortOrder) || 0,
                overrideJson,
            });
            toast.success('Placement updated.');
            setEditOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to update placement.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        setDeleting(true);
        try {
            await onDelete(placement.id);
            toast.success('Placement deleted.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete placement.');
        } finally {
            setDeleting(false);
            setConfirmDelete(false);
        }
    };

    const handleCopy = async () => {
        if (!targetChannelId) return;
        setCopying(true);
        try {
            await onCopy(placement.id, Number(targetChannelId));
            toast.success('Placement copied to channel.');
            setCopyDialogOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to copy placement.');
        } finally {
            setCopying(false);
        }
    };

    const otherChannels = channels.filter((c) => c.id !== placement.channelId);

    return (
        <>
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                        {placement.label || placement.regionName}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {placement.pageTemplate}
                        {placement.entityId ? ` · ID ${placement.entityId}` : ''}
                        {' · '}{placement.regionName}
                        {' · order '}{placement.sortOrder}
                        {placement.overrideJson ? ' · overrides set' : ''}
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {storeHash && channelId && (
                        <Button variant="ghost" size="sm" asChild>
                            <a
                                href={pageBuilderUrl(storeHash, channelId, placement.pageTemplate, placement.entityId, placement.entitySlug)}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink className="size-3.5" />
                                Page Builder
                            </a>
                        </Button>
                    )}

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm">
                                <MoreHorizontal className="size-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setEditOpen(true)}>
                                <Pencil className="size-3.5" />
                                Edit
                            </DropdownMenuItem>
                            {storeHash && (
                                <DropdownMenuItem asChild>
                                    <a
                                        href={storefrontUrl(storeHash, placement.pageTemplate, placement.entityId)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <ExternalLink className="size-3.5" />
                                        View on storefront
                                    </a>
                                </DropdownMenuItem>
                            )}
                            {otherChannels.length > 0 && (
                                <DropdownMenuItem onClick={() => setCopyDialogOpen(true)}>
                                    <Copy className="size-3.5" />
                                    Copy to channel
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setConfirmDelete(true)}
                            >
                                <Trash2 className="size-3.5" />
                                Delete
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* Edit dialog */}
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Edit placement</DialogTitle>
                        <DialogDescription>
                            {placement.pageTemplate} · {placement.regionName}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="edit-label">
                                Label <span className="text-muted-foreground">(optional)</span>
                            </Label>
                            <Input
                                id="edit-label"
                                placeholder="e.g. Hero banner — homepage"
                                value={editLabel}
                                onChange={(e) => setEditLabel(e.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="edit-sort">Sort order</Label>
                            <Input
                                id="edit-sort"
                                type="number"
                                min={0}
                                value={editSortOrder}
                                onChange={(e) => setEditSortOrder(e.target.value)}
                                className="w-24"
                            />
                            <p className="text-xs text-muted-foreground">
                                Lower numbers appear first within the region.
                            </p>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="edit-override">
                                Config overrides <span className="text-muted-foreground">(optional JSON)</span>
                            </Label>
                            <Textarea
                                id="edit-override"
                                placeholder='{ "text": "Custom heading" }'
                                value={editOverride}
                                onChange={(e) => { setEditOverride(e.target.value); setOverrideError(''); }}
                                rows={5}
                                className="font-mono text-xs"
                            />
                            {overrideError && (
                                <p className="text-xs text-destructive">{overrideError}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                                Deep-merged on top of the base widget config at render time.
                            </p>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setEditOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving ? 'Saving…' : 'Save'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete confirmation */}
            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete placement?</DialogTitle>
                        <DialogDescription>
                            This removes the widget from the page region in BigCommerce. The action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
                            {deleting ? 'Deleting…' : 'Delete'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Copy to channel */}
            <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Copy to channel</DialogTitle>
                        <DialogDescription>
                            Creates the same placement in the selected channel.
                        </DialogDescription>
                    </DialogHeader>
                    <Select value={targetChannelId} onValueChange={setTargetChannelId}>
                        <SelectTrigger>
                            <SelectValue placeholder="Select a channel" />
                        </SelectTrigger>
                        <SelectContent>
                            {otherChannels.map((c) => (
                                <SelectItem key={c.id} value={String(c.id)}>
                                    {c.name} (#{c.id})
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setCopyDialogOpen(false)} disabled={copying}>
                            Cancel
                        </Button>
                        <Button onClick={handleCopy} disabled={copying || !targetChannelId}>
                            {copying ? 'Copying…' : 'Copy'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
