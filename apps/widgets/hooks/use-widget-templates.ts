import useSWR, { useSWRConfig } from 'swr';
import { useAppShell } from '@/context/app-shell';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = async (url: string) => {
    const response = await fetch(url);
    const body = await response.json().catch(() => null);
    if (!response.ok) {
        throw new Error(body?.message ?? 'Failed to load widget templates.');
    }
    if (!Array.isArray(body)) {
        throw new Error('Widget template API returned an invalid response.');
    }
    return body as TemplateWithState[];
};

export type TemplateWithState = {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    thumbnailUrl: string | null;
    minTier: string;
    isActive: boolean;
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: unknown;
    version: number;
    versionNotes: string | null;
    compatibilityLevel: string;
    createdAt: string;
    updatedAt: string;
    configs: {
        id: number;
        name: string;
        description: string | null;
        previewImageUrl: string | null;
        configJson: unknown;
        styleJson: unknown;
        isActive: boolean;
    }[];
    locked: boolean;
    enabled: boolean;
    placementCount: number;
    storeVersion: number | null;
    updateAvailable: boolean;
    storeUpdateAttemptAt: string | null;
    storeUpdateError: string | null;
};

export function useWidgetTemplates() {
    const { channelId, channelReady } = useAppShell();

    // Suspend until the channel is confirmed — avoids a request to channel 1
    // when the merchant's plan covers a different channel.
    return useSWR<TemplateWithState[]>(
        channelReady ? `/api/widget-templates?channel_id=${channelId}` : null,
        fetcher,
    );
}

export function useWidgetTemplateMutations() {
    const { mutate } = useSWRConfig();
    const { channelId } = useAppShell();

    const revalidate = () => mutate(`/api/widget-templates?channel_id=${channelId}`);

    async function enableTemplate(templateId: number) {
        const res = await fetch(
            `/api/channels/${channelId}/templates/${templateId}/enable`,
            { method: 'POST' },
        );
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to enable template.');
        }
        await revalidate();
    }

    async function disableTemplate(templateId: number) {
        const res = await fetch(
            `/api/channels/${channelId}/templates/${templateId}/disable`,
            { method: 'POST' },
        );
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to disable template.');
        }
        await revalidate();
    }

    async function updateTemplate(templateId: number, createNewVersion: boolean, shouldRevalidate = true) {
        const res = await fetch(
            `/api/channels/${channelId}/templates/${templateId}/update`,
            {
                body: JSON.stringify({ createNewVersion }),
                headers: { 'Content-Type': 'application/json' },
                method: 'POST',
            },
        );
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to update template.');
        }
        if (shouldRevalidate) await revalidate();
    }

    async function updateOutdatedTemplates(templates: TemplateWithState[], createNewVersion: boolean) {
        const outdated = templates.filter(template => template.updateAvailable && !template.locked);
        const failures: Array<{ id: number; name: string; error: Error }> = [];

        for (const template of outdated) {
            try {
                await updateTemplate(template.id, createNewVersion, false);
            } catch (error) {
                failures.push({
                    id: template.id,
                    name: template.name,
                    error: error instanceof Error ? error : new Error('Failed to update template.'),
                });
            }
        }

        await revalidate();

        return {
            attempted: outdated.length,
            failed: failures.length,
            failures,
        };
    }

    return { enableTemplate, disableTemplate, updateTemplate, updateOutdatedTemplates };
}
