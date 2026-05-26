/**
 * @module collections/AppFeaturePages
 *
 * Long-form feature documentation pages for individual app capabilities.
 *
 * Each document belongs to a specific `app` (relationship) and is surfaced on the
 * website at `/apps/[appSlug]/features/[featureSlug]`. Editors can group related
 * pages using `featureCategory` and control display order with the `order` field.
 *
 * Block-based content (`contentBlocks`) allows editors to mix rich text, CTAs, and
 * feature lists without requiring developer changes for each page layout.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { contentBlocks } from '../blocks/contentBlocks'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const AppFeaturePages: CollectionConfig = {
  slug: 'appFeaturePages',
  access: {
    create: authenticated,
    delete: authenticated,
    // Unauthenticated requests see only published pages; admins see all states.
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'app', 'slug', 'featureCategory', 'status', 'updatedAt'],
    group: 'Content',
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    // Slug auto-derives from title via the beforeValidate hook; indexed for fast lookups.
    slugField(),
    {
      name: 'app',
      type: 'relationship',
      admin: {
        position: 'sidebar',
      },
      // Indexed because every read query filters by app ID.
      index: true,
      relationTo: 'apps',
      required: true,
    },
    {
      name: 'summary',
      type: 'textarea',
    },
    {
      name: 'coverImage',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'featureCategory',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      // Indexed to allow efficient filtering by category on the app detail page.
      index: true,
    },
    {
      name: 'order',
      type: 'number',
      admin: {
        position: 'sidebar',
      },
      defaultValue: 0,
      index: true,
    },
    {
      name: 'content',
      type: 'blocks',
      blocks: contentBlocks,
      required: true,
    },
    seoField,
    ...publishingFields,
  ],
}
