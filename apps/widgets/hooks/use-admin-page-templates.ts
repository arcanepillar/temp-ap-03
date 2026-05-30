import useSWR, { useSWRConfig } from 'swr';

// API calls use plain URLs — cookie auth is automatic.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

/** Dependency shape returned by admin page template endpoints. */
export interface AdminPageTemplateDependency {
    id: number;
    pageTemplateId: number;
    widgetTemplateId: number;
    placeholderUuid: string | null;
    widgetTemplate: { id: number; name: string };
}

/** Admin response shape — page template with all dependencies. */
export interface AdminPageTemplate {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    thumbnailUrl: string | null;
    templateBody: object;
    isActive: boolean;
    dependencies: AdminPageTemplateDependency[];
    createdAt: string;
    updatedAt: string;
}

/**
 * Fetches all page templates for the admin panel.
 * All templates are returned regardless of isActive status; admin manages visibility.
 */
export function useAdminPageTemplates() {
    return useSWR<AdminPageTemplate[]>('/api/admin/page-templates', fetcher);
}

/**
 * Fetches a single page template with its dependencies.
 * Key is null-guarded so the hook is safe to call before id resolves.
 */
export function useAdminPageTemplate(id: number | null) {
    return useSWR<AdminPageTemplate>(
        id ? `/api/admin/page-templates/${id}` : null,
        fetcher,
    );
}

/**
 * Returns imperative helpers for page template CRUD and dependency management.
 * Each mutation revalidates the template list.
 */
export function useAdminPageTemplateMutations() {
    const { mutate } = useSWRConfig();

    const revalidate = () => mutate('/api/admin/page-templates');

    async function createTemplate(data: {
        name: string;
        slug: string;
        description?: string | null;
        thumbnailUrl?: string | null;
        templateBody: object;
        isActive?: boolean;
    }): Promise<AdminPageTemplate> {
        const res = await fetch('/api/admin/page-templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to create page template.');
        await revalidate();
        return body as AdminPageTemplate;
    }

    async function updateTemplate(id: number, data: object): Promise<AdminPageTemplate> {
        const res = await fetch(`/api/admin/page-templates/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to update page template.');
        await revalidate();
        return body as AdminPageTemplate;
    }

    async function deleteTemplate(id: number): Promise<void> {
        const res = await fetch(`/api/admin/page-templates/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete page template.');
        }
        await revalidate();
    }

    async function addDependency(templateId: number, data: {
        widgetTemplateId: number;
        placeholderUuid?: string | null;
    }): Promise<AdminPageTemplateDependency> {
        const res = await fetch(`/api/admin/page-templates/${templateId}/dependencies`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to add dependency.');
        await revalidate();
        return body as AdminPageTemplateDependency;
    }

    async function updateDependency(
        templateId: number,
        depId: number,
        placeholderUuid: string | null,
    ): Promise<AdminPageTemplateDependency> {
        const res = await fetch(`/api/admin/page-templates/${templateId}/dependencies/${depId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ placeholderUuid }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message ?? 'Failed to update dependency.');
        await revalidate();
        return body as AdminPageTemplateDependency;
    }

    async function removeDependency(templateId: number, depId: number): Promise<void> {
        const res = await fetch(
            `/api/admin/page-templates/${templateId}/dependencies/${depId}`,
            { method: 'DELETE' },
        );
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to remove dependency.');
        }
        await revalidate();
    }

    return {
        createTemplate,
        updateTemplate,
        deleteTemplate,
        addDependency,
        updateDependency,
        removeDependency,
    };
}
