/**
 * @module use-template-regions
 *
 * SWR hook that fetches the named regions defined by a BigCommerce template file.
 * Used by the placement form to populate the region dropdown — regions are unique
 * to each template file (e.g. "pages/product" has different regions than "pages/home"),
 * so this must re-fetch whenever the selected page template changes.
 */
import useSWR from 'swr';

/** Minimal region shape returned by the BC Content API regions endpoint. */
interface BCRegion {
    name: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Loads the region names defined by a template file. Used to scaffold empty region
 * shells in the destination panel when a page has no widget content yet.
 *
 * Returns a null key (SWR idle) when `templateFile` is null so the hook
 * can be mounted unconditionally before the user picks a template.
 */
export function useTemplateRegions(templateFile: string | null) {
    const url = templateFile
        ? `/api/bc/regions?template_file=${encodeURIComponent(templateFile)}`
        : null;
    return useSWR<{ data: BCRegion[] }>(url, fetcher);
}
