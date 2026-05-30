import useSWR, { useSWRConfig } from 'swr';
import { useAppShell } from '@/context/app-shell';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = async (url: string) => {
    const res = await fetch(url);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.message ?? 'Failed to load page templates.');
    return body;
};

/** A dependency widget template annotated with its enable state for the current store+channel. */
export interface PageTemplateDependency {
    id: number;
    widgetTemplateId: number;
    placeholderUuid: string | null;
    widgetTemplate: { id: number; name: string };
    /** True when this widget template is enabled for the requesting store+channel. */
    enabled: boolean;
}

/** Shape returned by GET /api/page-templates — annotated with lock state and dependency enable status. */
export interface PageTemplateWithState {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    thumbnailUrl: string | null;
    templateBody: object;
    isActive: boolean;
    /** True when merchant plan is below Pro (page templates require Pro+). */
    locked: boolean;
    dependencies: PageTemplateDependency[];
    createdAt: string;
    updatedAt: string;
}

/** Apply request body matching POST /api/page-templates/:id/apply. */
export interface ApplyPageTemplateInput {
    channelId: number;
    mode: 'new' | 'existing';
    pageName?: string;
    pageSlug?: string;
    existingPageId?: number;
    regionName: string;
}

/** Response shape from POST /api/page-templates/:id/apply. */
export interface ApplyPageTemplateResult {
    pageId: number;
    pageTemplateFile: string;
    regionName: string;
}

/**
 * Fetches the list of active page templates for the current store and channel.
 * Templates include a `locked` flag (Pro+ required) and per-dependency `enabled` state.
 */
export function usePageTemplates() {
    const { channelId } = useAppShell();
    const key = channelId ? `/api/page-templates?channel_id=${channelId}` : '/api/page-templates';
    return useSWR<PageTemplateWithState[]>(key, fetcher);
}

/**
 * Returns imperative helpers for applying page templates and bulk-enabling dependencies.
 */
export function usePageTemplateMutations() {
    const { mutate } = useSWRConfig();

    /**
     * Applies a page template to a BC page.
     * On success, revalidates widget templates (dependencies may now be enabled)
     * and placements.
     */
    async function apply(
        templateId: number,
        input: ApplyPageTemplateInput,
    ): Promise<ApplyPageTemplateResult> {
        const res = await fetch(`/api/page-templates/${templateId}/apply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to apply page template.');

        // Revalidate placements so new placements appear in the Placements tab.
        await mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/placements'));

        return body as ApplyPageTemplateResult;
    }

    /**
     * Bulk-enables all widget template dependencies for a page template in one shot.
     * On success, revalidates widget templates so enabled state reflects immediately.
     */
    async function bulkEnable(templateId: number, channelId: number): Promise<void> {
        const res = await fetch(`/api/page-templates/${templateId}/bulk-enable`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channelId }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to enable widget templates.');

        // Revalidate widget templates and page templates so dependency enable state refreshes.
        await Promise.all([
            mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/widget-templates')),
            mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/page-templates')),
        ]);
    }

    return { apply, bulkEnable };
}
