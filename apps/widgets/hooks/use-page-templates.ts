import useSWR, { useSWRConfig } from 'swr';
import type { PageTemplateGroup, PageTemplateGroupItem } from '@/lib/generated/prisma/client';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = async (url: string) => {
    const res = await fetch(url);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.message ?? 'Failed to load page templates.');
    return body;
};

/** Shape returned by GET /api/page-templates — Prisma type plus merchant-facing lock flag. */
export type PageTemplateGroupWithState = PageTemplateGroup & {
    items: PageTemplateGroupItem[];
    locked: boolean;
};

/** Install request body matching POST /api/page-templates/:id/install. */
export interface InstallPageTemplateInput {
    channelId: number;
    mode: 'new' | 'existing';
    pageName?: string;
    pageSlug?: string;
    existingPageId?: number;
    regionName: string;
}

/** Response shape from POST /api/page-templates/:id/install. */
export interface InstallPageTemplateResult {
    pageId: number;
    pageTemplateFile: string;
    regionName: string;
    placementIds: number[];
}

/**
 * Fetches the list of active page template groups for the current store.
 * Groups include a `locked` flag when the store's plan tier is below minTier.
 */
export function usePageTemplates() {
    return useSWR<PageTemplateGroupWithState[]>('/api/page-templates', fetcher);
}

/**
 * Returns an imperative `install` helper for page template groups.
 * On success, revalidates the placements list so the new placements appear immediately.
 */
export function usePageTemplateMutations() {
    const { mutate } = useSWRConfig();

    async function install(
        groupId: number,
        input: InstallPageTemplateInput,
    ): Promise<InstallPageTemplateResult> {
        const res = await fetch(`/api/page-templates/${groupId}/install`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to install page template.');

        // Revalidate placements so the new placements appear in the Placements tab.
        await mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/placements'));

        return body as InstallPageTemplateResult;
    }

    return { install };
}
