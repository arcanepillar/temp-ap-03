import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { DuplicateRequest, DuplicateResponse } from '@/types';

/**
 * Posts duplication requests and revalidates the entitlement/history views that depend
 * on the server-side copy result.
 */
export function useDuplicate() {
    const { mutate } = useSWRConfig();
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const duplicate = async (payload: DuplicateRequest): Promise<DuplicateResponse | null> => {
        setIsLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/bc/duplicate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json() as DuplicateResponse & { error?: string };
            if (!res.ok) throw new Error(data.error ?? 'Duplication failed');

            // Successful copies can change free-plan usage and always append history rows.
            await mutate('/api/plan');
            await mutate('/api/history');

            return data;
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Duplication failed';
            setError(msg);
            return null;
        } finally {
            setIsLoading(false);
        }
    };

    return { duplicate, isLoading, error };
}
