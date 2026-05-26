/**
 * @module collections/Posts
 *
 * Blog posts rendered on the website at `/blog/[slug]`.
 *
 * The `excerpt` field is used for post cards in the blog index and homepage
 * previews. The full `content` (Lexical rich text) is rendered only on the
 * individual post page.
 *
 * `author`, `category`, and `tags` are all optional relationships — posts do
 * not require taxonomy metadata to be published. The website does not currently
 * render filtered taxonomy views, but the fields are available for future use.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, publishedOrAuthenticated } from '../access/authenticated'
import { publishingFields } from '../fields/publishing'
import { seoField } from '../fields/seo'
import { slugField } from '../fields/slug'

export const Posts: CollectionConfig = {
  slug: 'posts',
  access: {
    create: authenticated,
    delete: authenticated,
    read: publishedOrAuthenticated,
    update: authenticated,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'status', 'publishedAt', 'updatedAt'],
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
      // Short summary shown in blog card listings and as Open Graph description fallback.
      name: 'excerpt',
      type: 'textarea',
    },
    {
      name: 'content',
      type: 'richText',
      required: true,
    },
    {
      // Optional — not all posts have a named author; omit for company announcements.
      name: 'author',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
    },
    {
      name: 'tags',
      type: 'relationship',
      hasMany: true,
      relationTo: 'tags',
    },
    {
      name: 'coverImage',
      type: 'upload',
      relationTo: 'media',
    },
    seoField,
    ...publishingFields,
  ],
}
