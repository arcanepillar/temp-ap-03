/**
 * @module use-merchant-templates
 *
 * SWR data layer for merchant-owned widget templates. Each hook returns the
 * authoritative server state; mutations go through `useMerchantTemplateMutations`
 * which invalidates all template cache keys after every write.
 *
 * Note: API calls use plain cookie-authenticated URLs. `withContext` from the
 * session hook is only needed for client-side navigation, not for fetch calls.
 */
import useSWR, { useSWRConfig } from 'swr';
import { useAppShell } from '@/context/app-shell';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

export type MerchantTemplate = {
    id: number;
    storeHash: string;
    bcTemplateUuid: string;
    name: string;
    description: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    placementCount: number;
};

export type MerchantTemplateForEdit = MerchantTemplate & {
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: object | null;
};

export type MerchantTemplateVersion = {
    id: number;
    versionNumber: number;
    source: 'publish' | 'rollback' | string;
    name: string;
    description: string | null;
    contentHash: string;
    createdAt: string;
    createdByUserId: number | null;
};

export type MerchantTemplateExport = {
    exportedAt: string;
    formatVersion: 1;
    sourceApp: 'widget-creator';
    template: SaveMerchantTemplateData;
};

type SaveMerchantTemplateData = {
    name: string;
    description?: string | null;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: object | null;
};

/**
 * Lists all active merchant templates for the currently selected channel.
 * Channel id comes from the global app shell so the list automatically refreshes
 * when the merchant switches channels in the header.
 */
export function useMerchantTemplates() {
    const { channelId, channelReady } = useAppShell();

    // Suspend until the channel is confirmed — avoids a request to channel 1
    // when the merchant's plan covers a different channel.
    return useSWR<MerchantTemplate[]>(
        channelReady ? `/api/merchant/templates?channel_id=${channelId}` : null,
        fetcher,
    );
}

/**
 * Fetches a single template with its full editor payload (HTML/CSS/JS/schema).
 * Returns null key when `id` is null so SWR stays idle until an id is available
 * (e.g. while the route param is resolving).
 */
export function useMerchantTemplate(id: number | null) {
    const { channelId, channelReady } = useAppShell();

    return useSWR<MerchantTemplateForEdit>(
        channelReady && id ? `/api/merchant/templates/${id}?channel_id=${channelId}` : null,
        fetcher,
    );
}

/**
 * Fetches the version history for a template, gated by the `enabled` flag so
 * callers on the free plan can pass `false` without a network request. Version
 * history is a Starter+ feature; the server enforces this independently.
 */
export function useMerchantTemplateVersions(id: number | null, enabled = true) {
    return useSWR<MerchantTemplateVersion[]>(
        id && enabled ? `/api/merchant/templates/${id}/versions` : null,
        fetcher,
    );
}

/**
 * Returns all write operations for merchant templates. Every mutation calls
 * `revalidate` after success so all template SWR caches are invalidated in one
 * pass — this is preferable to invalidating individual keys since a single write
 * can affect the list, the edit view, and the version history simultaneously.
 */
export function useMerchantTemplateMutations() {
    const { mutate } = useSWRConfig();

    /**
     * Broadcast-invalidates every SWR key that starts with /api/merchant/templates.
     * Cheaper than targeting individual keys when any template write can affect
     * multiple components simultaneously.
     */
    const revalidate = () => mutate((key: unknown) => (
        typeof key === 'string' && key.startsWith('/api/merchant/templates')
    ));

    async function createTemplate(data: SaveMerchantTemplateData) {
        const res = await fetch('/api/merchant/templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to upload widget.');
        }
        await revalidate();
        return res.json() as Promise<MerchantTemplate>;
    }

    async function updateTemplate(id: number, data: SaveMerchantTemplateData) {
        const res = await fetch(`/api/merchant/templates/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to update widget.');
        }
        await revalidate();
        return res.json() as Promise<MerchantTemplate>;
    }

    async function deleteTemplate(id: number) {
        const res = await fetch(`/api/merchant/templates/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete widget.');
        }
        await revalidate();
    }

    async function exportTemplate(id: number) {
        const res = await fetch(`/api/merchant/templates/${id}/export`);
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to export widget.');
        }
        return res.json() as Promise<MerchantTemplateExport>;
    }

    async function importTemplate(data: MerchantTemplateExport) {
        const res = await fetch('/api/merchant/templates/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to import widget.');
        }
        await revalidate();
        return res.json() as Promise<MerchantTemplate>;
    }

    async function rollbackTemplate(id: number, versionId: number) {
        const res = await fetch(`/api/merchant/templates/${id}/versions/${versionId}/rollback`, { method: 'POST' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to roll back widget.');
        }
        await revalidate();
        return res.json() as Promise<MerchantTemplate>;
    }

    return { createTemplate, updateTemplate, deleteTemplate, exportTemplate, importTemplate, rollbackTemplate };
}
