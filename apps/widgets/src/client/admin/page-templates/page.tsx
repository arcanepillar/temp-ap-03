'use client';

import { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, ChevronUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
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
import {
    useAdminPageTemplates,
    useAdminPageTemplateMutations,
    type AdminPageTemplate,
    type AdminPageTemplateDependency,
} from '@/hooks/use-admin-page-templates';
import { useAdminTemplates } from '@/hooks/use-admin-templates';

interface TemplateFormState {
    name: string;
    slug: string;
    description: string;
    thumbnailUrl: string;
    templateBodyStr: string;
    isActive: boolean;
}

const EMPTY_FORM: TemplateFormState = {
    name: '',
    slug: '',
    description: '',
    thumbnailUrl: '',
    templateBodyStr: '[]',
    isActive: true,
};

/**
 * Admin CRUD panel for page templates.
 *
 * Lists all templates in a table with inline expand to manage dependencies.
 * Each dependency captures the widgetTemplateId and the placeholderUuid used
 * in templateBody for that widget template — required for per-store UUID swap at apply time.
 *
 * Template body is the widget children array (JSON) that will be applied to the
 * merchant's chosen region at apply time.
 */
export default function AdminPageTemplatesPage() {
    const { data: templates, isLoading } = useAdminPageTemplates();
    const { data: allWidgetTemplates } = useAdminTemplates();
    const {
        createTemplate,
        updateTemplate,
        deleteTemplate,
        addDependency,
        updateDependency,
        removeDependency,
    } = useAdminPageTemplateMutations();

    const [expandedId, setExpandedId] = useState<number | null>(null);

    const [pendingDelete, setPendingDelete] = useState<AdminPageTemplate | null>(null);
    const [pendingRemoveDep, setPendingRemoveDep] = useState<AdminPageTemplateDependency | null>(null);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<AdminPageTemplate | null>(null);
    const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
    const [bodyError, setBodyError] = useState('');
    const [saving, setSaving] = useState(false);

    // Dependency add form state (inline per-template).
    const [addDepTemplateId, setAddDepTemplateId] = useState<number | null>(null);
    const [depWidgetTemplateId, setDepWidgetTemplateId] = useState('');
    const [depPlaceholderUuid, setDepPlaceholderUuid] = useState('');
    const [addingDep, setAddingDep] = useState(false);

    // Inline edit state for an existing dependency's placeholderUuid.
    const [editingDepId, setEditingDepId] = useState<number | null>(null);
    const [editingDepUuid, setEditingDepUuid] = useState('');
    const [savingDep, setSavingDep] = useState(false);

    const widgetTemplateOptions = (allWidgetTemplates ?? []).map((t) => ({
        id: t.id,
        name: t.name,
    }));

    const openCreate = () => {
        setEditingTemplate(null);
        setForm(EMPTY_FORM);
        setBodyError('');
        setDialogOpen(true);
    };

    const openEdit = (template: AdminPageTemplate) => {
        setEditingTemplate(template);
        setForm({
            name: template.name,
            slug: template.slug,
            description: template.description ?? '',
            thumbnailUrl: template.thumbnailUrl ?? '',
            templateBodyStr: JSON.stringify(template.templateBody, null, 2),
            isActive: template.isActive,
        });
        setBodyError('');
        setDialogOpen(true);
    };

    const handleSave = async () => {
        if (!form.name.trim() || !form.slug.trim()) {
            toast.error('Name and slug are required.');
            return;
        }

        let templateBody: object;
        try {
            templateBody = JSON.parse(form.templateBodyStr);
        } catch {
            setBodyError('Invalid JSON — template body must be valid JSON.');
            return;
        }
        setBodyError('');

        setSaving(true);
        try {
            const payload = {
                name: form.name.trim(),
                slug: form.slug.trim(),
                description: form.description.trim() || null,
                thumbnailUrl: form.thumbnailUrl.trim() || null,
                templateBody,
                isActive: form.isActive,
            };
            if (editingTemplate) {
                await updateTemplate(editingTemplate.id, payload);
                toast.success('Page template updated.');
            } else {
                await createTemplate(payload);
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
        if (!pendingDelete) return;
        try {
            await deleteTemplate(pendingDelete.id);
            toast.success('Page template deleted.');
            if (expandedId === pendingDelete.id) setExpandedId(null);
        } catch {
            toast.error('Failed to delete page template.');
        } finally {
            setPendingDelete(null);
        }
    };

    const handleToggleActive = async (template: AdminPageTemplate) => {
        try {
            await updateTemplate(template.id, { isActive: !template.isActive });
        } catch {
            toast.error('Failed to update page template.');
        }
    };

    const openAddDep = (templateId: number) => {
        setAddDepTemplateId(templateId);
        setDepWidgetTemplateId('');
        setDepPlaceholderUuid('');
    };

    const handleAddDep = async () => {
        if (!addDepTemplateId || !depWidgetTemplateId) {
            toast.error('Widget template is required.');
            return;
        }
        setAddingDep(true);
        try {
            await addDependency(addDepTemplateId, {
                widgetTemplateId: Number(depWidgetTemplateId),
                placeholderUuid: depPlaceholderUuid.trim() || null,
            });
            toast.success('Dependency added.');
            setAddDepTemplateId(null);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to add dependency.');
        } finally {
            setAddingDep(false);
        }
    };

    const startEditDep = (dep: AdminPageTemplateDependency) => {
        setEditingDepId(dep.id);
        setEditingDepUuid(dep.placeholderUuid ?? '');
    };

    const handleSaveDep = async (template: AdminPageTemplate, dep: AdminPageTemplateDependency) => {
        setSavingDep(true);
        try {
            await updateDependency(template.id, dep.id, editingDepUuid.trim() || null);
            toast.success('Dependency updated.');
            setEditingDepId(null);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to update dependency.');
        } finally {
            setSavingDep(false);
        }
    };

    const handleRemoveDep = async () => {
        if (!pendingRemoveDep || !expandedId) return;
        try {
            await removeDependency(expandedId, pendingRemoveDep.id);
            toast.success('Dependency removed.');
        } catch {
            toast.error('Failed to remove dependency.');
        } finally {
            setPendingRemoveDep(null);
        }
    };

    return (
        <div className="p-6">
            <div className="mb-6 flex items-center justify-between">
                <div>
                    <h1 className="text-lg font-semibold">Page Templates</h1>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Page snapshots (widget children arrays) applied to a merchant-chosen region.
                    </p>
                </div>
                <Button size="sm" onClick={openCreate}>
                    <Plus className="size-4" />
                    New Template
                </Button>
            </div>

            {isLoading && (
                <div className="flex flex-col gap-2">
                    {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                </div>
            )}

            {!isLoading && (!templates || templates.length === 0) && (
                <p className="text-sm text-muted-foreground">No page templates yet.</p>
            )}

            {!isLoading && templates && templates.length > 0 && (
                <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                            <tr>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Slug</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Deps</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Active</th>
                                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {templates.map((template) => (
                                <>
                                    <tr
                                        key={template.id}
                                        className="border-t border-border hover:bg-muted/30 transition-colors"
                                    >
                                        <td className="px-4 py-3 font-medium">{template.name}</td>
                                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{template.slug}</td>
                                        <td className="px-4 py-3 text-muted-foreground">
                                            {template.dependencies.length > 0
                                                ? <Badge variant="outline" className="text-xs">{template.dependencies.length}</Badge>
                                                : <span className="text-xs text-muted-foreground/50">—</span>}
                                        </td>
                                        <td className="px-4 py-3">
                                            <Switch
                                                checked={template.isActive}
                                                onCheckedChange={() => handleToggleActive(template)}
                                            />
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setExpandedId(expandedId === template.id ? null : template.id)}
                                                    aria-label={expandedId === template.id ? 'Collapse' : 'Expand dependencies'}
                                                >
                                                    {expandedId === template.id
                                                        ? <ChevronUp className="size-4" />
                                                        : <ChevronDown className="size-4" />}
                                                </Button>
                                                <Button variant="ghost" size="sm" onClick={() => openEdit(template)}>
                                                    <Pencil className="size-4" />
                                                </Button>
                                                <Button variant="ghost" size="sm" onClick={() => setPendingDelete(template)}>
                                                    <Trash2 className="size-4 text-destructive" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>

                                    {/* Expanded dependencies section */}
                                    {expandedId === template.id && (
                                        <tr key={`${template.id}-deps`} className="border-t border-border bg-muted/20">
                                            <td colSpan={5} className="px-6 py-4">
                                                <div className="flex flex-col gap-3">
                                                    <div className="flex items-center justify-between">
                                                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                                            Widget Template Dependencies
                                                        </p>
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => openAddDep(template.id)}
                                                        >
                                                            <Plus className="size-3.5" />
                                                            Add Dependency
                                                        </Button>
                                                    </div>

                                                    <p className="text-xs text-muted-foreground">
                                                        Each dependency must have a <strong>placeholder UUID</strong> —
                                                        the UUID used in templateBody for that widget template.
                                                        It will be swapped for the store-specific UUID at apply time.
                                                    </p>

                                                    {template.dependencies.length === 0 && (
                                                        <p className="text-xs text-muted-foreground">No dependencies yet.</p>
                                                    )}

                                                    {template.dependencies.map((dep) => (
                                                        <div
                                                            key={dep.id}
                                                            className="flex items-start justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"
                                                        >
                                                            <div className="flex flex-col gap-1 min-w-0 flex-1">
                                                                <p className="text-xs font-medium">{dep.widgetTemplate.name}</p>
                                                                {editingDepId === dep.id ? (
                                                                    <div className="flex items-center gap-2 mt-1">
                                                                        <Input
                                                                            className="h-7 text-xs font-mono flex-1"
                                                                            placeholder="placeholder UUID"
                                                                            value={editingDepUuid}
                                                                            onChange={(e) => setEditingDepUuid(e.target.value)}
                                                                        />
                                                                        <Button size="sm" className="h-7 text-xs px-2" onClick={() => handleSaveDep(template, dep)} disabled={savingDep}>
                                                                            {savingDep ? 'Saving…' : 'Save'}
                                                                        </Button>
                                                                        <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setEditingDepId(null)} disabled={savingDep}>
                                                                            Cancel
                                                                        </Button>
                                                                    </div>
                                                                ) : (
                                                                    <p className="text-xs text-muted-foreground font-mono">
                                                                        {dep.placeholderUuid
                                                                            ? dep.placeholderUuid
                                                                            : <span className="italic text-amber-600 dark:text-amber-400">no placeholder UUID set</span>}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-1 shrink-0">
                                                                {editingDepId !== dep.id && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => startEditDep(dep)}
                                                                        title="Edit placeholder UUID"
                                                                    >
                                                                        <Pencil className="size-3.5" />
                                                                    </Button>
                                                                )}
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={() => setPendingRemoveDep(dep)}
                                                                    title="Remove dependency"
                                                                >
                                                                    <X className="size-3.5 text-destructive" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}

                                                    {/* Add dependency inline form */}
                                                    {addDepTemplateId === template.id && (
                                                        <div className="flex flex-col gap-3 rounded-md border border-dashed border-border p-3">
                                                            <p className="text-xs font-medium">New Dependency</p>
                                                            <div className="flex flex-col gap-1.5">
                                                                <Label className="text-xs">Widget Template</Label>
                                                                <Select value={depWidgetTemplateId} onValueChange={setDepWidgetTemplateId}>
                                                                    <SelectTrigger className="h-8 text-xs">
                                                                        <SelectValue placeholder="Select a widget template" />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {widgetTemplateOptions.map((t) => (
                                                                            <SelectItem key={t.id} value={String(t.id)} className="text-xs">
                                                                                {t.name}
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                            <div className="flex flex-col gap-1.5">
                                                                <Label className="text-xs">
                                                                    Placeholder UUID <span className="text-muted-foreground">(optional — set now or edit later)</span>
                                                                </Label>
                                                                <Input
                                                                    className="h-8 text-xs font-mono"
                                                                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                                                    value={depPlaceholderUuid}
                                                                    onChange={(e) => setDepPlaceholderUuid(e.target.value)}
                                                                />
                                                            </div>
                                                            <div className="flex justify-end gap-2">
                                                                <Button size="sm" variant="outline" onClick={() => setAddDepTemplateId(null)} disabled={addingDep}>
                                                                    Cancel
                                                                </Button>
                                                                <Button size="sm" onClick={handleAddDep} disabled={addingDep}>
                                                                    {addingDep ? 'Adding…' : 'Add'}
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
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{editingTemplate ? 'Edit Page Template' : 'New Page Template'}</DialogTitle>
                        <DialogDescription>
                            {editingTemplate
                                ? 'Update the metadata or template body. Dependencies are managed in the table.'
                                : 'Create a new admin-curated page snapshot template.'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-col gap-4 py-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-name">Name</Label>
                            <Input
                                id="pt-name"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                placeholder="e.g. Homepage Hero"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="pt-slug">Slug</Label>
                            <Input
                                id="pt-slug"
                                value={form.slug}
                                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                                placeholder="e.g. homepage-hero"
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
                            <Label htmlFor="pt-body">
                                Template Body <span className="text-muted-foreground text-xs">(widget children array JSON)</span>
                            </Label>
                            <Textarea
                                id="pt-body"
                                value={form.templateBodyStr}
                                onChange={(e) => { setForm({ ...form, templateBodyStr: e.target.value }); setBodyError(''); }}
                                rows={10}
                                className="font-mono text-xs"
                                placeholder='[{"type": "widget", ...}]'
                            />
                            {bodyError && (
                                <p className="text-xs text-destructive">{bodyError}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                                Paste the widget children array from a BC Page Widgets API export.
                                Use placeholder UUIDs for widget templates — set the mapping in Dependencies.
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
                            {saving ? 'Saving…' : editingTemplate ? 'Save changes' : 'Create'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete template confirmation */}
            <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete page template?</AlertDialogTitle>
                        <AlertDialogDescription>
                            &ldquo;{pendingDelete?.name}&rdquo; and all its dependencies will be permanently deleted.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Remove dependency confirmation */}
            <AlertDialog open={!!pendingRemoveDep} onOpenChange={(open) => { if (!open) setPendingRemoveDep(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remove dependency?</AlertDialogTitle>
                        <AlertDialogDescription>
                            The widget template dependency &ldquo;{pendingRemoveDep?.widgetTemplate.name}&rdquo; will be removed.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleRemoveDep}>Remove</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
