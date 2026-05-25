import useSWR, { useSWRConfig } from 'swr';
import type { PageTemplateGroup, PageTemplateGroupItem } from '@/lib/generated/prisma/client';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

/** Admin response shape — group with all items included. */
export type PageTemplateGroupWithItems = PageTemplateGroup & {
    items: PageTemplateGroupItem[];
};

/**
 * Fetches all page template groups for the admin panel.
 * All groups are returned regardless of isActive; admin manages visibility.
 */
export function useAdminPageTemplates() {
    return useSWR<PageTemplateGroupWithItems[]>('/api/admin/page-templates', fetcher);
}

/**
 * Fetches a single page template group with its items.
 * Key is null-guarded so the hook is safe to call before id resolves.
 */
export function useAdminPageTemplate(id: number | null) {
    return useSWR<PageTemplateGroupWithItems>(
        id ? `/api/admin/page-templates/${id}` : null,
        fetcher,
    );
}

/**
 * Returns imperative helpers for page template group CRUD.
 * Each mutation revalidates the group list.
 */
export function useAdminPageTemplateMutations() {
    const { mutate } = useSWRConfig();

    const revalidate = () => mutate('/api/admin/page-templates');

    async function createGroup(data: {
        name: string;
        slug: string;
        description?: string | null;
        thumbnailUrl?: string | null;
        minTier?: string;
        isActive?: boolean;
    }) {
        const res = await fetch('/api/admin/page-templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to create page template group.');
        }
        await revalidate();
    }

    async function updateGroup(id: number, data: object) {
        const res = await fetch(`/api/admin/page-templates/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to update page template group.');
        }
        await revalidate();
    }

    async function deleteGroup(id: number) {
        const res = await fetch(`/api/admin/page-templates/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete page template group.');
        }
        await revalidate();
    }

    async function addItem(groupId: number, data: {
        widgetConfigId: number;
        regionName: string;
        sortOrder?: number;
    }) {
        const res = await fetch(`/api/admin/page-templates/${groupId}/items`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to add item.');
        }
        await revalidate();
    }

    async function removeItem(groupId: number, itemId: number) {
        const res = await fetch(`/api/admin/page-templates/${groupId}/items/${itemId}`, {
            method: 'DELETE',
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to remove item.');
        }
        await revalidate();
    }

    return { createGroup, updateGroup, deleteGroup, addItem, removeItem };
}
