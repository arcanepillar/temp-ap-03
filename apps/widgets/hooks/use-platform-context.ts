import useSWR from 'swr';
import type { PlatformContext } from '@/lib/platform';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export function usePlatformContext() {
    return useSWR<PlatformContext>('/api/platform/context', fetcher, {
        revalidateOnFocus: false,
    });
}
