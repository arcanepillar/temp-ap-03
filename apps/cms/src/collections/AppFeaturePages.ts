import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { contentBlocks } from '../blocks/contentBlocks'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const AppFeaturePages: CollectionConfig = {
  slug: 'appFeaturePages',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'app', 'slug', 'featureCategory', 'status', 'updatedAt'],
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
      name: 'app',
      type: 'relationship',
      admin: {
        position: 'sidebar',
      },
      index: true,
      relationTo: 'apps',
      required: true,
    },
    {
      name: 'summary',
      type: 'textarea',
    },
    {
      name: 'coverImage',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'featureCategory',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      index: true,
    },
    {
      name: 'order',
      type: 'number',
      admin: {
        position: 'sidebar',
      },
      defaultValue: 0,
      index: true,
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
