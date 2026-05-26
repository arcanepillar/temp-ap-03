'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from '@/lib/navigation';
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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSession } from '@/context/session';
import { SchemaBuilder } from '@/src/client/components/schema-builder/schema-builder';
import { CodeEditor } from '@/src/client/components/shared/code-editor';
import { TemplateBuilderShell, type TemplateBuilderStep } from '@/src/client/components/shared/template-builder-shell';
import { TemplateCodePanel } from '@/src/client/components/shared/template-code-panel';
import {
    TemplateChangeSummaryPanel,
    TemplatePreview,
    TemplateValidationPanel,
} from '@/src/client/components/shared/template-authoring-tools';
import { useTemplateDraft } from '@/hooks/use-template-draft';
import { useTemplateAuthoringWorkspace } from '@/hooks/use-template-authoring-workspace';
import {
    type TemplateAuthoringInput,
    type TemplateSchemaFocusRequest,
    type TemplateSchemaReference,
} from '@/lib/template-authoring';
import type { MerchantTemplateForEdit } from '@/hooks/use-merchant-templates';

interface SaveData {
    name: string;
    description: string | null;
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: object | null;
}

interface Props {
    initialTemplate?: MerchantTemplateForEdit | null;
    onSave: (data: SaveData) => Promise<unknown>;
    submitLabel?: string;
    successMessage?: string;
}

type MerchantTemplateEditorDraft = {
    name: string;
    description: string;
    templateHtml: string;
    templateCss: string;
    templateJs: string;
    storefrontApiQuery: string;
    schema: object | null;
};

/**
 * Multi-step form for creating and editing merchant widget templates. Wraps the six-step
 * `TemplateBuilderShell` (Setup → Settings → Template → Data → Preview → Publish) with
 * all the state and authoring logic needed to author a BigCommerce widget template.
 *
 * Key behaviours:
 * - LocalStorage draft auto-save via `useTemplateDraft` so unsaved work survives page reloads.
 * - `isDirty` is determined by deep-comparing the current form draft against the saved
 *   `initialTemplate` so the save button only activates when something has changed.
 * - Template authoring workspace (schema variables, validation, preview doc, change summary)
 *   is computed asynchronously by `useTemplateAuthoringWorkspace` — no blocking computations.
 * - Validation errors block saving; warnings are advisory only.
 * - `requestSchemaFocus` lets the template/validation panels jump to a specific schema field
 *   in the Settings step when a template variable reference is clicked.
 * - The `initialTemplate` sync pattern (compare against prevInitialTemplate) handles the case
 *   where the parent refetches after save and passes a new `initialTemplate` reference.
 */
