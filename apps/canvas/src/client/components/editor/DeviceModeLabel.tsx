/**
 * @module client/components/editor/DeviceModeLabel
 * Persistent canvas label showing the active device mode (Tablet / Mobile).
 *
 * Displayed as a fixed badge at the bottom-center of the GrapesJS canvas area.
 * Hidden on Desktop mode — it's the default, no label needed.
 * Uses --editor-* CSS variables to respect the active theme.
 */
import { useEffect, useState } from 'react';
import type { Editor as GrapesEditor } from 'grapesjs';
import { Monitor, Tablet, Smartphone } from 'lucide-react';

interface DeviceInfo {
    name: string;
    width: string;
}

const DEVICE_ICONS: Record<string, typeof Monitor> = {
    Desktop: Monitor,
    Tablet: Tablet,
    Mobile: Smartphone,
};

interface DeviceModeLabelProps {
    editor: GrapesEditor | null;
}

export function DeviceModeLabel({ editor }: DeviceModeLabelProps) {
    const [device, setDevice] = useState<DeviceInfo | null>(null);

    useEffect(() => {
        if (!editor) return;
        const ed = editor;

        function syncDevice() {
            const current = ed.getDevice();
            const deviceModel = ed.Devices.get(current);
            const name = deviceModel?.get('name') ?? current;
            const width = (deviceModel?.get('width') as string | undefined) ?? '';
            setDevice({ name: name as string, width });
        }

        syncDevice();
        ed.on('change:device', syncDevice);
        return () => { ed.off('change:device', syncDevice); };
    }, [editor]);

    if (!device || device.name === 'Desktop' || !device.width) return null;

    const Icon = DEVICE_ICONS[device.name] ?? Tablet;

    return (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2">
            <div
                className="flex items-center gap-2 rounded-full px-3 py-1.5 shadow-lg backdrop-blur-sm"
                style={{
                    border: '1px solid var(--editor-border)',
                    background: 'var(--editor-surface)',
                    color: 'var(--editor-text)',
                }}
            >
                <Icon className="h-3.5 w-3.5" style={{ color: 'var(--editor-accent)' }} />
                <span className="text-xs font-medium">{device.name}</span>
                <span className="text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>{device.width}</span>
            </div>
        </div>
    );
}
