'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useMerchantTemplates, useMerchantTemplateMutations } from '@/hooks/use-merchant-templates';
import { useSession } from '@/context/session';
import { useRouter } from 'next/navigation';

interface Props {
    onAddPlacement: (merchantTemplateId: number) => void;
}

export function MerchantTemplateSection({ onAddPlacement }: Props) {
    const { data: templates, isLoading } = useMerchantTemplates();
    const { deleteTemplate } = useMerchantTemplateMutations();
    const { withContext } = useSession();
    const router = useRouter();
    const [deletingId, setDeletingId] = useState<number | null>(null);

    const handleDelete = async (id: number) => {
        setDeletingId(id);
        try {
            await deleteTemplate(id);
            toast.success('Template deleted.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete template.');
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

    return (
        <div>
            <div className="mb-3 flex items-center justify-between">
                <div>
                    <h2 className="text-sm font-semibold">My Templates</h2>
                    <p className="text-xs text-muted-foreground">
                        Custom widget templates uploaded to your store.
                    </p>
                </div>
                <Button size="sm" onClick={handleNew}>
                    <Plus className="size-3.5" />
                    New template
                </Button>
            </div>

            {isLoading && (
                <div className="flex flex-col gap-3">
                    {[...Array(2)].map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}
                </div>
            )}

            {!isLoading && (!templates || templates.length === 0) && (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
                    <p className="text-sm text-muted-foreground">
                        No templates yet. Create one to get started.
                    </p>
                </div>
            )}

            {!isLoading && templates && templates.length > 0 && (
                <div className="flex flex-col gap-3">
                    {templates.map((mt) => (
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
