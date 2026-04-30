import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { contentBlocks } from '../blocks/contentBlocks'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Pages: CollectionConfig = {
  slug: 'pages',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'pageType', 'status', 'updatedAt'],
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
      name: 'pageType',
      type: 'select',
      defaultValue: 'marketing',
      options: [
        {
          label: 'Home',
          value: 'home',
        },
        {
          label: 'Marketing',
          value: 'marketing',
        },
        {
          label: 'Product',
          value: 'product',
        },
        {
          label: 'Legal',
          value: 'legal',
        },
        {
          label: 'Support',
          value: 'support',
        },
      ],
      required: true,
    },
    {
      name: 'content',
      type: 'blocks',
      blocks: contentBlocks,
      required: true,
    },
    seoField,
    ...publishingFields,
  ],
}
