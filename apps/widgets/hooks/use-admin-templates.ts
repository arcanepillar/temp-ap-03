import useSWR, { useSWRConfig } from 'swr';
import type { WidgetTemplate, WidgetConfig } from '@/lib/generated/prisma/client';

/** Admin list response — templates always include their config variants. */
export type WidgetTemplateWithConfigs = WidgetTemplate & { configs: WidgetConfig[] };

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Fetches the full list of admin-managed widget templates, each including their
 * config variants. Only accessible to stores whose hash matches ADMIN_STORE_HASH;
 * all other requests are rejected server-side.
 */
export function useAdminTemplates() {
    return useSWR<WidgetTemplateWithConfigs[]>('/api/admin/widget-templates', fetcher);
}

/**
 * Fetches a single admin widget template by id. Suspends the SWR key when id is null
 * so the hook can be mounted before the id is known.
 */
export function useAdminTemplate(id: number | null) {
    return useSWR<WidgetTemplate>(id ? `/api/admin/widget-templates/${id}` : null, fetcher);
}

/**
 * Fetches all config variants for a given admin widget template. Configs define the
 * design presets that merchants pick from when placing a template; each stores
 * `configJson` (Page Builder defaults) and optional `styleJson` overrides.
 * Key is null-guarded so the hook is safe to call before templateId resolves.
 */
export function useAdminConfigs(templateId: number | null) {
    return useSWR<WidgetConfig[]>(
        templateId ? `/api/admin/widget-templates/${templateId}/configs` : null,
        fetcher,
    );
}

/**
 * Returns imperative create/update/delete helpers for admin widget templates.
 * Each helper calls the protected /api/admin/** route (guarded by ADMIN_STORE_HASH)
 * and revalidates the template list on success.
 */
export function useAdminTemplateMutations() {
    const { mutate } = useSWRConfig();

    const revalidate = () => mutate('/api/admin/widget-templates');

    async function createTemplate(data: object) {
        const res = await fetch('/api/admin/widget-templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to create template.');
        }
        await revalidate();
    }

    async function updateTemplate(id: number, data: object) {
        const res = await fetch(`/api/admin/widget-templates/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to update template.');
        }
        await revalidate();
    }

    async function deleteTemplate(id: number) {
        const res = await fetch(`/api/admin/widget-templates/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete template.');
        }
        await revalidate();
    }

    return { createTemplate, updateTemplate, deleteTemplate };
}

/**
 * Returns imperative create/update/delete helpers for config variants on a specific
 * admin widget template. Revalidates the config list for templateId after each mutation.
 */
export function useAdminConfigMutations(templateId: number) {
    const { mutate } = useSWRConfig();

    const revalidate = () => mutate(`/api/admin/widget-templates/${templateId}/configs`);

    async function createConfig(data: object) {
        await fetch(`/api/admin/widget-templates/${templateId}/configs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        await revalidate();
    }

    async function updateConfig(cid: number, data: object) {
        await fetch(`/api/admin/widget-templates/${templateId}/configs/${cid}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        await revalidate();
    }

    async function deleteConfig(cid: number) {
        await fetch(`/api/admin/widget-templates/${templateId}/configs/${cid}`, { method: 'DELETE' });
        await revalidate();
    }

    return { createConfig, updateConfig, deleteConfig };
}
