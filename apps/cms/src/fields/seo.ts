/**
 * @module fields/seo
 *
 * Shared SEO metadata group spread into content collections that have a public
 * website URL (`Pages`, `Posts`, `Docs`, `Guides`, `Apps`, `AppFeaturePages`).
 *
 * All SEO fields are optional — the website falls back to the document's own
 * `title` / `summary` / `excerpt` fields when `seo.title` / `seo.description`
 * are blank. This means editors only need to fill in SEO fields when they want
 * to override the default values.
 *
 * `noIndex` instructs the website's `generateMetadata` to emit
 * `robots: { index: false, follow: false }` for staging/preview pages that
 * should not be crawled by search engines.
 */
import type { Field } from 'payload'

export const seoField: Field = {
  name: 'seo',
  type: 'group',
  fields: [
    {
      // Overrides the document title in <title> and Open Graph tags.
      // Falls back to the document's primary title field when blank.
      name: 'title',
      type: 'text',
    },
    {
      // Overrides the meta description. Falls back to summary/excerpt when blank.
      name: 'description',
      type: 'textarea',
    },
    {
      // Open Graph image used when the page is shared on social media.
      name: 'image',
      type: 'upload',
      relationTo: 'media',
    },
    {
      // When true, the website emits a noindex directive so the page is excluded
      // from search engine results (e.g. internal preview pages).
      name: 'noIndex',
      type: 'checkbox',
      defaultValue: false,
    },
  ],
}
