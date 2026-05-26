'use client';

import Link from '@/lib/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MerchantTemplateEditorForm } from '@/src/client/components/widgets/merchant-template-editor-form';
import { useMerchantTemplateMutations } from '@/hooks/use-merchant-templates';

/**
 * New merchant template creation page. Thin wrapper around `MerchantTemplateEditorForm`
 * that wires up the `createTemplate` mutation from `useMerchantTemplateMutations` as the
 * save handler. After a successful save, the form navigates back to `/widgets` automatically.
 */
export default function NewMerchantTemplatePage() {
    const { createTemplate } = useMerchantTemplateMutations();

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-7xl">
                <div className="mb-6 flex items-center gap-3">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href="/widgets">
                            <ArrowLeft className="size-4" />
                            Widgets
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-base font-semibold">New Custom Widget</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Build and upload a custom widget to your store.
                        </p>
                    </div>
                </div>
                <MerchantTemplateEditorForm onSave={createTemplate} />
            </div>
        </div>
    );
}
