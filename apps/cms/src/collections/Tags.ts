/**
 * @module collections/Tags
 *
 * Flat tag vocabulary used for fine-grained content labelling on blog posts.
 *
 * Tags are simpler than categories — no description, no hierarchy. Like
 * `Categories`, they have no draft lifecycle and are always publicly readable.
 * The slug derives from the tag name and is used if the website ever builds
 * tag-filtered listing pages.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publicRead } from '../access/authenticated'
import { slugField } from '../fields/slug'

export const Tags: CollectionConfig = {
  slug: 'tags',
  access: {
    create: authenticated,
    delete: authenticated,
    // Tags are always public — no draft state.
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
  ],
}
