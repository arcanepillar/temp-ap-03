import { createAppContentCollection, priorityField } from './shared'

export const Promotions = createAppContentCollection({
  slug: 'promotions',
  labels: {
    singular: 'Promotion',
    plural: 'Promotions',
  },
  defaultColumns: ['title', 'app', 'status', 'publishedAt', 'updatedAt'],
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      required: true,
    },
    {
      name: 'ctaLabel',
      type: 'text',
    },
    {
      name: 'href',
      type: 'text',
    },
    {
      name: 'startsAt',
      type: 'date',
    },
    {
      name: 'endsAt',
      type: 'date',
    },
    priorityField,
  ],
})
