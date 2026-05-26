/**
 * @module @arcane/platform-db
 * Prisma client factory and type exports for the shared Platform PostgreSQL database.
 *
 * This package is the only approved way to connect to the platform database.
 * It exports the Prisma-generated types alongside a `createPlatformDbClient` factory
 * that configures the `@prisma/adapter-pg` driver adapter for Railway's Postgres.
 *
 * Import this package only inside `apps/platform-api/`. Embedded app backends
 * must call Platform API over HTTP — they must never import this package directly.
 */
import { PrismaPg } from '@prisma/adapter-pg'

export {
  Prisma,
  PrismaClient,
  type AppChannel,
  type AuditEvent,
  type BannerRule,
  type BillingEvent,
  type PlatformApp,
  type Store,
  type StoreAppInstall,
  type SubscriptionSnapshot,
  type TrialRecord,
  type UsageSummary,
} from './generated/prisma/client.js'

import { PrismaClient } from './generated/prisma/client.js'

/** Internal schema name identifier. Used for Prisma migrations and Railway service tagging. */
export const PLATFORM_DB_SCHEMA_NAME = 'platform-db'

/** The only supported platform for store identity records. BigCommerce-only monorepo. */
export type PlatformName = 'bigcommerce'

/**
 * Known app slugs for the Arcane & Pillar product suite.
 *
 * The `(string & {})` union preserves intellisense completions while still
 * accepting arbitrary slug strings for forward compatibility as new apps are added.
 */
export type PlatformAppSlug = 'duplicator' | 'widgets' | (string & {})

/**
 * Creates a Prisma client connected to the platform database.
 *
 * Uses `@prisma/adapter-pg` (the driver adapter API) rather than the default
 * `DATABASE_URL` env var approach, so the connection string can be injected
 * at runtime — useful for multi-tenant Railway setups where the connection
 * string is provided as a secret reference rather than a build-time env var.
 *
 * `log: ['warn', 'error']` suppresses query logging in production to avoid
 * leaking SQL queries (which may contain PII or internal identifiers) to logs.
 */
export function createPlatformDbClient(connectionString: string) {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: ['warn', 'error'],
  })
}
