'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { MerchantTemplateEditorForm } from '@/app/components/widgets/merchant-template-editor-form';
import {
    useMerchantTemplate,
    useMerchantTemplateMutations,
} from '@/hooks/use-merchant-templates';

export default function EditMerchantTemplatePage() {
    const params = useParams<{ id: string }>();
    const templateId = Number(params.id);
    const { data: template, isLoading, error } = useMerchantTemplate(
        Number.isInteger(templateId) && templateId > 0 ? templateId : null,
    );
    const { updateTemplate } = useMerchantTemplateMutations();

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-7xl">
                <div className="mb-6 flex items-center gap-3">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href="/widgets">
                            <ArrowLeft className="size-4" />
                            Templates
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-base font-semibold">Edit Custom Template</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Update the template used for new widget placements.
                        </p>
                    </div>
                </div>

                {isLoading && (
                    <div className="flex flex-col gap-4">
                        <Skeleton className="h-20 w-full rounded-lg" />
                        <Skeleton className="h-64 w-full rounded-lg" />
                        <Skeleton className="h-40 w-full rounded-lg" />
                    </div>
                )}

                {error && (
                    <p className="text-sm text-destructive">Failed to load template.</p>
                )}

                {!isLoading && !error && template && (
                    <MerchantTemplateEditorForm
                        initialTemplate={template}
                        submitLabel="Save template"
                        successMessage="Template updated."
                        onSave={(data) => updateTemplate(template.id, data)}
                    />
                )}
            </div>
        </div>
    );
}
