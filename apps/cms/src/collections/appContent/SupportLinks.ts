import { createAppContentCollection, orderField } from './shared'

export const SupportLinks = createAppContentCollection({
  slug: 'supportLinks',
  labels: {
    singular: 'Support Link',
    plural: 'Support Links',
  },
  defaultColumns: ['label', 'app', 'status', 'updatedAt'],
  fields: [
    {
      name: 'label',
      type: 'text',
      required: true,
    },
    {
      name: 'href',
      type: 'text',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
    },
    orderField,
  ],
})
