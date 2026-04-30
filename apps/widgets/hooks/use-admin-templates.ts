import useSWR, { useSWRConfig } from 'swr';
import type { WidgetTemplate, WidgetConfig } from '@/lib/generated/prisma/client';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

export function useAdminTemplates() {
    return useSWR<WidgetTemplate[]>('/api/admin/widget-templates', fetcher);
}

export function useAdminTemplate(id: number | null) {
    return useSWR<WidgetTemplate>(id ? `/api/admin/widget-templates/${id}` : null, fetcher);
}

export function useAdminConfigs(templateId: number | null) {
    return useSWR<WidgetConfig[]>(
        templateId ? `/api/admin/widget-templates/${templateId}/configs` : null,
        fetcher,
    );
}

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
