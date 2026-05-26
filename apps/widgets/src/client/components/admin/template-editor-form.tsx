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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { WidgetTemplate } from '@/lib/generated/prisma/client';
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
import { formatTemplateVersion } from '@/lib/template-version';

interface SaveData {
    name: string;
    slug: string;
    description: string | null;
    thumbnailUrl: string | null;
    minTier: string;
    isActive: boolean;
    versionNotes: string | null;
    compatibilityLevel: string;
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: object | null;
}

interface Props {
    template?: WidgetTemplate | null;
    onSave: (data: SaveData) => Promise<unknown>;
    backHref: string;
}

type TemplateEditorDraft = {
    name: string;
    slug: string;
    description: string;
    thumbnailUrl: string;
    minTier: string;
    isActive: boolean;
    versionNotes: string;
    compatibilityLevel: string;
    templateHtml: string;
    templateCss: string;
    templateJs: string;
    storefrontApiQuery: string;
    schema: object | null;
};

function slugify(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function TemplateEditorForm({ template, onSave, backHref }: Props) {
    const router = useRouter();

    const [name, setName] = useState(template?.name ?? '');
    const [slug, setSlug] = useState(template?.slug ?? '');
    const [description, setDescription] = useState(template?.description ?? '');
    const [thumbnailUrl, setThumbnailUrl] = useState(template?.thumbnailUrl ?? '');
    const [minTier, setMinTier] = useState(template?.minTier ?? 'free');
    const [isActive, setIsActive] = useState(template?.isActive ?? true);
    const [versionNotes, setVersionNotes] = useState(template?.versionNotes ?? '');
    const [compatibilityLevel, setCompatibilityLevel] = useState(template?.compatibilityLevel ?? 'safe');

    const [templateHtml, setTemplateHtml] = useState(template?.templateHtml ?? '');
    const [templateCss, setTemplateCss] = useState(template?.templateCss ?? '');
    const [templateJs, setTemplateJs] = useState(template?.templateJs ?? '');

    const [storefrontApiQuery, setStorefrontApiQuery] = useState(template?.storefrontApiQuery ?? '');
    const [schema, setSchema] = useState<object | null>((template?.schema as object | null) ?? null);
    const handleSchemaChange = useCallback((v: object[] | null) => setSchema(v as object | null), []);
    const [schemaFocusRequest, setSchemaFocusRequest] = useState<TemplateSchemaFocusRequest | null>(null);

    const [saving, setSaving] = useState(false);
    const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

    const [prevTemplate, setPrevTemplate] = useState(template);
    if (prevTemplate !== template) {
        setPrevTemplate(template);
        if (template) {
            setName(template.name);
            setSlug(template.slug);
            setDescription(template.description ?? '');
            setThumbnailUrl(template.thumbnailUrl ?? '');
            setMinTier(template.minTier);
            setIsActive(template.isActive);
            setVersionNotes(template.versionNotes ?? '');
            setCompatibilityLevel(template.compatibilityLevel ?? 'safe');
            setTemplateHtml(template.templateHtml ?? '');
            setTemplateCss(template.templateCss ?? '');
            setTemplateJs(template.templateJs ?? '');
            setStorefrontApiQuery(template.storefrontApiQuery ?? '');
            setSchema((template.schema as object | null) ?? null);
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
        template
            ? {
                name: template.name,
                templateHtml: template.templateHtml ?? '',
                templateCss: template.templateCss ?? '',
                templateJs: template.templateJs ?? '',
                storefrontApiQuery: template.storefrontApiQuery ?? '',
                schema: (template.schema as object | null) ?? null,
            }
            : null
    ), [template]);

    const {
        templateVariables,
        validationReport,
        editorDiagnostics,
        previewDoc,
        changeSummary,
    } = useTemplateAuthoringWorkspace(currentAuthoring, previousAuthoring);

    const currentDraft = useMemo<TemplateEditorDraft>(() => ({
        name,
        slug,
        description,
        thumbnailUrl,
        minTier,
        isActive,
        versionNotes,
        compatibilityLevel,
        templateHtml,
        templateCss,
        templateJs,
        storefrontApiQuery,
        schema,
    }), [
        compatibilityLevel,
        description,
        isActive,
        minTier,
        name,
        schema,
        slug,
        storefrontApiQuery,
        templateCss,
        templateHtml,
        templateJs,
        thumbnailUrl,
        versionNotes,
    ]);

    const savedDraft = useMemo<TemplateEditorDraft>(() => ({
        name: template?.name ?? '',
        slug: template?.slug ?? '',
        description: template?.description ?? '',
        thumbnailUrl: template?.thumbnailUrl ?? '',
        minTier: template?.minTier ?? 'free',
        isActive: template?.isActive ?? true,
        versionNotes: template?.versionNotes ?? '',
        compatibilityLevel: template?.compatibilityLevel ?? 'safe',
        templateHtml: template?.templateHtml ?? '',
        templateCss: template?.templateCss ?? '',
        templateJs: template?.templateJs ?? '',
        storefrontApiQuery: template?.storefrontApiQuery ?? '',
        schema: (template?.schema as object | null) ?? null,
    }), [template]);

    const isDirty = useMemo(
        () => JSON.stringify(currentDraft) !== JSON.stringify(savedDraft),
        [currentDraft, savedDraft],
    );

    const restoreDraft = useCallback((draft: TemplateEditorDraft) => {
        setName(draft.name ?? '');
        setSlug(draft.slug ?? '');
        setDescription(draft.description ?? '');
        setThumbnailUrl(draft.thumbnailUrl ?? '');
        setMinTier(draft.minTier ?? 'free');
        setIsActive(draft.isActive ?? true);
        setVersionNotes(draft.versionNotes ?? '');
        setCompatibilityLevel(draft.compatibilityLevel ?? 'safe');
        setTemplateHtml(draft.templateHtml ?? '');
        setTemplateCss(draft.templateCss ?? '');
        setTemplateJs(draft.templateJs ?? '');
        setStorefrontApiQuery(draft.storefrontApiQuery ?? '');
        setSchema(draft.schema ?? null);
    }, []);

    const { clearDraft, restoredAt } = useTemplateDraft({
        draftKey: `admin-template-editor:${template?.id ?? 'new'}`,
        value: currentDraft,
        isDirty,
        onRestore: restoreDraft,
    });

    const handleNameChange = (v: string) => {
        setName(v);
        if (!template) setSlug(slugify(v));
    };

    const handleCancel = () => {
        if (isDirty) {
            setDiscardConfirmOpen(true);
            return;
        }
        clearDraft();
        router.push(backHref);
    };

    const handleDiscardConfirmed = () => {
        clearDraft();
        router.push(backHref);
    };

    const requestSchemaFocus = useCallback((reference: TemplateSchemaReference) => {
        setSchemaFocusRequest((current) => ({
            ...reference,
            requestKey: (current?.requestKey ?? 0) + 1,
        }));
    }, []);

    const handleSave = async () => {
        if (validationReport.errors.length > 0) {
            toast.error('Fix template validation errors before saving.');
            return;
        }
        setSaving(true);
        try {
            await onSave({
                name,
                slug,
                description: description.trim() || null,
                thumbnailUrl: thumbnailUrl.trim() || null,
                minTier,
                isActive,
                versionNotes: versionNotes.trim() || null,
                compatibilityLevel,
                templateHtml,
                templateCss: templateCss.trim() || null,
                templateJs: templateJs.trim() || null,
                storefrontApiQuery: storefrontApiQuery.trim() || null,
                schema,
            });
            clearDraft();
            toast.success(template ? 'Template updated.' : 'Template created.');
            router.push(backHref);
        } catch {
            toast.error('Failed to save template.');
        } finally {
            setSaving(false);
        }
    };

    const canSave = Boolean(name && slug && isDirty && validationReport.errors.length === 0);

    const steps: TemplateBuilderStep[] = [
        {
            id: 'setup',
            label: 'Setup',
            description: 'Name, catalog metadata, tier access, and visibility.',
            isComplete: Boolean(name && slug),
            content: (
                <div className="grid gap-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="t-name">Name</Label>
                            <Input id="t-name" value={name} onChange={(e) => handleNameChange(e.target.value)} />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="t-slug">Slug</Label>
                            <Input id="t-slug" value={slug} onChange={(e) => setSlug(e.target.value)} className="font-mono text-sm" />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="t-desc">Description</Label>
                            <Input id="t-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="t-thumb">Thumbnail URL</Label>
                            <Input id="t-thumb" value={thumbnailUrl} onChange={(e) => setThumbnailUrl(e.target.value)} />
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Min Tier</Label>
                            <Select value={minTier} onValueChange={setMinTier}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="free">Free</SelectItem>
                                    <SelectItem value="starter">Starter</SelectItem>
                                    <SelectItem value="pro">Pro</SelectItem>
                                    <SelectItem value="plus">Plus</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex items-end pb-1 gap-3">
                            <Switch id="t-active" checked={isActive} onCheckedChange={setIsActive} />
                            <Label htmlFor="t-active">Active</Label>
                        </div>
                        {template && (
                            <div className="flex items-end pb-1">
                                <p className="text-sm text-muted-foreground">
                                    Current version <span className="font-mono text-foreground">v{formatTemplateVersion(template.version)}</span>
                                </p>
                            </div>
                        )}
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
            description: 'Design the Page Builder controls that become template variables.',
            isComplete: templateVariables.length > 0,
            content: (
                <div className="max-w-4xl">
                {/* Schema builder — uncontrolled; key resets it when template changes */}
                <SchemaBuilder
                    key={template?.id ?? 'new'}
                    defaultValue={(template?.schema as object | null) ?? schema}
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
            description: 'Write the HTML, CSS, and JavaScript that BigCommerce renders.',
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
                    currentVersion={template?.version ?? null}
                    lastSavedAt={template?.updatedAt ?? null}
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
                    <Label htmlFor="template-query">Storefront API Query</Label>
                    <CodeEditor
                        id="template-query"
                        value={storefrontApiQuery}
                        onChange={setStorefrontApiQuery}
                        language="graphql"
                        rows={18}
                        placeholder="query { site { ... } }"
                        showLanguageBadge
                        diagnostics={editorDiagnostics.query}
                    />
                    <p className="text-xs text-muted-foreground">
                        Leave this blank when the template only uses Page Builder settings.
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
            label: 'Publish',
            description: 'Review release notes, version impact, and save the template.',
            isComplete: validationReport.errors.length === 0 && !isDirty,
            content: (
                <div className="grid max-w-4xl gap-5">
                    <div className="grid gap-1.5">
                        <Label>Compatibility</Label>
                        <Select value={compatibilityLevel} onValueChange={setCompatibilityLevel}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="safe">Safe</SelectItem>
                                <SelectItem value="review">Review recommended</SelectItem>
                                <SelectItem value="breaking">Breaking change</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="t-version-notes">
                            Version Notes <span className="text-muted-foreground">(shown to merchants before update)</span>
                        </Label>
                        <Textarea
                            id="t-version-notes"
                            value={versionNotes}
                            onChange={(e) => setVersionNotes(e.target.value)}
                            rows={4}
                            placeholder="Summarize what changed in this version."
                        />
                    </div>
                    <TemplateValidationPanel report={validationReport} onRequestSchemaFocus={requestSchemaFocus} />
                    <TemplateChangeSummaryPanel
                        changes={changeSummary}
                        currentVersion={template?.version ?? null}
                        lastSavedAt={template?.updatedAt ?? null}
                    />
                    <div className="flex justify-end gap-3 border-t border-border pt-4">
                        <Button variant="outline" onClick={handleCancel} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving || !canSave}>
                            {saving ? 'Saving...' : 'Save'}
                        </Button>
                    </div>
                </div>
            ),
        },
    ];

    return (
        <>
            <TemplateBuilderShell
                title={template ? `Edit ${template.name}` : 'New Template'}
                subtitle="Build the Page Builder settings, template code, data query, and release notes in focused steps."
                steps={steps}
                isDirty={isDirty}
                errorCount={validationReport.errors.length}
                warningCount={validationReport.warnings.length}
                saving={saving}
                canSave={canSave}
                saveLabel="Save"
                onCancel={handleCancel}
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
