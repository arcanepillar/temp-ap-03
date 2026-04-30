import { createAppContentCollection } from './shared'

export const FeatureFlags = createAppContentCollection({
  slug: 'featureFlags',
  labels: {
    singular: 'Feature Flag',
    plural: 'Feature Flags',
  },
  defaultColumns: ['key', 'app', 'enabled', 'status', 'updatedAt'],
  fields: [
    {
      name: 'key',
      type: 'text',
      index: true,
      required: true,
    },
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'description',
      type: 'textarea',
    },
  ],
})
