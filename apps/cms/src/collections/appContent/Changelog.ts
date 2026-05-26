/**
 * @module collections/appContent/Changelog
 *
 * Release notes / changelog entries shown inside a BigCommerce embedded app.
 *
 * Each entry represents a single release or notable change for the app. The
 * `version` field is optional free-text (no semver enforcement) to accommodate
 * apps that use date-based or milestone versioning.
 *
 * The `slug` field enables deep-linking to individual changelog entries if a
 * future UI surface needs it. The `/app-content/[appSlug]` API route sorts
 * changelog entries by `-publishedAt` so the most recent entry appears first.
 */
import { slugField } from '../../fields/slug'
import { createAppContentCollection } from './shared'

export const Changelog = createAppContentCollection({
  slug: 'changelog',
  labels: {
    singular: 'Changelog Entry',
    plural: 'Changelog',
  },
  defaultColumns: ['title', 'app', 'version', 'status', 'publishedAt'],
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    // Slug enables deep-linking to a specific entry if the app UI needs it.
    slugField(),
    {
      // Optional semver or date-based label (e.g. "v2.1.0", "May 2025").
      name: 'version',
      type: 'text',
    },
    {
      // Short plain-text teaser shown in the changelog list before expanding.
      name: 'summary',
      type: 'textarea',
    },
    {
      // Full rich-text body; optional so summary-only entries are allowed.
      name: 'content',
      type: 'richText',
    },
  ],
})
