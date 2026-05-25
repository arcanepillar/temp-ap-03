'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { WidgetConfig } from '@/lib/generated/prisma/client';

interface Props {
    open: boolean;
    onClose: () => void;
    config?: WidgetConfig | null;
    onSave: (data: object) => Promise<void>;
}

export function ConfigFormDrawer({ open, onClose, config, onSave }: Props) {
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [previewImageUrl, setPreviewImageUrl] = useState('');
    const [configJson, setConfigJson] = useState('{}');
    const [styleJson, setStyleJson] = useState('{}');
    const [isActive, setIsActive] = useState(true);
    const [configError, setConfigError] = useState('');
    const [styleError, setStyleError] = useState('');
    const [saving, setSaving] = useState(false);

    const [prevConfig, setPrevConfig] = useState(config);
    const [prevOpen, setPrevOpen] = useState(open);
    if (prevConfig !== config || prevOpen !== open) {
        setPrevConfig(config);
        setPrevOpen(open);
        if (config) {
            setName(config.name);
            setDescription(config.description ?? '');
            setPreviewImageUrl(config.previewImageUrl ?? '');
            setConfigJson(JSON.stringify(config.configJson, null, 2));
            setStyleJson(config.styleJson ? JSON.stringify(config.styleJson, null, 2) : '{}');
            setIsActive(config.isActive);
        } else {
            setName(''); setDescription(''); setPreviewImageUrl('');
            setConfigJson('{}'); setStyleJson('{}'); setIsActive(true);
        }
        setConfigError(''); setStyleError('');
    }

    const handleSave = async () => {
        let parsedConfig: object, parsedStyle: object | null = null;
        try {
            parsedConfig = JSON.parse(configJson);
        } catch {
            setConfigError('Invalid JSON'); return;
        }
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
                    <div className="grid gap-1.5">
                        <Label htmlFor="c-config">Config JSON</Label>
                        <Textarea
                            id="c-config"
                            value={configJson}
                            onChange={(e) => setConfigJson(e.target.value)}
                            rows={8}
                            className="font-mono text-xs"
                        />
                        {configError && <p className="text-xs text-destructive">{configError}</p>}
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="c-style">Style JSON (optional)</Label>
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
                    <Button onClick={handleSave} disabled={saving}>
                        {saving ? 'Saving…' : 'Save'}
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
