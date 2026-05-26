/**
 * @module collections/Docs
 *
 * Reference documentation articles rendered on the website at `/docs/[slug]`.
 *
 * Docs are grouped into sections (free-form text) which the website uses to
 * render a grouped index at `/docs`. The `order` field controls sort position
 * within a section.
 *
 * `appSlug` is a plain text field (not a Payload relationship) so a doc can be
 * associated with a BigCommerce app by its slug without creating a circular
 * dependency between the `docs` and `apps` collections. The website filters
 * docs by `appSlug` when building app-scoped documentation pages.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Docs: CollectionConfig = {
  slug: 'docs',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'section', 'appSlug', 'order', 'status', 'updatedAt'],
    group: 'Content',
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    slugField(),
    {
      // Section heading used to group docs in the `/docs` index.
      name: 'section',
      type: 'text',
      required: true,
    },
    {
      // Plain-text app identifier — intentionally not a relationship so docs can
      // exist independently of the `apps` collection lifecycle.
      name: 'appSlug',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      index: true,
    },
    {
      // Sort position within the parent section (ascending).
      name: 'order',
      type: 'number',
      defaultValue: 0,
      index: true,
    },
    {
      name: 'content',
      type: 'richText',
      required: true,
    },
    seoField,
    ...publishingFields,
  ],
}
