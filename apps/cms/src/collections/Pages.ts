/**
 * @module collections/Pages
 *
 * General-purpose CMS pages rendered on the website.
 *
 * Pages are rendered at `/{slug}` on the website (catch-all route). The website
 * guards against slug collisions with its own first-party routes (apps, blog,
 * docs, guides) via a `reservedPageSlugs` set in `sitemap.ts`.
 *
 * The `pageType` field allows both the website and editors to distinguish the
 * intended purpose of a page without hard-coding assumptions into the slug.
 * The `'home'` type is special: the website's homepage (`/`) prefers a page with
 * `pageType: 'home'` over a slug-based lookup, falling back to `findBySlug('home')`
 * if none exists.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { contentBlocks } from '../blocks/contentBlocks'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Pages: CollectionConfig = {
  slug: 'pages',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'pageType', 'status', 'updatedAt'],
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
      // Classifies the page's purpose so the website can apply context-appropriate
      // templates and the sitemap can assign appropriate priorities.
      // 'home' is a reserved type — the website's root page queries by this type first.
      name: 'pageType',
      type: 'select',
      defaultValue: 'marketing',
      options: [
        {
          label: 'Home',
          value: 'home',
        },
        {
          label: 'Marketing',
          value: 'marketing',
        },
        {
          label: 'Product',
          value: 'product',
        },
        {
          label: 'Legal',
          value: 'legal',
        },
        {
          label: 'Support',
          value: 'support',
        },
      ],
      required: true,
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
