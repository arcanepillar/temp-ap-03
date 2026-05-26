/**
 * @module collections/Apps
 *
 * Top-level registry of all Arcane & Pillar BigCommerce apps.
 *
 * An `App` document is the root anchor for all app-scoped content — feature pages,
 * banners, FAQs, changelogs, etc. all relate back to an `apps` document via their
 * `app` relationship field.
 *
 * The `slug` field (derived from `name`) is the stable identifier used in website
 * URLs (`/apps/[slug]`) and in the app-content API route
 * (`/app-content/[appSlug]`). Never change a slug after publish — it would break
 * all inbound links and cached API responses.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Apps: CollectionConfig = {
  slug: 'apps',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['name', 'slug', 'status', 'updatedAt'],
    group: 'Content',
    useAsTitle: 'name',
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    // Slug derives from the `name` field; changing this after publish breaks URLs.
    slugField('name'),
    {
      name: 'summary',
      type: 'textarea',
    },
    // External URL to the app's documentation site (may point to this website or elsewhere).
    {
      name: 'docsUrl',
      type: 'text',
    },
    // External URL to the app's support page or chat.
    {
      name: 'supportUrl',
      type: 'text',
    },
    seoField,
    ...publishingFields,
  ],
}
