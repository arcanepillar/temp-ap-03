/**
 * @module collections/appContent/shared
 *
 * Shared building blocks for all app-content collections.
 *
 * Every app-content collection (Banners, FAQs, Changelog, etc.) follows an
 * identical access pattern and always belongs to a specific `app` document.
 * `createAppContentCollection` encodes that invariant so individual collection
 * files only need to declare their unique fields.
 *
 * Shared field definitions (`appField`, `orderField`, `priorityField`) are
 * exported so collection files can include them alongside their custom fields
 * without duplicating the field configuration.
 */
import type { CollectionConfig, Field } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../../access/authenticated'
import { publishingFields } from '../../fields/publishing'

type AppContentCollectionArgs = {
  defaultColumns: string[]
  fields: Field[]
  labels: CollectionConfig['labels']
  slug: string
}

/**
 * Required relationship field linking every app-content document to its parent app.
 *
 * Indexed for fast lookups — the `/app-content/[appSlug]` API filters every
 * sub-collection query by this field.
 */
export const appField: Field = {
  name: 'app',
  type: 'relationship',
  admin: {
    position: 'sidebar',
  },
  index: true,
  relationTo: 'apps',
  required: true,
}

/**
 * Ascending sort field for collections whose items have a meaningful display sequence
 * (e.g. onboarding steps, FAQs, support links). Lower numbers appear first.
 */
export const orderField: Field = {
  name: 'order',
  type: 'number',
  defaultValue: 0,
  index: true,
}

/**
 * Descending sort field for collections where higher-importance items should
 * appear first (e.g. banners, promotions, announcements). Higher numbers appear first.
 */
export const priorityField: Field = {
  name: 'priority',
  type: 'number',
  defaultValue: 0,
  index: true,
}

/**
 * Factory function that produces a Payload CollectionConfig for an app-content
 * collection.
 *
 * Enforces the shared invariants:
 * - Write access requires authentication; reads are `publishedOrAuthenticated`.
 * - The `app` relationship field is always the first field so it is prominent
 *   in the admin UI and available at the top of every query result.
 * - All collections are grouped under "App Content" in the admin sidebar.
 * - The first `defaultColumns` entry doubles as the admin `useAsTitle` value.
 */
export const createAppContentCollection = ({
  defaultColumns,
  fields,
  labels,
  slug,
}: AppContentCollectionArgs): CollectionConfig => ({
  slug,
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns,
    group: 'App Content',
    useAsTitle: defaultColumns[0] ?? 'title',
  },
  labels,
  // appField always comes first; publishingFields always come last.
  fields: [appField, ...fields, ...publishingFields],
})
