'use client';

import { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, ChevronUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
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
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useAdminPageTemplates, useAdminPageTemplateMutations, type PageTemplateGroupWithItems } from '@/hooks/use-admin-page-templates';
import { useAdminTemplates } from '@/hooks/use-admin-templates';
import type { PageTemplateGroupItem } from '@/lib/generated/prisma/client';


const MIN_TIER_OPTIONS = [
    { value: 'pro',  label: 'Pro' },
    { value: 'plus', label: 'Plus' },
];

interface GroupFormState {
    name: string;
    slug: string;
    description: string;
    thumbnailUrl: string;
    minTier: string;
    isActive: boolean;
}

const EMPTY_FORM: GroupFormState = {
    name: '',
    slug: '',
    description: '',
    thumbnailUrl: '',
    minTier: 'pro',
    isActive: true,
};

/**
 * Admin CRUD panel for page template groups.
 *
 * Lists all groups in a table with inline expand to view/manage items.
 * Create and edit via a dialog form. Items (widgetConfigId + regionName)
 * can be added and removed inline from the expanded row.
 */
export default function AdminPageTemplatesPage() {
    const { data: groups, isLoading } = useAdminPageTemplates();
    const { data: allTemplates } = useAdminTemplates();
    const { createGroup, updateGroup, deleteGroup, addItem, removeItem } = useAdminPageTemplateMutations();

    // Track which group is expanded to show its items.
    const [expandedId, setExpandedId] = useState<number | null>(null);

    // Pending confirmations for delete/remove dialogs.
    const [pendingDeleteGroup, setPendingDeleteGroup] = useState<PageTemplateGroupWithItems | null>(null);
    const [pendingRemoveItem, setPendingRemoveItem] = useState<PageTemplateGroupItem | null>(null);

    // Group form dialog state.
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingGroup, setEditingGroup] = useState<PageTemplateGroupWithItems | null>(null);
    const [form, setForm] = useState<GroupFormState>(EMPTY_FORM);
    const [saving, setSaving] = useState(false);

    // Item add form state (per-group inline).
    const [addItemGroupId, setAddItemGroupId] = useState<number | null>(null);
    const [itemConfigId, setItemConfigId] = useState('');
    const [itemRegion, setItemRegion] = useState('');
    const [itemSortOrder, setItemSortOrder] = useState('0');
    const [addingItem, setAddingItem] = useState(false);

    // Flat list of all configs across all templates for the item selector.
    // useAdminTemplates now returns WidgetTemplateWithConfigs[], so configs are always present.
    const allConfigs = (allTemplates ?? []).flatMap((t) =>
        t.configs.map((c) => ({
            id: c.id,
            label: `${t.name} — ${c.name}`,
        })),
    );

    const openCreate = () => {
        setEditingGroup(null);
        setForm(EMPTY_FORM);
        setDialogOpen(true);
    };

    const openEdit = (group: PageTemplateGroupWithItems) => {
        setEditingGroup(group);
        setForm({
            name: group.name,
            slug: group.slug,
            description: group.description ?? '',
            thumbnailUrl: group.thumbnailUrl ?? '',
            minTier: group.minTier,
            isActive: group.isActive,
        });
        setDialogOpen(true);
    };

    const handleSave = async () => {
        if (!form.name.trim() || !form.slug.trim()) {
            toast.error('Name and slug are required.');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: form.name.trim(),
                slug: form.slug.trim(),
                description: form.description.trim() || null,
                thumbnailUrl: form.thumbnailUrl.trim() || null,
                minTier: form.minTier,
                isActive: form.isActive,
            };
            if (editingGroup) {
                await updateGroup(editingGroup.id, payload);
                toast.success('Page template updated.');
            } else {
                await createGroup(payload);
                toast.success('Page template created.');
            }
            setDialogOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Save failed.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!pendingDeleteGroup) return;
        try {
            await deleteGroup(pendingDeleteGroup.id);
            toast.success('Page template deleted.');
            if (expandedId === pendingDeleteGroup.id) setExpandedId(null);
        } catch {
            toast.error('Failed to delete page template.');
        } finally {
            setPendingDeleteGroup(null);
        }
    };

    const handleToggleActive = async (group: PageTemplateGroupWithItems) => {
        try {
            await updateGroup(group.id, { isActive: !group.isActive });
        } catch {
            toast.error('Failed to update page template.');
        }
    };

    const openAddItem = (groupId: number) => {
        setAddItemGroupId(groupId);
        setItemConfigId('');
        setItemRegion('');
        setItemSortOrder('0');
    };

    const handleAddItem = async () => {
        if (!addItemGroupId || !itemConfigId || !itemRegion.trim()) {
            toast.error('Config and region are required.');
            return;
        }
        setAddingItem(true);
        try {
            await addItem(addItemGroupId, {
                widgetConfigId: Number(itemConfigId),
                regionName: itemRegion.trim(),
                sortOrder: Number(itemSortOrder) || 0,
            });
            toast.success('Item added.');
            setAddItemGroupId(null);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to add item.');
        } finally {
            setAddingItem(false);
        }
    };

    const handleRemoveItem = async () => {
        if (!pendingRemoveItem) return;
        try {
            // groupId comes from the expanded row context — find it via item.pageTemplateGroupId.
            await removeItem(pendingRemoveItem.pageTemplateGroupId, pendingRemoveItem.id);
            toast.success('Item removed.');
        } catch {
            toast.error('Failed to remove item.');
        } finally {
            setPendingRemoveItem(null);
        }
    };

    return (
        <div className="p-6">
            <div className="mb-6 flex items-center justify-between">
                <h1 className="text-lg font-semibold">Page Templates</h1>
                <Button size="sm" onClick={openCreate}>
                    <Plus className="size-4" />
                    New Group
                </Button>
            </div>

            {isLoading && (
                <div className="flex flex-col gap-2">
                    {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                </div>
            )}

            {!isLoading && (!groups || groups.length === 0) && (
                <p className="text-sm text-muted-foreground">No page template groups yet.</p>
            )}

            {!isLoading && groups && groups.length > 0 && (
                <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                            <tr>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Slug</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Min Tier</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Items</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Active</th>
                                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {groups.map((group) => (
                                <>
                                    <tr
                                        key={group.id}
                                        className="border-t border-border hover:bg-muted/30 transition-colors"
                                    >
                                        <td className="px-4 py-3 font-medium">{group.name}</td>
                                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{group.slug}</td>
                                        <td className="px-4 py-3">
                                            <Badge variant="secondary" className="text-xs capitalize">
                                                {group.minTier}+
                                            </Badge>
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">{group.items.length}</td>
                                        <td className="px-4 py-3">
                                            <Switch
                                                checked={group.isActive}
                                                onCheckedChange={() => handleToggleActive(group)}
                                            />
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setExpandedId(expandedId === group.id ? null : group.id)}
                                                    aria-label={expandedId === group.id ? 'Collapse items' : 'Expand items'}
                                                >
                                                    {expandedId === group.id
                                                        ? <ChevronUp className="size-4" />
                                                        : <ChevronDown className="size-4" />}
                                                </Button>
                                                <Button variant="ghost" size="sm" onClick={() => openEdit(group)}>
                                                    <Pencil className="size-4" />
                                                </Button>
                                                <Button variant="ghost" size="sm" onClick={() => setPendingDeleteGroup(group)}>
                                                    <Trash2 className="size-4 text-destructive" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>

                                    {/* Expanded items section */}
                                    {expandedId === group.id && (
                                        <tr key={`${group.id}-items`} className="border-t border-border bg-muted/20">
                                            <td colSpan={6} className="px-6 py-4">
                                                <div className="flex flex-col gap-3">
                                                    <div className="flex items-center justify-between">
                                                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                                            Items
                                                        </p>
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => openAddItem(group.id)}
                                                        >
                                                            <Plus className="size-3.5" />
                                                            Add Item
                                                        </Button>
                                                    </div>

                                                    {group.items.length === 0 && (
                                                        <p className="text-xs text-muted-foreground">No items yet.</p>
                                                    )}

                                                    {group.items.map((item) => {
                                                        const configLabel = allConfigs.find((c) => c.id === item.widgetConfigId)?.label ?? `Config #${item.widgetConfigId}`;
                                                        return (
                                                            <div
                                                                key={item.id}
                                                                className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"
                                                            >
                                                                <div className="flex flex-col gap-0.5">
                                                                    <p className="text-xs font-medium">{configLabel}</p>
                                                                    <p className="text-xs text-muted-foreground">
                                                                        Region: <code className="font-mono">{item.regionName}</code>
                                                                        {' · '}Order: {item.sortOrder}
                                                                    </p>
                                                                </div>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={() => setPendingRemoveItem(item)}
                                                                >
                                                                    <X className="size-3.5 text-destructive" />
                                                                </Button>
                                                            </div>
                                                        );
                                                    })}

                                                    {/* Add item inline form */}
                                                    {addItemGroupId === group.id && (
                                                        <div className="flex flex-col gap-3 rounded-md border border-dashed border-border p-3">
                                                            <p className="text-xs font-medium">New Item</p>
                                                            <div className="grid grid-cols-3 gap-3">
                                                                <div className="col-span-3 flex flex-col gap-1">
                                                                    <Label className="text-xs">Widget Config</Label>
                                                                    <Select value={itemConfigId} onValueChange={setItemConfigId}>
                                                                        <SelectTrigger className="h-8 text-xs">
                                                                            <SelectValue placeholder="Select a config" />
                                                                        </SelectTrigger>
                                                                        <SelectContent>
                                                                            {allConfigs.map((c) => (
                                                                                <SelectItem key={c.id} value={String(c.id)} className="text-xs">
                                                                                    {c.label}
                                                                                </SelectItem>
                                                                            ))}
                                                                        </SelectContent>
                                                                    </Select>
                                                                </div>
                                                                <div className="col-span-2 flex flex-col gap-1">
                                                                    <Label className="text-xs">Region name</Label>
                                                                    <Input
                                                                        className="h-8 text-xs"
                                                                        placeholder="e.g. home_below_menu"
                                                                        value={itemRegion}
                                                                        onChange={(e) => setItemRegion(e.target.value)}
                                                                    />
                                                                </div>
                                                                <div className="flex flex-col gap-1">
                                                                    <Label className="text-xs">Sort order</Label>
                                                                    <Input
                                                                        className="h-8 text-xs"
                                                                        type="number"
                                                                        min={0}
                                                                        value={itemSortOrder}
                                                                        onChange={(e) => setItemSortOrder(e.target.value)}
                                                                    />
                                                                </div>
                                                            </div>
                                                            <div className="flex justify-end gap-2">
                                                                <Button size="sm" variant="outline" onClick={() => setAddItemGroupId(null)} disabled={addingItem}>
                                                                    Cancel
                                                                </Button>
                                                                <Button size="sm" onClick={handleAddItem} disabled={addingItem}>
                                                                    {addingItem ? 'Adding…' : 'Add'}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Create / Edit dialog */}
            <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) setDialogOpen(false); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{editingGroup ? 'Edit Page Template' : 'New Page Template'}</DialogTitle>
                        <DialogDescription>
                            {editingGroup
                                ? 'Update the metadata for this page template group.'
                                : 'Create a new admin-curated page template group.'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-col gap-4 py-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-name">Name</Label>
                            <Input
                                id="pt-name"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                placeholder="e.g. Homepage Bundle"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-slug">Slug</Label>
                            <Input
                                id="pt-slug"
                                value={form.slug}
                                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                                placeholder="e.g. homepage-bundle"
                                className="font-mono"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-description">
                                Description <span className="text-muted-foreground">(optional)</span>
                            </Label>
                            <Input
                                id="pt-description"
                                value={form.description}
                                onChange={(e) => setForm({ ...form, description: e.target.value })}
                                placeholder="Short description shown to merchants"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-thumbnail">
                                Thumbnail URL <span className="text-muted-foreground">(optional)</span>
                            </Label>
                            <Input
                                id="pt-thumbnail"
                                value={form.thumbnailUrl}
                                onChange={(e) => setForm({ ...form, thumbnailUrl: e.target.value })}
                                placeholder="https://…"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label>Min tier</Label>
                            <Select value={form.minTier} onValueChange={(v) => setForm({ ...form, minTier: v })}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {MIN_TIER_OPTIONS.map((o) => (
                                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">
                                Informational — the install gate always uses the pageTemplates entitlement (Pro+).
                            </p>
                        </div>

                        <div className="flex items-center gap-3">
                            <Switch
                                id="pt-active"
                                checked={form.isActive}
                                onCheckedChange={(v) => setForm({ ...form, isActive: v })}
                            />
                            <Label htmlFor="pt-active" className="font-normal">
                                Active (visible to merchants)
                            </Label>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving ? 'Saving…' : editingGroup ? 'Save changes' : 'Create'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete group confirmation */}
            <AlertDialog open={!!pendingDeleteGroup} onOpenChange={(open) => { if (!open) setPendingDeleteGroup(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete page template?</AlertDialogTitle>
                        <AlertDialogDescription>
                            &ldquo;{pendingDeleteGroup?.name}&rdquo; will be permanently deleted. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Remove item confirmation */}
            <AlertDialog open={!!pendingRemoveItem} onOpenChange={(open) => { if (!open) setPendingRemoveItem(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remove item?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This item will be removed from the page template group.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleRemoveItem}>Remove</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
