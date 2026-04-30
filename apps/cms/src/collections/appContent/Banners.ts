import { createAppContentCollection, priorityField } from './shared'

export const Banners = createAppContentCollection({
  slug: 'banners',
  labels: {
    singular: 'Banner',
    plural: 'Banners',
  },
  defaultColumns: ['title', 'app', 'placement', 'status', 'updatedAt'],
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
    },
    {
      name: 'tone',
      type: 'select',
      defaultValue: 'info',
      options: ['info', 'success', 'warning', 'critical'],
      required: true,
    },
    {
      name: 'placement',
      type: 'text',
      defaultValue: 'dashboard',
      index: true,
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
    priorityField,
  ],
})
