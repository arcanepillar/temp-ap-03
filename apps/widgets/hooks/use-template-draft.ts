'use client';

import { useEffect, useRef, useState } from 'react';

interface DraftEnvelope<T> {
    savedAt: string;
    value: T;
}

interface UseTemplateDraftOptions<T> {
    draftKey: string;
    value: T;
    isDirty: boolean;
    onRestore: (value: T) => void;
}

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

    const clearDraft = () => {
        if (typeof window === 'undefined') return;
        window.localStorage.removeItem(draftKey);
        setRestoredAt(null);
    };

    return { clearDraft, restoredAt };
}
