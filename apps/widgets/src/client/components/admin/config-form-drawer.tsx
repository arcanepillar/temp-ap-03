'use client';

/**
 * Drawer for creating and editing WidgetConfig presets.
 *
 * configJson is edited via the visual WidgetConfigEditor when the template has a schema,
 * giving admins type-appropriate controls (toggles, color pickers, sliders, etc.) for each
 * field. A "Show JSON" toggle is available for power-user overrides or debugging.
 *
 * styleJson remains a raw JSON textarea — it's an advanced field not tied to the BC schema.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { WidgetConfigEditor, flattenBcSchema } from '@/src/client/components/shared/widget-config-editor';
import type { WidgetConfig } from '@/lib/generated/prisma/client';

interface Props {
    open: boolean;
    onClose: () => void;
    config?: WidgetConfig | null;
    /** BC widget schema (WidgetTemplate.schema) for rendering visual field editors. */
    templateSchema?: unknown;
    onSave: (data: object) => Promise<void>;
}

export function ConfigFormDrawer({ open, onClose, config, templateSchema, onSave }: Props) {
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [previewImageUrl, setPreviewImageUrl] = useState('');
    // configValues: parsed object kept in sync with the visual editor.
    const [configValues, setConfigValues] = useState<Record<string, unknown>>({});
    // configJson: raw JSON string shown when the user opens the JSON escape hatch.
    const [configJson, setConfigJson] = useState('{}');
    const [styleJson, setStyleJson] = useState('{}');
    const [isActive, setIsActive] = useState(true);
    const [showJson, setShowJson] = useState(false);
    const [configError, setConfigError] = useState('');
    const [styleError, setStyleError] = useState('');
    const [saving, setSaving] = useState(false);

    const schema = flattenBcSchema(templateSchema);

    // Sync state from props when config or open changes.
    const [prevConfig, setPrevConfig] = useState(config);
    const [prevOpen, setPrevOpen] = useState(open);
    if (prevConfig !== config || prevOpen !== open) {
        setPrevConfig(config);
        setPrevOpen(open);
        if (config) {
            setName(config.name);
            setDescription(config.description ?? '');
            setPreviewImageUrl(config.previewImageUrl ?? '');
            const parsed = (config.configJson && typeof config.configJson === 'object' && !Array.isArray(config.configJson))
                ? config.configJson as Record<string, unknown>
                : {};
            setConfigValues(parsed);
            setConfigJson(JSON.stringify(config.configJson, null, 2));
            setStyleJson(config.styleJson ? JSON.stringify(config.styleJson, null, 2) : '{}');
            setIsActive(config.isActive);
        } else {
            setName(''); setDescription(''); setPreviewImageUrl('');
            setConfigValues({}); setConfigJson('{}'); setStyleJson('{}'); setIsActive(true);
        }
        setConfigError(''); setStyleError(''); setShowJson(false);
    }

    /** Switches from visual editor to JSON: serialise current configValues into the textarea. */
    const handleToggleJson = (show: boolean) => {
        if (show) {
            setConfigJson(JSON.stringify(configValues, null, 2));
        } else {
            // Parse the textarea back into configValues when switching back to visual.
            try {
                const parsed = JSON.parse(configJson);
                if (typeof parsed === 'object' && !Array.isArray(parsed)) {
                    setConfigValues(parsed);
                    setConfigError('');
                } else {
                    setConfigError('Config must be a JSON object.');
                    return;
                }
            } catch {
                setConfigError('Invalid JSON — fix it before switching to the visual editor.');
                return;
            }
        }
        setShowJson(show);
    };

    const handleSave = async () => {
        let parsedConfig: object;
        if (showJson) {
            // Validate the raw JSON textarea.
            try {
                parsedConfig = JSON.parse(configJson);
            } catch {
                setConfigError('Invalid JSON'); return;
            }
        } else {
            parsedConfig = configValues;
        }

        let parsedStyle: object | null = null;
        try {
            const trimmed = styleJson.trim();
            parsedStyle = trimmed && trimmed !== '{}' ? JSON.parse(trimmed) : null;
        } catch {
            setStyleError('Invalid JSON'); return;
        }

        setConfigError(''); setStyleError('');
        setSaving(true);
        try {
            await onSave({
                name, description: description || null,
                previewImageUrl: previewImageUrl || null,
                configJson: parsedConfig, styleJson: parsedStyle, isActive,
            });
            toast.success(config ? 'Config updated.' : 'Config created.');
            onClose();
        } catch {
            toast.error('Failed to save config.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
            <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-lg">
                <SheetHeader className="px-6 pt-6 pb-4">
                    <SheetTitle>{config ? 'Edit Config' : 'New Config'}</SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-4 px-6 pb-6">
                    <div className="grid gap-1.5">
                        <Label htmlFor="c-name">Name</Label>
                        <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="c-desc">Description</Label>
                        <Input id="c-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="c-preview">Preview Image URL</Label>
                        <Input id="c-preview" value={previewImageUrl} onChange={(e) => setPreviewImageUrl(e.target.value)} />
                    </div>
                    <div className="flex items-center gap-3">
                        <Switch id="c-active" checked={isActive} onCheckedChange={setIsActive} />
                        <Label htmlFor="c-active">Active</Label>
                    </div>

                    {/* ── Config values ── */}
                    <div className="grid gap-2">
                        <div className="flex items-center justify-between">
                            <Label>Config values</Label>
                            {/* JSON escape hatch — always available so admins can paste full configs. */}
                            <button
                                type="button"
                                onClick={() => handleToggleJson(!showJson)}
                                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                            >
                                {showJson ? 'Visual editor' : 'Edit JSON'}
                            </button>
                        </div>

                        {showJson ? (
                            <>
                                <Textarea
                                    id="c-config"
                                    value={configJson}
                                    onChange={(e) => { setConfigJson(e.target.value); setConfigError(''); }}
                                    rows={10}
                                    className="font-mono text-xs"
                                />
                                {configError && <p className="text-xs text-destructive">{configError}</p>}
                            </>
                        ) : schema.length > 0 ? (
                            <>
                                <WidgetConfigEditor
                                    schema={schema}
                                    values={configValues}
                                    onChange={setConfigValues}
                                />
                                {configError && <p className="text-xs text-destructive">{configError}</p>}
                            </>
                        ) : (
                            // No schema yet (template hasn't had one added) — show JSON textarea.
                            <>
                                <p className="text-xs text-muted-foreground">
                                    Add a schema to this widget template to enable the visual editor.
                                </p>
                                <Textarea
                                    id="c-config"
                                    value={configJson}
                                    onChange={(e) => { setConfigJson(e.target.value); setConfigError(''); }}
                                    rows={8}
                                    className="font-mono text-xs"
                                />
                                {configError && <p className="text-xs text-destructive">{configError}</p>}
                            </>
                        )}
                    </div>

                    <div className="grid gap-1.5">
                        <Label htmlFor="c-style">Style JSON <span className="text-muted-foreground">(optional)</span></Label>
                        <Textarea
                            id="c-style"
                            value={styleJson}
                            onChange={(e) => setStyleJson(e.target.value)}
                            rows={6}
                            className="font-mono text-xs"
                        />
                        {styleError && <p className="text-xs text-destructive">{styleError}</p>}
                    </div>
                </div>
                <SheetFooter className="px-6 pb-6">
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button onClick={handleSave} disabled={saving || !name.trim()}>
                        {saving ? 'Saving…' : 'Save'}
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
