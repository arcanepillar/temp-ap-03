'use client';

import Link, { useParams } from '@/lib/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TemplateEditorForm } from '@/src/client/components/admin/template-editor-form';
import { useAdminTemplate, useAdminTemplateMutations } from '@/hooks/use-admin-templates';

export default function EditTemplatePage() {
    const { id } = useParams<{ id: string }>();
    const templateId = Number(id);

    const { data: template, isLoading } = useAdminTemplate(templateId);
    const { updateTemplate } = useAdminTemplateMutations();

    return (
        <div className="p-6 max-w-7xl">
            <div className="mb-6 flex items-center gap-3">
                <Button variant="ghost" size="sm" asChild>
                    <Link href="/admin/widget-templates">
                        <ArrowLeft className="size-4" />
                        Templates
                    </Link>
                </Button>
                {isLoading
                    ? <Skeleton className="h-6 w-48" />
                    : <h1 className="text-lg font-semibold">Edit — {template?.name}</h1>
                }
            </div>
            {isLoading && (
                <div className="flex flex-col gap-4">
                    {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
                </div>
            )}
            {!isLoading && template && (
                <TemplateEditorForm
                    template={template}
                    onSave={(data) => updateTemplate(templateId, data)}
                    backHref="/admin/widget-templates"
                />
            )}
        </div>
    );
}
