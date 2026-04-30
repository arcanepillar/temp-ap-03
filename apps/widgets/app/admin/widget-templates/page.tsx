'use client';

import Link from 'next/link';
import { Plus, Pencil, Trash2, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminTemplates, useAdminTemplateMutations } from '@/hooks/use-admin-templates';
import type { WidgetTemplate } from '@/lib/generated/prisma/client';
import { formatTemplateVersion } from '@/lib/template-version';

const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline', starter: 'secondary', pro: 'default', plus: 'default',
};

const COMPATIBILITY_VARIANTS: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
    safe: 'outline',
    review: 'secondary',
    breaking: 'destructive',
};

export default function AdminTemplateListPage() {
    const { data: templates, isLoading } = useAdminTemplates();
    const { updateTemplate, deleteTemplate } = useAdminTemplateMutations();

    const handleDelete = async (t: WidgetTemplate) => {
        if (!confirm(`Delete "${t.name}"? This cannot be undone.`)) return;
        try {
            await deleteTemplate(t.id);
            toast.success('Template deleted.');
        } catch {
            toast.error('Failed to delete template.');
        }
    };

    const handleToggleActive = async (t: WidgetTemplate) => {
        try {
            await updateTemplate(t.id, { isActive: !t.isActive });
        } catch {
            toast.error('Failed to update template.');
        }
    };

    return (
        <div className="p-6">
            <div className="mb-6 flex items-center justify-between">
                <h1 className="text-lg font-semibold">Widget Templates</h1>
                <Button size="sm" asChild>
                    <Link href="/admin/widget-templates/new">
                        <Plus className="size-4" />
                        New Template
                    </Link>
                </Button>
            </div>

            {isLoading && (
                <div className="flex flex-col gap-2">
                    {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                </div>
            )}

            {!isLoading && templates?.length === 0 && (
                <p className="text-sm text-muted-foreground">No templates yet. Create one to get started.</p>
            )}

            {!isLoading && templates && templates.length > 0 && (
                <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                            <tr>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Version</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Slug</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Min Tier</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Compatibility</th>
                                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Active</th>
                                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {templates.map((t) => (
                                <tr key={t.id} className="border-t border-border hover:bg-muted/30 transition-colors">
                                    <td className="px-4 py-3 font-medium">{t.name}</td>
                                    <td className="px-4 py-3 font-mono text-xs">v{formatTemplateVersion(t.version)}</td>
                                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{t.slug}</td>
                                    <td className="px-4 py-3">
                                        <Badge variant={TIER_VARIANTS[t.minTier] ?? 'outline'} className="text-xs capitalize">
                                            {t.minTier}
                                        </Badge>
                                    </td>
                                    <td className="px-4 py-3">
                                        <Badge
                                            variant={COMPATIBILITY_VARIANTS[t.compatibilityLevel] ?? 'outline'}
                                            className="text-xs capitalize"
                                        >
                                            {t.compatibilityLevel === 'review' ? 'Review' : t.compatibilityLevel}
                                        </Badge>
                                    </td>
                                    <td className="px-4 py-3">
                                        <Switch
                                            checked={t.isActive}
                                            onCheckedChange={() => handleToggleActive(t)}
                                        />
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center justify-end gap-1">
                                            <Button variant="ghost" size="sm" asChild>
                                                <Link href={`/admin/widget-templates/${t.id}`}>
                                                    <Settings2 className="size-4" />
                                                    Configs
                                                </Link>
                                            </Button>
                                            <Button variant="ghost" size="sm" asChild>
                                                <Link href={`/admin/widget-templates/${t.id}/edit`}>
                                                    <Pencil className="size-4" />
                                                </Link>
                                            </Button>
                                            <Button variant="ghost" size="sm" onClick={() => handleDelete(t)}>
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
        </div>
    );
}
