import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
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

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const isProduction = process.env.NODE_ENV === 'production'
const hasR2Config = Boolean(
  process.env.R2_BUCKET &&
    process.env.R2_ENDPOINT &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY,
)

if (isProduction && !hasR2Config) {
  throw new Error('Missing required R2 environment variables for CMS media storage')
}

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    Media,
    Apps,
    Categories,
    Tags,
    Posts,
    Pages,
    AppFeaturePages,
    Docs,
    Guides,
    Banners,
    Announcements,
    FAQs,
    Promotions,
    SupportLinks,
    OnboardingSteps,
    FeatureFlags,
    Changelog,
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
    push: process.env.PAYLOAD_DB_PUSH === 'true' || !isProduction,
  }),
  sharp,
  plugins: hasR2Config
    ? [
        s3Storage({
          collections: {
            media: true,
          },
          bucket: process.env.R2_BUCKET!,
          config: {
            credentials: {
              accessKeyId: process.env.R2_ACCESS_KEY_ID!,
              secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
            },
            endpoint: process.env.R2_ENDPOINT!,
            forcePathStyle: true,
            region: process.env.R2_REGION || 'auto',
          },
        }),
      ]
    : [],
})
