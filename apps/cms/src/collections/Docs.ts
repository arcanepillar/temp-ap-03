import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Docs: CollectionConfig = {
  slug: 'docs',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'section', 'appSlug', 'order', 'status', 'updatedAt'],
    group: 'Content',
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    slugField(),
    {
      name: 'section',
      type: 'text',
      required: true,
    },
    {
      name: 'appSlug',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      index: true,
    },
    {
      name: 'order',
      type: 'number',
      defaultValue: 0,
      index: true,
    },
    {
      name: 'content',
      type: 'richText',
      required: true,
    },
    seoField,
    ...publishingFields,
  ],
}
