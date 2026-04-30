import type { Field, FieldHook } from 'payload'

const formatSlug = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const createSlugHook =
  (sourceField: string): FieldHook =>
  ({ siblingData, value }) => {
    if (typeof value === 'string' && value.trim()) {
      return formatSlug(value)
    }

    const sourceValue = siblingData?.[sourceField]

    if (typeof sourceValue === 'string') {
      return formatSlug(sourceValue)
    }

    return value
  }

export const slugField = (sourceField = 'title'): Field => ({
  name: 'slug',
  type: 'text',
  admin: {
    position: 'sidebar',
  },
  hooks: {
    beforeValidate: [createSlugHook(sourceField)],
  },
  index: true,
  required: true,
  unique: true,
})
