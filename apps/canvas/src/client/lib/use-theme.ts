/**
 * @module client/lib/use-theme
 * React hook for reading and updating the Canvas editor theme.
 *
 * Wraps the theme utilities in lib/theme.ts with React state so components
 * re-render when the theme changes. Uses a custom storage event so multiple
 * tabs stay in sync automatically.
 */
import { useCallback, useEffect, useState } from 'react';
import { type Theme, getStoredTheme, setTheme } from './theme';

export function useTheme(): { theme: Theme; setTheme: (t: Theme) => void } {
    const [theme, setThemeState] = useState<Theme>(getStoredTheme);

    const updateTheme = useCallback((t: Theme) => {
        setTheme(t);
        setThemeState(t);
    }, []);

    // Sync across tabs when localStorage changes.
    useEffect(() => {
        function onStorage(e: StorageEvent) {
            if (e.key === 'canvas:theme') {
                const t = (e.newValue ?? 'light') as Theme;
                setThemeState(t);
                setTheme(t);
            }
        }
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    // Re-apply on mount to catch any discrepancy between SSR and hydration.
    useEffect(() => {
        setTheme(theme);
    }, [theme]);

    return { theme, setTheme: updateTheme };
}