export function MerchantTemplateEditorForm({
    initialTemplate,
    onSave,
    submitLabel = 'Upload widget',
    successMessage = 'Widget uploaded to BigCommerce.',
}: Props) {
    const router = useRouter();
    const { withContext } = useSession();

    const [name, setName] = useState(initialTemplate?.name ?? '');
    const [description, setDescription] = useState(initialTemplate?.description ?? '');

    const [templateHtml, setTemplateHtml] = useState(initialTemplate?.templateHtml ?? '');
    const [templateCss, setTemplateCss] = useState(initialTemplate?.templateCss ?? '');
    const [templateJs, setTemplateJs] = useState(initialTemplate?.templateJs ?? '');

    const [storefrontApiQuery, setStorefrontApiQuery] = useState(initialTemplate?.storefrontApiQuery ?? '');
    const [schema, setSchema] = useState<object | null>(initialTemplate?.schema ?? null);
    const handleSchemaChange = useCallback((v: object[] | null) => setSchema(v as object | null), []);
    const [schemaFocusRequest, setSchemaFocusRequest] = useState<TemplateSchemaFocusRequest | null>(null);

    const [saving, setSaving] = useState(false);
    const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

    const [prevInitialTemplate, setPrevInitialTemplate] = useState(initialTemplate);
    if (prevInitialTemplate !== initialTemplate) {
        setPrevInitialTemplate(initialTemplate);
        if (initialTemplate) {
            setName(initialTemplate.name);
            setDescription(initialTemplate.description ?? '');
            setTemplateHtml(initialTemplate.templateHtml ?? '');
            setTemplateCss(initialTemplate.templateCss ?? '');
            setTemplateJs(initialTemplate.templateJs ?? '');
            setStorefrontApiQuery(initialTemplate.storefrontApiQuery ?? '');
            setSchema(initialTemplate.schema ?? null);
        }
    }

    const currentAuthoring = useMemo<TemplateAuthoringInput>(() => ({
        name,
        templateHtml,
        templateCss,
        templateJs,
        storefrontApiQuery,
        schema,
    }), [name, schema, storefrontApiQuery, templateCss, templateHtml, templateJs]);

    const previousAuthoring = useMemo<TemplateAuthoringInput | null>(() => (
        initialTemplate
            ? {
                name: initialTemplate.name,
                templateHtml: initialTemplate.templateHtml ?? '',
                templateCss: initialTemplate.templateCss ?? '',
                templateJs: initialTemplate.templateJs ?? '',
                storefrontApiQuery: initialTemplate.storefrontApiQuery ?? '',
                schema: initialTemplate.schema ?? null,
            }
            : null
    ), [initialTemplate]);

    const {
        templateVariables,
        validationReport,
        editorDiagnostics,
        previewDoc,
        changeSummary,
    } = useTemplateAuthoringWorkspace(currentAuthoring, previousAuthoring);

    const currentDraft = useMemo<MerchantTemplateEditorDraft>(() => ({
        name,
        description,
        templateHtml,
        templateCss,
        templateJs,
        storefrontApiQuery,
        schema,
    }), [description, name, schema, storefrontApiQuery, templateCss, templateHtml, templateJs]);

    const savedDraft = useMemo<MerchantTemplateEditorDraft>(() => ({
        name: initialTemplate?.name ?? '',
        description: initialTemplate?.description ?? '',
        templateHtml: initialTemplate?.templateHtml ?? '',
        templateCss: initialTemplate?.templateCss ?? '',
        templateJs: initialTemplate?.templateJs ?? '',
        storefrontApiQuery: initialTemplate?.storefrontApiQuery ?? '',
        schema: initialTemplate?.schema ?? null,
    }), [initialTemplate]);

    const isDirty = useMemo(
        () => JSON.stringify(currentDraft) !== JSON.stringify(savedDraft),
        [currentDraft, savedDraft],
    );

    const restoreDraft = useCallback((draft: MerchantTemplateEditorDraft) => {
        setName(draft.name ?? '');
        setDescription(draft.description ?? '');
        setTemplateHtml(draft.templateHtml ?? '');
        setTemplateCss(draft.templateCss ?? '');
        setTemplateJs(draft.templateJs ?? '');
        setStorefrontApiQuery(draft.storefrontApiQuery ?? '');
        setSchema(draft.schema ?? null);
    }, []);

    const { clearDraft, restoredAt } = useTemplateDraft({
        draftKey: `merchant-template-editor:${initialTemplate?.id ?? 'new'}`,
        value: currentDraft,
        isDirty,
        onRestore: restoreDraft,
    });

    /** Navigates back to the widgets list, prompting the merchant to confirm if the form is dirty. */
    const goBack = () => {
        if (isDirty) {
            setDiscardConfirmOpen(true);
            return;
        }
        clearDraft();
        const nav = withContext('/widgets');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleDiscardConfirmed = () => {
        clearDraft();
        const nav = withContext('/widgets');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const navigateBackAfterSave = () => {
        const nav = withContext('/widgets');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    /**
     * Increments `requestKey` so the Settings step's SchemaBuilder scrolls to the referenced
     * field even when the same field is requested twice in a row. Without the incrementing key,
     * a second request for the same reference would be a no-op since the object reference is equal.
     */
    const requestSchemaFocus = useCallback((reference: TemplateSchemaReference) => {
        setSchemaFocusRequest((current) => ({
            ...reference,
            requestKey: (current?.requestKey ?? 0) + 1,
        }));
    }, []);

    /** Validates required fields and blocks on validation errors before calling `onSave`. Clears the local draft on success. */
    const handleSave = async () => {
        if (!name.trim()) {
            toast.error('Name is required.');
            return;
        }
        if (validationReport.errors.length > 0) {
            toast.error('Fix widget validation errors before saving.');
            return;
        }
        setSaving(true);
        try {
            await onSave({
                name: name.trim(),
                description: description.trim() || null,
                templateHtml,
                templateCss: templateCss.trim() || null,
                templateJs: templateJs.trim() || null,
                storefrontApiQuery: storefrontApiQuery.trim() || null,
                schema,
            });
            clearDraft();
            toast.success(successMessage);
            navigateBackAfterSave();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save widget.');
        } finally {
            setSaving(false);
        }
    };

    const canSave = Boolean(name.trim() && isDirty && validationReport.errors.length === 0);

    const steps: TemplateBuilderStep[] = [
        {
            id: 'setup',
            label: 'Setup',
            description: 'Name the custom template and keep its catalog details simple.',
            isComplete: Boolean(name.trim()),
            content: (
                <div className="grid max-w-3xl gap-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="mt-name">Name</Label>
                            <Input
                                id="mt-name"
                                placeholder="My custom banner"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="mt-desc">
                                Description <span className="text-muted-foreground">(optional)</span>
                            </Label>
                            <Input
                                id="mt-desc"
                                placeholder="Short description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                            />
                        </div>
                    </div>

                    {restoredAt && (
                        <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                            Local draft restored from {new Date(restoredAt).toLocaleString()}.
                        </p>
                    )}
                </div>
            ),
        },
        {
            id: 'settings',
            label: 'Settings',
            description: 'Create the Page Builder controls that feed your template variables.',
            isComplete: templateVariables.length > 0,
            content: (
                <div className="max-w-4xl">
                {/* Schema builder — uncontrolled; key resets it when template changes */}
                <SchemaBuilder
                    key={initialTemplate?.id ?? 'new'}
                    defaultValue={schema}
                    onChange={handleSchemaChange}
                    showVariables={false}
                    focusRequest={schemaFocusRequest}
                />
                </div>
            ),
        },
        {
            id: 'template',
            label: 'Template',
            description: 'Write the HTML, CSS, and JavaScript sent to BigCommerce.',
            isComplete: Boolean(templateHtml.trim()),
            content: (
                <TemplateCodePanel
                    templateHtml={templateHtml}
                    templateCss={templateCss}
                    templateJs={templateJs}
                    storefrontApiQuery={storefrontApiQuery}
                    onTemplateHtmlChange={setTemplateHtml}
                    onTemplateCssChange={setTemplateCss}
                    onTemplateJsChange={setTemplateJs}
                    onStorefrontApiQueryChange={setStorefrontApiQuery}
                    savedValues={{
                        templateHtml: savedDraft.templateHtml,
                        templateCss: savedDraft.templateCss,
                        templateJs: savedDraft.templateJs,
                        storefrontApiQuery: savedDraft.storefrontApiQuery,
                    }}
                    templateVariables={templateVariables}
                    validationReport={validationReport}
                    editorDiagnostics={editorDiagnostics}
                    previewDoc={previewDoc}
                    changeSummary={changeSummary}
                    lastSavedAt={initialTemplate?.updatedAt ?? null}
                    onRequestSchemaFocus={requestSchemaFocus}
                    showValidation={false}
                    showQuery={false}
                    showPreview={false}
                    showChangeSummary={false}
                />
            ),
        },
        {
            id: 'data',
            label: 'Data',
            description: 'Add an optional Storefront API GraphQL query.',
            isComplete: true,
            content: (
                <div className="grid max-w-4xl gap-2">
                    <Label htmlFor="merchant-template-query">Storefront API Query</Label>
                    <CodeEditor
                        id="merchant-template-query"
                        value={storefrontApiQuery}
                        onChange={setStorefrontApiQuery}
                        language="graphql"
                        rows={18}
                        placeholder="query { site { ... } }"
                        showLanguageBadge
                        diagnostics={editorDiagnostics.query}
                    />
                    <p className="text-xs text-muted-foreground">
                        Your template is sent directly to BigCommerce. This app stores only metadata and the BigCommerce template UUID.
                    </p>
                </div>
            ),
        },
        {
            id: 'preview',
            label: 'Preview',
            description: 'Render the template with generated sample data and review checks.',
            isComplete: validationReport.errors.length === 0,
            content: (
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
                    <TemplatePreview srcDoc={previewDoc} iframeClassName="h-[34rem]" />
                    <TemplateValidationPanel report={validationReport} onRequestSchemaFocus={requestSchemaFocus} />
                </div>
            ),
        },
        {
            id: 'publish',
            label: initialTemplate ? 'Save' : 'Upload',
            description: 'Review validation and save the custom template to BigCommerce.',
            isComplete: validationReport.errors.length === 0 && !isDirty,
            content: (
                <div className="grid max-w-4xl gap-5">
                    <TemplateValidationPanel report={validationReport} onRequestSchemaFocus={requestSchemaFocus} />
                    <TemplateChangeSummaryPanel
                        changes={changeSummary}
                        lastSavedAt={initialTemplate?.updatedAt ?? null}
                    />
                    <div className="flex justify-end gap-3 border-t border-border pt-4">
                        <Button variant="outline" onClick={goBack} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving || !canSave}>
                            {saving ? 'Saving...' : submitLabel}
                        </Button>
                    </div>
                </div>
            ),
        },
    ];

    return (
        <>
            <TemplateBuilderShell
                title={initialTemplate ? `Edit ${initialTemplate.name}` : 'New Custom Widget'}
                subtitle="Build settings, code, optional data, and preview in focused steps."
                steps={steps}
                isDirty={isDirty}
                errorCount={validationReport.errors.length}
                warningCount={validationReport.warnings.length}
                saving={saving}
                canSave={canSave}
                saveLabel={submitLabel}
                onCancel={goBack}
                onSave={handleSave}
            />

            <AlertDialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Your unsaved template changes will be lost.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep editing</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDiscardConfirmed}>Discard</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
