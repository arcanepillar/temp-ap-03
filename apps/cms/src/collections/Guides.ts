/**
 * @module collections/Guides
 *
 * Step-by-step how-to guides rendered on the website at `/guides/[slug]`.
 *
 * Guides differ from `Docs` in intent: docs are reference material; guides are
 * task-oriented walkthroughs. The `difficulty` field lets the website display a
 * badge (beginner / intermediate / advanced) and filter the guide index.
 *
 * Like `Docs`, `appSlug` is a plain text field (not a relationship) to keep the
 * guides collection decoupled from the `apps` collection lifecycle.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Guides: CollectionConfig = {
  slug: 'guides',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'appSlug', 'difficulty', 'status', 'updatedAt'],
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
      // App the guide belongs to. Plain text so guide lifecycle is independent of apps.
      name: 'appSlug',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      index: true,
    },
    {
      // Drives the difficulty badge on the website and guides index filter.
      name: 'difficulty',
      type: 'select',
      defaultValue: 'beginner',
      options: [
        {
          label: 'Beginner',
          value: 'beginner',
        },
        {
          label: 'Intermediate',
          value: 'intermediate',
        },
        {
          label: 'Advanced',
          value: 'advanced',
        },
      ],
      required: true,
    },
    {
      // Free-text estimate (e.g. "5 minutes") displayed as a hint on the guide page.
      name: 'estimatedTime',
      type: 'text',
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
