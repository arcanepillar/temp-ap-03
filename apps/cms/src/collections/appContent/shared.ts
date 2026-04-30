import type { CollectionConfig, Field } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../../access/authenticated'
import { publishingFields } from '../../fields/publishing'

type AppContentCollectionArgs = {
  defaultColumns: string[]
  fields: Field[]
  labels: CollectionConfig['labels']
  slug: string
}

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

export const orderField: Field = {
  name: 'order',
  type: 'number',
  defaultValue: 0,
  index: true,
}

export const priorityField: Field = {
  name: 'priority',
  type: 'number',
  defaultValue: 0,
  index: true,
}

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
  fields: [appField, ...fields, ...publishingFields],
})
