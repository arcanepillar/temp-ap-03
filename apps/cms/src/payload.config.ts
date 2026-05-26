/**
 * @module payload.config
 *
 * Root Payload CMS configuration — the single source of truth for the CMS setup.
 *
 * Key architectural decisions captured here:
 *
 * **Database:** PostgreSQL via `@payloadcms/db-postgres` (Railway Postgres).
 * `push: true` in non-production environments automatically syncs schema changes
 * without running migrations, which simplifies local development. Production always
 * requires explicit migrations to prevent accidental destructive changes.
 *
 * **Media storage:** Cloudflare R2 via `@payloadcms/storage-s3` when all four
 * R2 env vars are present. Falls back to local disk in development (no R2 required
 * locally). Production with missing R2 config throws at startup — intentional, to
 * surface misconfiguration before the app accepts requests.
 *
 * **Revalidation:** Every content collection (except Users and Media) is wrapped
 * with `withRevalidation()` which appends `afterChange` and `afterDelete` hooks.
 * These hooks call the website's `/api/revalidate` endpoint to purge the
 * Next.js tag-based cache on the Cloudflare edge.
 *
 * **Rich text:** Lexical editor (`@payloadcms/richtext-lexical`) is the standard
 * editor for Payload 3.x; do not add other editor plugins without evaluating
 * compatibility with the website's `RichTextRenderer`.
 */
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
import type { CollectionConfig, SharpDependency } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Announcements } from './collections/appContent/Announcements'
import { Banners } from './collections/appContent/Banners'
import { Changelog } from './collections/appContent/Changelog'
import { FAQs } from './collections/appContent/FAQs'
import { FeatureFlags } from './collections/appContent/FeatureFlags'
import { OnboardingSteps } from './collections/appContent/OnboardingSteps'
import { Promotions } from './collections/appContent/Promotions'
import { SupportLinks } from './collections/appContent/SupportLinks'
import { AppFeaturePages } from './collections/AppFeaturePages'
import { Apps } from './collections/Apps'
import { Categories } from './collections/Categories'
import { Docs } from './collections/Docs'
import { Guides } from './collections/Guides'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Posts } from './collections/Posts'
import { Tags } from './collections/Tags'
import { Users } from './collections/Users'
import { makeRevalidateAfterChange, makeRevalidateAfterDelete } from './hooks/revalidate-website'

/**
 * Higher-order function that decorates a CollectionConfig with website cache
 * revalidation hooks.
 *
 * Merges the revalidation hooks into any existing `afterChange` / `afterDelete`
 * arrays so pre-existing hooks on the collection are not replaced. Applied to all
 * content collections except Users and Media, which do not have a corresponding
 * page on the website.
 */
function withRevalidation(collection: CollectionConfig): CollectionConfig {
  return {
    ...collection,
    hooks: {
      ...collection.hooks,
      afterChange: [
        ...(collection.hooks?.afterChange ?? []),
        makeRevalidateAfterChange(collection.slug),
      ],
      afterDelete: [
        ...(collection.hooks?.afterDelete ?? []),
        makeRevalidateAfterDelete(collection.slug),
      ],
    },
  }
}

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const isProduction = process.env.NODE_ENV === 'production'

/**
 * All four R2 env vars must be present together; a partial config would cause
 * silent upload failures, so we treat partial config as absent.
 */
const hasR2Config = Boolean(
  process.env.R2_BUCKET &&
    process.env.R2_ENDPOINT &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY,
)

// Hard fail at startup in production if R2 is not configured — uploaded media
// would be silently lost to local disk which is ephemeral on Railway.
if (isProduction && !hasR2Config) {
  throw new Error('Missing required R2 environment variables for CMS media storage')
}

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      // baseDir must point to the compiled source root for Payload's import map to work.
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    // Users and Media are not wrapped with revalidation — they have no website pages.
    Users,
    Media,
    withRevalidation(Apps),
    withRevalidation(Categories),
    withRevalidation(Tags),
    withRevalidation(Posts),
    withRevalidation(Pages),
    withRevalidation(AppFeaturePages),
    withRevalidation(Docs),
    withRevalidation(Guides),
    withRevalidation(Banners),
    withRevalidation(Announcements),
    withRevalidation(FAQs),
    withRevalidation(Promotions),
    withRevalidation(SupportLinks),
    withRevalidation(OnboardingSteps),
    withRevalidation(FeatureFlags),
    withRevalidation(Changelog),
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  serverURL: process.env.NEXT_PUBLIC_SERVER_URL,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
    // `push: true` auto-syncs schema in dev/CI. Production always runs explicit migrations.
    push: process.env.PAYLOAD_DB_PUSH === 'true' || !isProduction,
  }),
  // Sharp is required by Payload for image resizing. Cast needed because Payload's
  // SharpDependency type doesn't exactly match sharp's exported types in all versions.
  sharp: sharp as unknown as SharpDependency,
  plugins: hasR2Config
    ? [
        s3Storage({
          collections: {
            // Only the media collection uses R2 — all other uploads go through Payload's API.
            media: true,
          },
          bucket: process.env.R2_BUCKET!,
          config: {
            credentials: {
              accessKeyId: process.env.R2_ACCESS_KEY_ID!,
              secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
            },
            endpoint: process.env.R2_ENDPOINT!,
            // forcePathStyle is required for Cloudflare R2 which does not support
            // virtual-hosted-style S3 URLs.
            forcePathStyle: true,
            region: process.env.R2_REGION || 'auto',
          },
        }),
      ]
    : [],
})
