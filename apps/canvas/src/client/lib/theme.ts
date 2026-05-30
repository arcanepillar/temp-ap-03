/**
 * @module client/lib/theme
 * Canvas editor theme management — light/dark mode with localStorage persistence.
 *
 * Theme is stored under 'canvas:theme' in localStorage and applied as a `.dark`
 * class on <html>. This matches the shadcn/Tailwind dark mode convention so all
 * `dark:` variants in Tailwind also respond correctly.
 *
 * The inline script in index.html applies the theme synchronously before React
 * hydrates, preventing a flash of the wrong theme on load.
 */

export type Theme = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'canvas:theme';

/** Returns the effective resolved theme (light or dark) for a given preference. */
export function resolveTheme(pref: Theme): 'light' | 'dark' {
    if (pref === 'system') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return pref;
}

/** Reads the stored theme preference, defaulting to 'light'. */
export function getStoredTheme(): Theme {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'dark' || stored === 'light' || stored === 'system') return stored;
    } catch {
        // localStorage may be unavailable in strict iframes.
    }
    return 'light';
}

/** Persists a theme preference and applies it to <html> immediately. */
export function setTheme(theme: Theme): void {
    try {
        localStorage.setItem(STORAGE_KEY, theme);
    } catch {
        // Ignore write failures.
    }
    applyTheme(theme);
}

/** Applies a theme preference to <html> without persisting it. */
export function applyTheme(theme: Theme): void {
    const resolved = resolveTheme(theme);
    if (resolved === 'dark') {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}

/**
 * Returns the inline script content to inject into index.html <head>.
 * Runs synchronously before React renders so there is no flash of the wrong theme.
 */
export function getThemeInitScript(): string {
    return `(function(){try{var t=localStorage.getItem('canvas:theme');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme:dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
}
