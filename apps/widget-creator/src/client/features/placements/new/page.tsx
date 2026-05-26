'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from '@/lib/navigation';
import useSWR from 'swr';
import { toast } from 'sonner';
import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { usePlacementMutations } from '@/hooks/use-placements';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const COMMON_TEMPLATES = [
    { value: 'pages/home',      label: 'Home' },
    { value: 'pages/product',   label: 'Product' },
    { value: 'pages/category',  label: 'Category' },
    { value: 'pages/brand',     label: 'Brand' },
    { value: 'pages/blog-post', label: 'Blog Post' },
    { value: 'pages/page',      label: 'Content Page' },
    { value: 'pages/search',    label: 'Search Results' },
    { value: 'pages/cart',      label: 'Cart' },
    { value: '__custom__',      label: 'Custom template file…' },
];

/**
 * New placement creation page. Lets the merchant assign a widget template to a specific
 * page template + region combination for the currently selected channel.
 *
 * The `merchantTemplateId` is passed via query param from the widgets page — the page
 * blocks submission if this is absent, so navigation to this route without a source
 * widget is gracefully rejected with an error toast rather than a silent failure.
 *
 * Regions are fetched dynamically from the BC Widgets API when the page template changes.
 * The region selector resets when the page template changes to prevent stale selections.
 * The `__custom__` sentinel value in the template dropdown reveals a free-text input for
 * non-standard template file paths not covered by the predefined options.
 */
export default function NewPlacementPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { channelId } = useAppShell();
    const { withContext } = useSession();
    const { createPlacement } = usePlacementMutations();

    const merchantTemplateId = searchParams.get('merchantTemplateId') ? Number(searchParams.get('merchantTemplateId')) : null;
    const hasSource = Boolean(merchantTemplateId);

    // Page template selection — sentinel value '__custom__' reveals a free-text input.
    const [templateChoice, setTemplateChoice] = useState('pages/home');
    const [customTemplate, setCustomTemplate] = useState('');
    const isCustom = templateChoice === '__custom__';
    const pageTemplate = isCustom ? customTemplate.trim() : templateChoice;

    const [regionName, setRegionName] = useState('');
    const [entityId, setEntityId] = useState('');
    const [label, setLabel] = useState('');
    const [sortOrder, setSortOrder] = useState('0');

    // Override JSON (advanced section)
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [overrideStr, setOverrideStr] = useState('');
    const [overrideError, setOverrideError] = useState('');

    const [saving, setSaving] = useState(false);

    const { data: regionsData, isLoading: regionsLoading } = useSWR(
        pageTemplate ? `/api/bc/regions?template_file=${encodeURIComponent(pageTemplate)}` : null,
        fetcher,
    );
    const regions: Array<{ name: string }> = regionsData?.data ?? [];

    const [prevPageTemplate, setPrevPageTemplate] = useState(pageTemplate);
    if (prevPageTemplate !== pageTemplate) {
        setPrevPageTemplate(pageTemplate);
        setRegionName('');
    }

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
        if (!hasSource) {
            toast.error('No widget selected. Go back and choose a widget.');
            return;
        }

        let overrideJson: object | null = null;
        const trimmedOverride = overrideStr.trim();
        if (trimmedOverride) {
            try {
                overrideJson = JSON.parse(trimmedOverride);
            } catch {
                setOverrideError('Invalid JSON');
                return;
            }
        }
        setOverrideError('');

        setSaving(true);
        try {
            await createPlacement({
                channelId,
                pageTemplate,
                entityId: entityId || null,
                regionName,
                sortOrder: Number(sortOrder) || 0,
                label: label || null,
                overrideJson,
                merchantWidgetTemplateId: merchantTemplateId!,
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
        const nav = withContext('/widgets');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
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
                            Choose a page and region for your widget.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                    {/* Page template selector */}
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

                        {/* Custom template file path input */}
                        {isCustom && (
                            <Input
                                placeholder="e.g. pages/custom-landing"
                                value={customTemplate}
                                onChange={(e) => setCustomTemplate(e.target.value)}
                                autoFocus
                            />
                        )}

                        <p className="text-xs text-muted-foreground">
                            Template file:{' '}
                            <code className="font-mono">{pageTemplate || '—'}</code>
                        </p>
                    </div>

                    {/* Entity ID */}
                    <div className="flex flex-col gap-1.5">
                        <Label>
                            Entity ID <span className="text-muted-foreground">(optional)</span>
                        </Label>
                        <Input
                            placeholder="e.g. 123 for a specific product"
                            value={entityId}
                            onChange={(e) => setEntityId(e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">
                            Leave blank to target all pages of this type.
                        </p>
                    </div>

                    {/* Region */}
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

                    {/* Label */}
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

                    {/* Sort order */}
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

                    {/* Advanced — config overrides */}
                    <div className="rounded-lg border border-border">
                        <button
                            type="button"
                            className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium"
                            onClick={() => setShowAdvanced((v) => !v)}
                        >
                            Advanced
                            {showAdvanced
                                ? <ChevronUp className="size-4 text-muted-foreground" />
                                : <ChevronDown className="size-4 text-muted-foreground" />}
                        </button>
                        {showAdvanced && (
                            <div className="border-t border-border px-4 pb-4 pt-3 flex flex-col gap-1.5">
                                <Label htmlFor="override-json">
                                    Config overrides <span className="text-muted-foreground">(optional JSON)</span>
                                </Label>
                                <Textarea
                                    id="override-json"
                                    placeholder='{ "text": "Custom heading" }'
                                    value={overrideStr}
                                    onChange={(e) => { setOverrideStr(e.target.value); setOverrideError(''); }}
                                    rows={6}
                                    className="font-mono text-xs"
                                />
                                {overrideError && (
                                    <p className="text-xs text-destructive">{overrideError}</p>
                                )}
                                <p className="text-xs text-muted-foreground">
                                    Deep-merged on top of the base widget config at render time.
                                </p>
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                        <Button type="button" variant="outline" onClick={goBack} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={saving || !regionName || (isCustom && !customTemplate.trim())}>
                            {saving ? 'Saving…' : 'Add Placement'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}
