/**
 * @module client/components/ThemeToggle
 * Compact light/dark/system theme toggle for the Canvas editor UI.
 *
 * Renders a three-option button group (Light / System / Dark) that persists
 * the preference to localStorage and applies it to <html> immediately.
 * Placed in the toolbar or settings header so merchants can switch at any time.
 */
import { Monitor, Moon, Sun } from 'lucide-react';
import { type Theme } from '../lib/theme';
import { useTheme } from '../lib/use-theme';

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', Icon: Sun },
    { value: 'system', label: 'System', Icon: Monitor },
    { value: 'dark', label: 'Dark', Icon: Moon },
];

interface ThemeToggleProps {
    /** When true, shows text labels beside the icons. Default: icons only. */
    showLabels?: boolean;
}

export function ThemeToggle({ showLabels = false }: ThemeToggleProps) {
    const { theme, setTheme } = useTheme();

    return (
        <div
            className="flex overflow-hidden rounded-md"
            style={{ border: '1px solid var(--editor-border)' }}
            role="group"
            aria-label="Color theme"
        >
            {OPTIONS.map(({ value, label, Icon }) => {
                const isActive = theme === value;
                return (
                    <button
                        key={value}
                        type="button"
                        onClick={() => setTheme(value)}
                        title={label}
                        aria-pressed={isActive}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs transition"
                        style={isActive ? {
                            background: 'var(--editor-accent)',
                            color: '#fff',
                        } : {
                            background: 'var(--editor-surface-raised)',
                            color: 'var(--editor-text-muted)',
                            borderLeft: '1px solid var(--editor-border)',
                        }}
                    >
                        <Icon size={13} />
                        {showLabels && <span>{label}</span>}
                    </button>
                );
            })}
        </div>
    );
}
