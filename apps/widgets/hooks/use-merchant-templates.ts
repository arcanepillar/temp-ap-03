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

type SaveMerchantTemplateData = {
    name: string;
    description?: string | null;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: object | null;
};

export function useMerchantTemplates() {
    const { channelId } = useAppShell();

    return useSWR<MerchantTemplate[]>(
        `/api/merchant/templates?channel_id=${channelId}`,
        fetcher,
    );
}

export function useMerchantTemplate(id: number | null) {
    const { channelId } = useAppShell();

    return useSWR<MerchantTemplateForEdit>(
        id ? `/api/merchant/templates/${id}?channel_id=${channelId}` : null,
        fetcher,
    );
}

export function useMerchantTemplateMutations() {
    const { mutate } = useSWRConfig();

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
            throw new Error(body.message ?? 'Failed to upload template.');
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
            throw new Error(body.message ?? 'Failed to update template.');
        }
        await revalidate();
        return res.json() as Promise<MerchantTemplate>;
    }

    async function deleteTemplate(id: number) {
        const res = await fetch(`/api/merchant/templates/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete template.');
        }
        await revalidate();
    }

    return { createTemplate, updateTemplate, deleteTemplate };
}
