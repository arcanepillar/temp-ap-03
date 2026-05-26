'use client';

import { useRef, useState } from 'react';
import { Upload, FileJson, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { TemplateSelector } from '@/src/client/components/page-duplicator/template-selector';
import { EntitySelector } from '@/src/client/components/page-duplicator/entity-selector';
import { useAppShell } from '@/context/app-shell';
import { TEMPLATE_CONFIG } from '@/types';
import type { Region } from '@/types';

interface ParsedLayout {
    templateFile: string | null;
    entityId: string | null;
    channelId: number;
    regions: Region[];
    regionCount: number;
    exportedAt: string | null;
}

function parseLayoutFile(raw: string): ParsedLayout {
    const parsed = JSON.parse(raw);

    // Support both the full export envelope and a bare Region[] array.
    const regions: Region[] = Array.isArray(parsed) ? parsed : (parsed.regions ?? []);
    if (!Array.isArray(regions) || regions.length === 0) {
        throw new Error('File does not contain a valid regions array.');
    }

    return {
        templateFile: parsed.templateFile ?? null,
        entityId: parsed.entityId ?? null,
        channelId: typeof parsed.channelId === 'number' ? parsed.channelId : 1,
        regions,
        regionCount: regions.length,
        exportedAt: parsed.exportedAt ?? null,
    };
}

/**
 * Accepts a layout JSON file (from the Export panel or a manual edit) and
 * publishes it to a user-selected destination page. The template and entity
 * selectors are pre-populated from the file's metadata but remain editable.
 */
export function ImportPanel() {
    const { channelId } = useAppShell();
    const fileRef = useRef<HTMLInputElement>(null);

    const [parsed, setParsed]           = useState<ParsedLayout | null>(null);
    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [entityId, setEntityId]       = useState<string | null>(null);
    const [importing, setImporting]     = useState(false);

    function handleTemplateChange(v: string) {
        setTemplateFile(v);
        setEntityId(null);
    }

    function handleFile(file: File) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const layout = parseLayoutFile(e.target?.result as string);
                setParsed(layout);
                // Pre-populate selectors from file metadata.
                setTemplateFile(layout.templateFile);
                setEntityId(layout.entityId);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not parse file.');
            }
        };
        reader.readAsText(file);
    }

    function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (file) handleFile(file);
        // Reset so the same file can be re-selected after clearing.
        e.target.value = '';
    }

    function handleDrop(e: React.DragEvent<HTMLDivElement>) {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file?.type === 'application/json' || file?.name.endsWith('.json')) {
            handleFile(file);
        } else {
            toast.error('Please drop a .json file.');
        }
    }

    function clearFile() {
        setParsed(null);
        setTemplateFile(null);
        setEntityId(null);
    }

    const needsEntity  = templateFile ? (TEMPLATE_CONFIG[templateFile]?.entityType !== null) : false;
    const canImport    = parsed !== null && templateFile !== null && (!needsEntity || entityId !== null);

    async function handleImport() {
        if (!parsed || !templateFile) return;
        setImporting(true);

        try {
            const res = await fetch('/api/layouts/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    channelId,
                    templateFile,
                    entityId: entityId ?? undefined,
                    regions: parsed.regions,
                }),
            });

            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.message ?? `Server error ${res.status}`);
            }

            toast.success('Layout imported successfully.');
            clearFile();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Import failed.');
        } finally {
            setImporting(false);
        }
    }

    return (
        <section className="rounded-xl border border-border p-5">
            <h3 className="mb-4 text-sm font-semibold">Import layout</h3>

            {!parsed ? (
                <div
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                    onClick={() => fileRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
                >
                    <Upload className="size-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                        Drop a layout JSON file or <span className="text-foreground underline">browse</span>
                    </p>
                    <input
                        ref={fileRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={handleInputChange}
                    />
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {/* File summary */}
                    <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                        <div className="flex items-center gap-2">
                            <FileJson className="size-4 shrink-0 text-muted-foreground" />
                            <div>
                                <p className="text-xs font-medium">
                                    {parsed.regionCount} region{parsed.regionCount !== 1 ? 's' : ''}
                                </p>
                                {parsed.exportedAt && (
                                    <p className="text-[10px] text-muted-foreground">
                                        Exported {new Date(parsed.exportedAt).toLocaleDateString()}
                                    </p>
                                )}
                            </div>
                        </div>
                        <Button variant="ghost" size="sm" onClick={clearFile} aria-label="Remove file">
                            <X className="size-4" />
                        </Button>
                    </div>

                    {/* Destination selectors */}
                    <TemplateSelector value={templateFile} onChange={handleTemplateChange} id="import-template" />
                    <EntitySelector
                        templateFile={templateFile}
                        channelId={channelId}
                        value={entityId}
                        onChange={setEntityId}
                        label="Destination page"
                    />

                    <Button
                        onClick={handleImport}
                        disabled={!canImport || importing}
                        className="w-full"
                    >
                        {importing
                            ? <Loader2 className="size-4 animate-spin" />
                            : <Upload className="size-4" />
                        }
                        {importing ? 'Importing…' : 'Import to page'}
                    </Button>
                </div>
            )}
        </section>
    );
}
