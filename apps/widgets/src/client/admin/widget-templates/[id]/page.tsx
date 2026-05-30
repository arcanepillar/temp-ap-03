'use client';

import { useState } from 'react';
import Link, { useParams } from '@/lib/navigation';
import { ArrowLeft, Plus, Pencil, Trash2 } from 'lucide-react';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfigFormDrawer } from '@/src/client/components/admin/config-form-drawer';
import { useAdminTemplate, useAdminConfigs, useAdminConfigMutations } from '@/hooks/use-admin-templates';
import type { WidgetConfig } from '@/lib/generated/prisma/client';

export default function AdminTemplateDetailPage() {
    const { id } = useParams<{ id: string }>();
    const templateId = Number(id);

    const { data: template, isLoading: templateLoading } = useAdminTemplate(templateId);
    const { data: configs, isLoading: configsLoading } = useAdminConfigs(templateId);
    const { createConfig, updateConfig, deleteConfig } = useAdminConfigMutations(templateId);

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editing, setEditing] = useState<WidgetConfig | null>(null);
    const [pendingDelete, setPendingDelete] = useState<WidgetConfig | null>(null);

    const openCreate = () => { setEditing(null); setDrawerOpen(true); };
    const openEdit = (c: WidgetConfig) => { setEditing(c); setDrawerOpen(true); };

    const handleDelete = async () => {
        if (!pendingDelete) return;
        try {
            await deleteConfig(pendingDelete.id);
            toast.success('Config deleted.');
        } catch {
            toast.error('Failed to delete config.');
        } finally {
            setPendingDelete(null);
        }
    };

    const handleToggleActive = async (c: WidgetConfig) => {
        try {
            await updateConfig(c.id, { isActive: !c.isActive });
        } catch {
            toast.error('Failed to update config.');
        }
    };

    return (
        <div className="p-6">
            <div className="mb-6 flex items-center gap-3">
                <Button variant="ghost" size="sm" asChild>
                    <Link href="/admin/widget-templates">
                        <ArrowLeft className="size-4" />
                        Templates
                    </Link>
                </Button>
                {templateLoading
                    ? <Skeleton className="h-6 w-40" />
                    : <h1 className="text-lg font-semibold">{template?.name}</h1>
                }
            </div>

            <div className="mb-6 flex items-center justify-between">
                <h2 className="text-sm font-medium text-muted-foreground">Config Variants</h2>
                <Button size="sm" onClick={openCreate}>
                    <Plus className="size-4" />
                    Add Config
                </Button>
            </div>

            {configsLoading && (
                <div className="flex flex-col gap-2">
                    {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                </div>
            )}

            {!configsLoading && configs?.length === 0 && (
                <p className="text-sm text-muted-foreground">No configs yet. Add one to make this template usable.</p>
            )}

            {!configsLoading && configs && configs.length > 0 && (
                <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                            <tr>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Description</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Active</th>
                                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {configs.map((c) => (
                                <tr key={c.id} className="border-t border-border hover:bg-muted/30 transition-colors">
                                    <td className="px-4 py-3 font-medium">{c.name}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{c.description ?? '—'}</td>
                                    <td className="px-4 py-3">
                                        <Switch checked={c.isActive} onCheckedChange={() => handleToggleActive(c)} />
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center justify-end gap-1">
                                            {c.previewImageUrl && (
                                                <Badge variant="outline" className="text-xs">Preview</Badge>
                                            )}
                                            <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                                                <Pencil className="size-4" />
                                            </Button>
                                            <Button variant="ghost" size="sm" onClick={() => setPendingDelete(c)}>
                                                <Trash2 className="size-4 text-destructive" />
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <ConfigFormDrawer
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                config={editing}
                templateSchema={template?.schema}
                onSave={(data) =>
                    editing ? updateConfig(editing.id, data) : createConfig(data)
                }
            />

            <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete config?</AlertDialogTitle>
                        <AlertDialogDescription>
                            &ldquo;{pendingDelete?.name}&rdquo; will be permanently deleted.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
