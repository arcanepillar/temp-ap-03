'use client';

import Link from '@/lib/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TemplateEditorForm } from '@/src/client/components/admin/template-editor-form';
import { useAdminTemplateMutations } from '@/hooks/use-admin-templates';

export default function NewTemplatePage() {
    const { createTemplate } = useAdminTemplateMutations();

    return (
        <div className="p-6 max-w-7xl">
            <div className="mb-6 flex items-center gap-3">
                <Button variant="ghost" size="sm" asChild>
                    <Link href="/admin/widget-templates">
                        <ArrowLeft className="size-4" />
                        Templates
                    </Link>
                </Button>
                <h1 className="text-lg font-semibold">New Template</h1>
            </div>
            <TemplateEditorForm
                onSave={createTemplate}
                backHref="/admin/widget-templates"
            />
        </div>
    );
}
