'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { TemplateSelector } from '@/src/client/components/page-duplicator/template-selector';
import { EntitySelector } from '@/src/client/components/page-duplicator/entity-selector';
import { useAppShell } from '@/context/app-shell';
import { TEMPLATE_CONFIG } from '@/types';

/**
 * Fetches the current widget layout for a chosen page and triggers a JSON
 * file download. Uses a fetch-to-blob approach so the user stays on the page
 * instead of navigating to the API URL.
 */
export function ExportPanel() {
    const { channelId } = useAppShell();
    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [entityId, setEntityId] = useState<string | null>(null);
    const [downloading, setDownloading] = useState(false);

    const needsEntity = templateFile ? (TEMPLATE_CONFIG[templateFile]?.entityType !== null) : false;
    const canExport = templateFile !== null && (!needsEntity || entityId !== null);

    async function handleExport() {
        if (!templateFile) return;
        setDownloading(true);

        try {
            const params = new URLSearchParams({
                templateFile,
                channelId: String(channelId),
                ...(entityId ? { entityId } : {}),
            });

            const res = await fetch(`/api/layouts/export?${params}`);
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.message ?? `Server error ${res.status}`);
            }

            // Extract filename from Content-Disposition, falling back to a generic name.
            const disposition = res.headers.get('Content-Disposition') ?? '';
            const match = disposition.match(/filename="([^"]+)"/);
            const filename = match?.[1] ?? 'layout-export.json';

            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);

            toast.success(`Exported as ${filename}`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Export failed.');
        } finally {
            setDownloading(false);
        }
    }

    return (
        <section className="rounded-xl border border-border p-5">
            <h3 className="mb-4 text-sm font-semibold">Export layout</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <TemplateSelector value={templateFile} onChange={(v) => { setTemplateFile(v); setEntityId(null); }} />
                <EntitySelector
                    templateFile={templateFile}
                    channelId={channelId}
                    value={entityId}
                    onChange={setEntityId}
                />
                <Button
                    onClick={handleExport}
                    disabled={!canExport || downloading}
                    className="w-full sm:w-auto"
                >
                    {downloading
                        ? <Loader2 className="size-4 animate-spin" />
                        : <Download className="size-4" />
                    }
                    {downloading ? 'Exporting…' : 'Download JSON'}
                </Button>
            </div>
        </section>
    );
}
