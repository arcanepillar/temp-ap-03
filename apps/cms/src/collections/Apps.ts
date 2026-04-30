import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Apps: CollectionConfig = {
  slug: 'apps',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['name', 'slug', 'status', 'updatedAt'],
    group: 'Content',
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
      name: 'summary',
      type: 'textarea',
    },
    {
      name: 'docsUrl',
      type: 'text',
    },
    {
      name: 'supportUrl',
      type: 'text',
    },
    seoField,
    ...publishingFields,
  ],
}
