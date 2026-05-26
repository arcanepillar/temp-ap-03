'use client';

/**
 * @module use-template-draft
 *
 * Manages an auto-save/restore draft cycle for the template editor backed by
 * localStorage. The draft is keyed by `draftKey` (usually `merchant-template-editor:{id}`)
 * and is:
 *   1. Restored on first mount via a microtask so it does not block the initial render.
 *   2. Written debounced (300ms) whenever `isDirty` is true and the value changes.
 *   3. Deleted when `isDirty` becomes false (i.e., after a successful save or discard).
 *   4. Guarded by `beforeunload` when `isDirty` is true to warn about unsaved changes.
 *
 * The `hydrated` ref prevents writing stale state back to localStorage during the
 * initial restore microtask window.
 */
import { useEffect, useRef, useState } from 'react';

/** Wrapper stored in localStorage. `savedAt` is the ISO timestamp of the last auto-save. */
interface DraftEnvelope<T> {
    savedAt: string;
    value: T;
}

interface UseTemplateDraftOptions<T> {
    /** localStorage key — must be unique per template instance. */
    draftKey: string;
    /** Current controlled value to persist. */
    value: T;
    /** When false the draft is cleared; when true it is written on change. */
    isDirty: boolean;
    /** Called with the restored draft value on first mount if a draft exists. */
    onRestore: (value: T) => void;
}

/**
 * Provides draft auto-save and restore for the template editor.
 *
 * @returns `clearDraft` – explicitly removes the draft (call after successful save)
 * @returns `restoredAt` – ISO timestamp of the restored draft, or null if none was found
 */
export function useTemplateDraft<T>({
    draftKey,
    value,
    isDirty,
    onRestore,
}: UseTemplateDraftOptions<T>) {
    const [restoredAt, setRestoredAt] = useState<string | null>(null);
    const hydrated = useRef(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const raw = window.localStorage.getItem(draftKey);
        if (raw) {
            try {
                const draft = JSON.parse(raw) as DraftEnvelope<T>;
                if (draft?.value && draft.savedAt) {
                    queueMicrotask(() => {
                        onRestore(draft.value);
                        setRestoredAt(draft.savedAt);
                        hydrated.current = true;
                    });
                    return;
                }
            } catch {
                window.localStorage.removeItem(draftKey);
            }
        }
        hydrated.current = true;
    }, [draftKey, onRestore]);

    useEffect(() => {
        if (typeof window === 'undefined' || !hydrated.current) return;

        if (!isDirty) {
            window.localStorage.removeItem(draftKey);
            return;
        }

        const timer = window.setTimeout(() => {
            const envelope: DraftEnvelope<T> = { savedAt: new Date().toISOString(), value };
            window.localStorage.setItem(draftKey, JSON.stringify(envelope));
        }, 300);

        return () => window.clearTimeout(timer);
    }, [draftKey, isDirty, value]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!isDirty) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [isDirty]);

    /**
     * Removes the draft from localStorage and resets `restoredAt`.
     * Should be called after a successful save so the restore banner
     * disappears and the next session starts clean.
     */
    const clearDraft = () => {
        if (typeof window === 'undefined') return;
        window.localStorage.removeItem(draftKey);
        setRestoredAt(null);
    };

    return { clearDraft, restoredAt };
}
