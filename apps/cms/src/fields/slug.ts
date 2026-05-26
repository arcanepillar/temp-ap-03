/**
 * @module fields/slug
 *
 * URL-safe slug field factory used across all content collections.
 *
 * The slug auto-derives from another field (default: `title`) when the editor
 * leaves it blank, but an explicit value always takes precedence. This lets
 * editors override the auto-generated slug when the title would produce an
 * undesirable URL (e.g. very long titles, special characters).
 *
 * Slugs are unique per collection — Payload enforces uniqueness at the DB level.
 * Once published, a slug should never be changed because it forms part of the
 * public URL; changing it without a redirect breaks inbound links.
 */
import type { Field, FieldHook } from 'payload'

/**
 * Normalises an arbitrary string into a URL-safe slug:
 * lowercase, trimmed, non-alphanumeric runs replaced by hyphens, no leading/trailing hyphens.
 */
const formatSlug = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/**
 * Returns a Payload `beforeValidate` FieldHook that auto-populates the slug from
 * `sourceField` when the slug has not been explicitly set by the editor.
 *
 * Priority: explicit slug value > sourceField value > existing value (no-op).
 */
const createSlugHook =
  (sourceField: string): FieldHook =>
  ({ siblingData, value }) => {
    // If the editor provided an explicit non-empty slug, format and use it.
    if (typeof value === 'string' && value.trim()) {
      return formatSlug(value)
    }

    // No explicit slug — derive from the source field (typically title or name).
    const sourceValue = siblingData?.[sourceField]

    if (typeof sourceValue === 'string') {
      return formatSlug(sourceValue)
    }

    // Leave the existing value unchanged (e.g. on update with no source field change).
    return value
  }

/**
 * Creates a slug field configuration for a Payload collection.
 *
 * @param sourceField - The sibling field to derive the slug from when not explicitly set.
 *                      Defaults to `'title'`.
 */
export const slugField = (sourceField = 'title'): Field => ({
  name: 'slug',
  type: 'text',
  admin: {
    position: 'sidebar',
  },
  hooks: {
    beforeValidate: [createSlugHook(sourceField)],
  },
  // Indexed for fast slug-based lookups (used in every `findBySlug` content-client call).
  index: true,
  required: true,
  unique: true,
})
