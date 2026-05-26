/**
 * @module collections/Media
 *
 * Media upload collection backed by Cloudflare R2 in production.
 *
 * Payload's `@payloadcms/storage-s3` plugin (configured in `payload.config.ts`)
 * intercepts all uploads and stores them in R2 instead of the local filesystem.
 * The `alt` field is required to enforce accessibility — editors cannot save an
 * image without providing alt text.
 *
 * Read access is intentionally fully public (`() => true`) because all images
 * served by the CMS are intended for public consumption on the website and in
 * app dashboards. There is no concept of private media in this project.
 *
 * In local development without R2 env vars, files fall back to local disk at
 * `public/media/` (Payload default). The `payload.config.ts` skips the S3
 * plugin entirely when R2 vars are absent.
 */
import type { CollectionConfig } from 'payload'

import { authenticated } from '../access/authenticated'

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    create: authenticated,
    delete: authenticated,
    // All media is public — no access restriction on reads.
    read: () => true,
    update: authenticated,
  },
  admin: {
    group: 'Content',
  },
  fields: [
    {
      // Required to enforce alt text for every uploaded image (accessibility).
      name: 'alt',
      type: 'text',
      required: true,
    },
  ],
  upload: true,
}
