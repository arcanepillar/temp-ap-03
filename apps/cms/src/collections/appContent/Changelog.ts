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
    slugField(),
    {
      name: 'version',
      type: 'text',
    },
    {
      name: 'summary',
      type: 'textarea',
    },
    {
      name: 'content',
      type: 'richText',
    },
  ],
})
