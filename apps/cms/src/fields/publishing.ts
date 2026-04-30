import type { Field } from 'payload'

export const publishingFields: Field[] = [
  {
    name: 'status',
    type: 'select',
    defaultValue: 'draft',
    index: true,
    options: [
      {
        label: 'Draft',
        value: 'draft',
      },
      {
        label: 'Published',
        value: 'published',
      },
    ],
    required: true,
  },
  {
    name: 'publishedAt',
    type: 'date',
    admin: {
      date: {
        pickerAppearance: 'dayAndTime',
      },
      position: 'sidebar',
    },
    index: true,
  },
]
