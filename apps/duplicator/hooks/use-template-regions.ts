import useSWR from 'swr';

interface BCRegion {
    name: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Loads the region names defined by a template file. Used to scaffold empty region
 * shells in the destination panel when a page has no widget content yet.
 */
export function useTemplateRegions(templateFile: string | null) {
    const url = templateFile
        ? `/api/bc/regions?template_file=${encodeURIComponent(templateFile)}`
        : null;
    return useSWR<{ data: BCRegion[] }>(url, fetcher);
}
