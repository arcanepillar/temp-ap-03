/**
 * @module collections/Categories
 *
 * Blog post categories used for high-level content grouping on the website.
 *
 * Categories are intentionally simple: name, slug, and an optional description.
 * There is no publish/draft lifecycle — a category is either present or deleted.
 * `publicRead` is used because the list of categories must be visible to
 * unauthenticated visitors on the website's blog index.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publicRead } from '../access/authenticated'
import { slugField } from '../fields/slug'

export const Categories: CollectionConfig = {
  slug: 'categories',
  access: {
    create: authenticated,
    delete: authenticated,
    // Categories are always public — no draft state.
    read: publicRead,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['name', 'slug', 'updatedAt'],
    group: 'Taxonomy',
    useAsTitle: 'name',
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    slugField('name'),
    {
      name: 'description',
      type: 'textarea',
    },
  ],
}
