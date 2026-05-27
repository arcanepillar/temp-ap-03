import useSWR from 'swr';

interface BCRegion {
    name: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Loads the region names defined by a template file. Used to scaffold empty region
 * shells in the destination panel and to detect region mismatches during import.
 *
 * Pass `enabled=false` to defer the fetch until a template is actually selected —
 * avoids a spurious request on initial render.
 */
export function useTemplateRegions(templateFile: string | null, enabled = true) {
    return useSWR<{ data: BCRegion[] }>(
        enabled && templateFile
            ? `/api/bc/regions?template_file=${encodeURIComponent(templateFile)}`
            : null,
        fetcher,
        { revalidateOnFocus: false },
    );
}
