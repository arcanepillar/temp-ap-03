'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MerchantTemplateEditorForm } from '@/app/components/widgets/merchant-template-editor-form';
import { useMerchantTemplateMutations } from '@/hooks/use-merchant-templates';

export default function NewMerchantTemplatePage() {
    const { createTemplate } = useMerchantTemplateMutations();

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
                        <h1 className="text-base font-semibold">New Custom Template</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Build and upload a Handlebars widget template to your store.
                        </p>
                    </div>
                </div>
                <MerchantTemplateEditorForm onSave={createTemplate} />
            </div>
        </div>
    );
}
