'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from '@/lib/navigation';
import useSWR from 'swr';
import { toast } from 'sonner';
import { ArrowLeft, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { usePlacementMutations } from '@/hooks/use-placements';
import { useWidgetTemplates, type TemplateWithState } from '@/hooks/use-widget-templates';
import { WidgetConfigEditor, flattenBcSchema, type SchemaField } from '@/src/client/components/shared/widget-config-editor';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

// ── Page type → entity type that can narrow the placement ────────────────────

type EntityType = 'product' | 'category' | 'brand' | 'blog' | null;

const COMMON_TEMPLATES = [
    { value: 'pages/home',      label: 'Home',           entityType: null as EntityType },
    { value: 'pages/product',   label: 'Product',        entityType: 'product' as EntityType },
    { value: 'pages/category',  label: 'Category',       entityType: 'category' as EntityType },
    { value: 'pages/brand',     label: 'Brand',          entityType: 'brand' as EntityType },
    { value: 'pages/blog-post', label: 'Blog Post',      entityType: 'blog' as EntityType },
    { value: 'pages/page',      label: 'Content Page',   entityType: 'page' as EntityType },
    { value: 'pages/search',    label: 'Search Results', entityType: null as EntityType },
    { value: 'pages/cart',      label: 'Cart',           entityType: null as EntityType },
    { value: '__custom__',      label: 'Custom template file…', entityType: null as EntityType },
];


// ── Entity search ─────────────────────────────────────────────────────────────

interface Entity {
    id: number;
    name: string;
    /** URL slug — present for content pages, used for Page Builder deep-link. */
    url?: string;
}

/**
 * Combobox that searches BC catalog entities (products, categories, brands, blog posts).
 * Products support keyword search; other types load the full list and filter client-side.
 */
function EntitySearch({
    entityType,
    channelId,
    value,
    onChange,
}: {
    entityType: EntityType;
    channelId: number;
    value: string;
    /** Called with (id, name, url) — url is the page URL slug for content pages. */
    onChange: (id: string, name: string, url?: string) => void;
}) {
    const [query, setQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [selectedName, setSelectedName] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);

    // Debounce the search query for product keyword search.
    useEffect(() => {
        const t = setTimeout(() => setDebouncedQuery(query), 350);
        return () => clearTimeout(t);
    }, [query]);

    const url = entityType === 'product'
        ? `/api/bc/entities?type=product&channel_id=${channelId}${debouncedQuery ? `&keyword=${encodeURIComponent(debouncedQuery)}` : ''}`
        : entityType
            ? `/api/bc/entities?type=${entityType}&channel_id=${channelId}`
            : null;

    const { data, isLoading } = useSWR<{ data: Entity[] }>(url, fetcher);
    const entities = data?.data ?? [];

    // Client-side filter for non-product types.
    const filtered = entityType === 'product'
        ? entities
        : entities.filter((e) => !query || e.name.toLowerCase().includes(query.toLowerCase()));

    // Close dropdown on outside click.
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const handleSelect = (entity: Entity) => {
        onChange(String(entity.id), entity.name, entity.url);
        setSelectedName(entity.name);
        setQuery('');
        setOpen(false);
    };

    const handleClear = () => {
        onChange('', '', undefined);
        setSelectedName('');
        setQuery('');
    };

    return (
        <div ref={containerRef} className="relative">
            <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                    className="pl-8"
                    placeholder={
                        entityType === 'product' ? 'Search products…'
                        : entityType === 'category' ? 'Search categories…'
                        : entityType === 'brand' ? 'Search brands…'
                        : 'Search…'
                    }
                    value={selectedName || query}
                    onChange={(e) => {
                        if (selectedName) handleClear();
                        setQuery(e.target.value);
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                />
                {(value || selectedName) && (
                    <button
                        type="button"
                        className="absolute right-2.5 top-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={handleClear}
                    >
                        Clear
                    </button>
                )}
            </div>

            {open && (query || (entityType !== 'product')) && (
                <div className="absolute z-50 mt-1 max-h-52 w-full overflow-y-auto rounded-md border border-border bg-popover shadow-md">
                    {isLoading ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">Loading…</div>
                    ) : filtered.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">No results found.</div>
                    ) : (
                        filtered.map((e) => (
                            <button
                                key={e.id}
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                                onClick={() => handleSelect(e)}
                            >
                                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                                    {e.id}
                                </span>
                                <span className="truncate">{e.name}</span>
                            </button>
                        ))
                    )}
                </div>
            )}

            {value && (
                <p className="mt-1 text-xs text-muted-foreground">
                    Selected ID: <span className="font-mono">{value}</span> — leave blank to target all {entityType}s.
                </p>
            )}
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function NewPlacementPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { channelId } = useAppShell();
    const { withContext } = useSession();
    const { createPlacement } = usePlacementMutations();

    // Pre-selected configId from the Widgets tab — optional; merchant can pick inline.
    const preselectedConfigId = searchParams.get('configId') ? Number(searchParams.get('configId')) : null;

    // Widget selection (overrides preselectedConfigId when set inline).
    const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
    const [selectedConfigId, setSelectedConfigId] = useState<string>(
        preselectedConfigId ? String(preselectedConfigId) : '',
    );

    const { data: templates, isLoading: templatesLoading } = useWidgetTemplates();
    const templateList: TemplateWithState[] = Array.isArray(templates) ? templates : [];
    const enabledTemplates = templateList.filter((t) => t.enabled && !t.locked);

    // Resolve the active template and config objects.
    const activeTemplate = enabledTemplates.find((t) => String(t.id) === selectedTemplateId)
        ?? (preselectedConfigId ? enabledTemplates.find((t) => t.configs.some((c) => c.id === preselectedConfigId)) : undefined);
    const activeConfigs = activeTemplate?.configs ?? [];
    const activeConfig = activeConfigs.find((c) => String(c.id) === selectedConfigId)
        ?? (preselectedConfigId ? activeConfigs.find((c) => c.id === preselectedConfigId) : undefined);

    // When a template resolves (from preselected or user pick), sync the template id
    // selector and auto-select the first config so the editor and submit button activate.
    useEffect(() => {
        if (!activeTemplate) return;
        if (!selectedTemplateId) setSelectedTemplateId(String(activeTemplate.id));
        if (!selectedConfigId) {
            // Auto-select the preselected config, or fall back to the first available config.
            const autoConfig = preselectedConfigId
                ? activeConfigs.find((c) => c.id === preselectedConfigId)
                : activeConfigs[0];
            if (autoConfig) setSelectedConfigId(String(autoConfig.id));
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTemplate?.id, activeConfigs.length]);

    // Page template selection.
    const [templateChoice, setTemplateChoice] = useState('pages/home');
    const [customTemplate, setCustomTemplate] = useState('');
    const isCustom = templateChoice === '__custom__';
    const pageTemplate = isCustom ? customTemplate.trim() : templateChoice;
    const entityType = COMMON_TEMPLATES.find((t) => t.value === templateChoice)?.entityType ?? null;

    const [regionName, setRegionName] = useState('');
    const [entityId, setEntityId] = useState('');
    // URL slug for the selected content page — used as redirectIframeUrl in the Page Builder link.
    const [entitySlug, setEntitySlug] = useState<string | undefined>(undefined);
    const [label, setLabel] = useState('');
    const [sortOrder, setSortOrder] = useState('0');

    // Visual config overrides — keyed by schema field id.
    const [overrides, setOverrides] = useState<Record<string, unknown>>({});
    // Default open so merchants see configurable fields without having to discover the section.
    const [showAdvanced, setShowAdvanced] = useState(true);

    const [status, setStatus] = useState<'active' | 'inactive'>('active');

    const [saving, setSaving] = useState(false);

    // Reset region when page template changes.
    const [prevPageTemplate, setPrevPageTemplate] = useState(pageTemplate);
    if (prevPageTemplate !== pageTemplate) {
        setPrevPageTemplate(pageTemplate);
        setRegionName('');
    }

    // Reset entity ID and slug when page type changes.
    const [prevEntityType, setPrevEntityType] = useState(entityType);
    if (prevEntityType !== entityType) {
        setPrevEntityType(entityType);
        setEntityId('');
        setEntitySlug(undefined);
    }

    const { data: regionsData, isLoading: regionsLoading } = useSWR(
        pageTemplate ? `/api/bc/regions?template_file=${encodeURIComponent(pageTemplate)}` : null,
        fetcher,
    );
    const regions: Array<{ name: string }> = regionsData?.data ?? [];

    // Flatten the BC tab→section→setting schema into a simple list for the visual editor.
    const schema: SchemaField[] = flattenBcSchema(activeTemplate?.schema);
    const baseConfig = (activeConfig?.configJson && typeof activeConfig.configJson === 'object' && !Array.isArray(activeConfig.configJson))
        ? activeConfig.configJson as Record<string, unknown>
        : {};

    // Overrides are only meaningful when a config is selected.
    const overrideJson = Object.keys(overrides).length > 0 ? overrides : null;

    const resolvedConfigId = activeConfig?.id ?? preselectedConfigId ?? null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!pageTemplate) {
            toast.error('Please enter a template file path.');
            return;
        }
        if (!regionName) {
            toast.error('Please select a region.');
            return;
        }
        if (!resolvedConfigId) {
            toast.error('Please select a widget template and config.');
            return;
        }

        setSaving(true);
        try {
            await createPlacement({
                channelId,
                pageTemplate,
                entityId: entityId || null,
                entitySlug: entitySlug || null,
                regionName,
                sortOrder: Number(sortOrder) || 0,
                label: label || null,
                overrideJson: overrideJson as object | null,
                widgetConfigId: resolvedConfigId,
                status,
            });
            toast.success('Placement created.');
            const nav = withContext('/placements');
            const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
            router.push(nav.pathname + qs);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to create placement.');
        } finally {
            setSaving(false);
        }
    };

    const goBack = () => {
        if (window.history.length > 1) {
            router.back();
        } else {
            const nav = withContext('/widgets');
            const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
            router.push(nav.pathname + qs);
        }
    };

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-lg">
                <div className="mb-6 flex items-center gap-3">
                    <Button variant="ghost" size="sm" onClick={goBack}>
                        <ArrowLeft className="size-4" />
                    </Button>
                    <div>
                        <h1 className="text-base font-semibold">Add Placement</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Choose a widget and a page region to place it on.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                    {/* ── Widget template picker ── */}
                    <div className="rounded-lg border border-border p-4 flex flex-col gap-4">
                        <p className="text-sm font-medium">Widget</p>

                        {templatesLoading ? (
                            <Skeleton className="h-9 w-full" />
                        ) : enabledTemplates.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                                No enabled widget templates found. Enable a template from the Widgets tab first.
                            </p>
                        ) : (
                            <>
                                <div className="flex flex-col gap-1.5">
                                    <Label>Template</Label>
                                    <Select
                                        value={selectedTemplateId}
                                        onValueChange={(v) => {
                                            setSelectedTemplateId(v);
                                            // Auto-select first config of the new template.
                                            const tmpl = enabledTemplates.find((t) => String(t.id) === v);
                                            setSelectedConfigId(tmpl?.configs[0] ? String(tmpl.configs[0].id) : '');
                                            setOverrides({});
                                        }}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Select a widget template" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {enabledTemplates.map((t) => (
                                                <SelectItem key={t.id} value={String(t.id)}>
                                                    {t.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                {activeTemplate && activeConfigs.length > 0 && (
                                    <div className="flex flex-col gap-1.5">
                                        <Label>Config</Label>
                                        <Select
                                            value={selectedConfigId}
                                            onValueChange={(v) => {
                                                setSelectedConfigId(v);
                                                setOverrides({});
                                            }}
                                        >
                                            <SelectTrigger>
                                                <SelectValue placeholder="Select a config" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {activeConfigs.map((c) => (
                                                    <SelectItem key={c.id} value={String(c.id)}>
                                                        {c.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}

                                {activeTemplate && activeConfigs.length === 0 && (
                                    <p className="text-xs text-muted-foreground">This template has no configs defined.</p>
                                )}
                            </>
                        )}
                    </div>

                    {/* ── Page type ── */}
                    <div className="flex flex-col gap-1.5">
                        <Label>Page type</Label>
                        <Select value={templateChoice} onValueChange={setTemplateChoice}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {COMMON_TEMPLATES.map((t) => (
                                    <SelectItem key={t.value} value={t.value}>
                                        {t.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {isCustom && (
                            <Input
                                placeholder="e.g. pages/custom-landing"
                                value={customTemplate}
                                onChange={(e) => setCustomTemplate(e.target.value)}
                                autoFocus
                            />
                        )}

                        <p className="text-xs text-muted-foreground">
                            Template file: <code className="font-mono">{pageTemplate || '—'}</code>
                        </p>
                    </div>

                    {/* ── Entity ID search (only for page types that support it) ── */}
                    {entityType && (
                        <div className="flex flex-col gap-1.5">
                            <Label>
                                Specific {entityType}{' '}
                                <span className="text-muted-foreground">(optional)</span>
                            </Label>
                            <EntitySearch
                                entityType={entityType}
                                channelId={channelId}
                                value={entityId}
                                onChange={(id, _name, url) => {
                                    setEntityId(id);
                                    setEntitySlug(url);
                                }}
                            />
                            {!entityId && (
                                <p className="text-xs text-muted-foreground">
                                    Leave blank to show this widget on all {entityType} pages.
                                </p>
                            )}
                        </div>
                    )}

                    {/* ── Region ── */}
                    <div className="flex flex-col gap-1.5">
                        <Label>Region</Label>
                        {!pageTemplate ? (
                            <p className="text-xs text-muted-foreground">Enter a template file to load regions.</p>
                        ) : regionsLoading ? (
                            <Skeleton className="h-9 w-full" />
                        ) : regions.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                                No regions found. Verify the template file is correct.
                            </p>
                        ) : (
                            <Select value={regionName} onValueChange={setRegionName}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select a region" />
                                </SelectTrigger>
                                <SelectContent>
                                    {regions.map((r) => (
                                        <SelectItem key={r.name} value={r.name}>
                                            {r.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    </div>

                    {/* ── Label ── */}
                    <div className="flex flex-col gap-1.5">
                        <Label>
                            Label <span className="text-muted-foreground">(optional)</span>
                        </Label>
                        <Input
                            placeholder="e.g. Hero banner — homepage"
                            value={label}
                            onChange={(e) => setLabel(e.target.value)}
                        />
                    </div>

                    {/* ── Sort order ── */}
                    <div className="flex flex-col gap-1.5">
                        <Label>Sort order</Label>
                        <Input
                            type="number"
                            min={0}
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value)}
                            className="w-24"
                        />
                        <p className="text-xs text-muted-foreground">
                            Lower numbers appear first within the region.
                        </p>
                    </div>

                    {/* ── Config overrides — visual editor ── */}
                    {activeConfig && (
                        <div className="rounded-lg border border-border">
                            <button
                                type="button"
                                className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium"
                                onClick={() => setShowAdvanced((v) => !v)}
                            >
                                <span className="flex items-center gap-2">
                                    Customize widget
                                    {Object.keys(overrides).length > 0 && (
                                        <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                                            {Object.keys(overrides).length} override{Object.keys(overrides).length !== 1 ? 's' : ''}
                                        </span>
                                    )}
                                </span>
                                {showAdvanced
                                    ? <ChevronUp className="size-4 text-muted-foreground" />
                                    : <ChevronDown className="size-4 text-muted-foreground" />}
                            </button>
                            {showAdvanced && (
                                <div className="border-t border-border px-4 pb-4 pt-4">
                                    <p className="mb-4 text-xs text-muted-foreground">
                                        Override specific fields from the base config. Fields showing "overridden" will differ from the default config for this placement only.
                                    </p>
                                    <WidgetConfigEditor
                                        schema={schema}
                                        values={{ ...baseConfig, ...overrides }}
                                        baseValues={baseConfig}
                                        onChange={(merged) => {
                                            // Store only the fields that differ from the base config.
                                            const delta: Record<string, unknown> = {};
                                            for (const [k, v] of Object.entries(merged)) {
                                                if (String(v) !== String(baseConfig[k] ?? '')) {
                                                    delta[k] = v;
                                                }
                                            }
                                            setOverrides(delta);
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Visibility ── */}
                    <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                        <div>
                            <p className="text-sm font-medium">Publish immediately</p>
                            <p className="text-xs text-muted-foreground">
                                When on, the widget goes live on the storefront right away. When off, the placement is created but stays hidden until activated.
                            </p>
                        </div>
                        <Switch
                            checked={status === 'active'}
                            onCheckedChange={(checked) => setStatus(checked ? 'active' : 'inactive')}
                        />
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                        <Button type="button" variant="outline" onClick={goBack} disabled={saving}>
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={
                                saving ||
                                !regionName ||
                                !resolvedConfigId ||
                                (isCustom && !customTemplate.trim())
                            }
                        >
                            {saving ? 'Saving…' : 'Add Placement'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}
