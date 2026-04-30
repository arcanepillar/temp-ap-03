import { createAppContentCollection, orderField } from './shared'

export const FAQs = createAppContentCollection({
  slug: 'faqs',
  labels: {
    singular: 'FAQ',
    plural: 'FAQs',
  },
  defaultColumns: ['question', 'app', 'category', 'status', 'updatedAt'],
  fields: [
    {
      name: 'question',
      type: 'text',
      required: true,
    },
    {
      name: 'answer',
      type: 'richText',
      required: true,
    },
    {
      name: 'category',
      type: 'text',
    },
    orderField,
  ],
})
