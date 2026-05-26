/**
 * @module platform-repository
 * Repository interface and data-transfer types for the Platform API's shared
 * store identity, install, subscription, channel, and billing-event storage.
 *
 * The repository pattern decouples route handlers from the persistence layer.
 * Production code uses `PrismaPlatformRepository`; tests use
 * `MemoryPlatformRepository`; misconfigured environments get
 * `MissingPlatformRepository` which throws on every call.
 *
 * All date fields in record types are serialised as ISO-8601 strings so that
 * the HTTP layer can JSON-encode them without extra mapping.
 */

/** A BigCommerce store identity record stored in the shared Platform DB. */
export type StoreRecord = {
  id: string
  ownerEmail: null | string
  platform: string
  storeHash: string
  storeName: null | string
  storeUrl: null | string
}

/**
 * An app install record linking a specific app to a specific store.
 * `accessTokenEncrypted` holds the AES-256-GCM encrypted BC access token —
 * it must never be returned in API responses.
 */
export type InstallRecord = {
  accessTokenEncrypted: null | string
  appSlug: string
  installedAt: null | string
  lastOpenedAt: null | string
  scopes: string[]
  status: string
  storeHash: string
  uninstalledAt: null | string
}

/**
 * A snapshot of a store's subscription for a single app at the time of the
 * last webhook reconciliation or manual upsert.
 *
 * `entitlements` is a free-form JSON object; its schema is owned by the
 * individual app's billing catalog, not by Platform API.
 */
export type SubscriptionRecord = {
  appSlug: string
  billingInterval: null | string
  cancelledAt: null | string
  catalogVersion: null | string
  currentPeriodEnd: null | string
  currencyCode: null | string
  entitlements: null | Record<string, unknown>
  externalId: null | string
  planId: null | string
  planKey: null | string
  priceCents: null | number
  productLevel: null | string
  reconciliationStatus: null | string
  selectedChannelIds: number[]
  source: string
  status: string
  storeHash: string
  trialEndsAt: null | string
}

/** A point-in-time snapshot of one BigCommerce channel as seen by an app. */
export type ChannelSnapshotRecord = {
  appSlug: string
  channelId: string
  channelName: null | string
  channelPlatform: null | string
  isListableFromUi: boolean
  isPrimary: boolean
  lastSeenAt: string
  platformChannelType: null | string
  rawPayload: null | Record<string, unknown>
  siteId: null | string
  siteUrl: null | string
  status: string
  storeHash: string
}

/** A lightweight audit record for a billing lifecycle event (e.g. purchase, cancellation). */
export type BillingEventRecord = {
  createdAt: string
  eventType: string
  id: string
  source: string
  subscriptionId: null | string
}

/** Lightweight summary of a single app install — used in cross-app context responses. */
export type AppInstallSummary = {
  appSlug: string
  installedAt: null | string
  lastOpenedAt: null | string
  status: string
  storeHash: string
  uninstalledAt: null | string
}

/** Input for creating or updating an app install and associated store identity. */
export type UpsertInstallInput = {
  accessTokenEncrypted?: string
  appName?: string
  appSlug: string
  installedAt?: Date
  lastOpenedAt?: Date
  ownerEmail?: string
  platform?: string
  scopes?: string[]
  status?: string
  storeHash: string
  storeName?: string
  storeUrl?: string
}

/** Input for creating or updating a subscription snapshot for one app+store pair. */
export type UpsertSubscriptionInput = {
  appName?: string
  billingInterval?: string
  appSlug: string
  cancelledAt?: Date
  catalogVersion?: string
  currentPeriodEnd?: Date
  currencyCode?: string
  entitlements?: Record<string, unknown>
  externalId?: string
  planId?: string
  planKey?: string
  platform?: string
  priceCents?: number
  productLevel?: string
  reconciliationStatus?: string
  selectedChannelIds?: number[]
  source?: string
  status: string
  storeHash: string
  trialEndsAt?: Date
}

/** Input for bulk-upserting channel snapshots for one app+store pair. */
export type UpsertChannelSnapshotsInput = {
  appSlug: string
  channels: Array<{
    channelId: number | string
    channelName?: string
    channelPlatform?: string
    isListableFromUi?: boolean
    isPrimary?: boolean
    lastSeenAt?: Date
    platform?: string
    platformChannelType?: string
    rawPayload?: Record<string, unknown>
    siteId?: number | string
    siteUrl?: string
    status?: string
  }>
  platform?: string
  storeHash: string
}

/** Input for recording a new billing lifecycle event. */
export type CreateBillingEventInput = {
  eventType: string
  payload: unknown
  source?: string
  subscriptionId?: string
}

/** Input for recording or updating an app's usage metrics for a billing period. */
export type UpsertUsageSummaryInput = {
  appSlug: string
  storeHash: string
  periodStart: Date
  periodEnd: Date
  metrics: Record<string, unknown>
}

/** A persisted usage summary record for one app+store+period combination. */
export type UsageSummaryRecord = {
  id: string
  appSlug: string
  storeHash: string
  periodStart: string
  periodEnd: string
  metrics: Record<string, unknown>
}

/**
 * Full cross-app context for a store, returned by `GET /stores/:storeHash/context`.
 *
 * Used by app backends to decide which cross-sell campaigns are eligible and
 * to render accurate subscription state without hitting BigCommerce directly.
 */
export type StoreContextRecord = {
  eligibleCampaignKeys: string[]
  installedApps: AppInstallSummary[]
  missingApps: string[]
  store: StoreRecord
  subscriptions: SubscriptionRecord[]
}

/** Aggregated operational metrics returned by the internal `/internal/metrics` endpoint. */
export type MetricsRecord = {
  activeInstalls: { appSlug: string; count: number }[]
  planDistribution: { appSlug: string; productLevel: string | null; count: number }[]
  newInstalls7d: number
  newInstalls30d: number
  billingEvents7d: { eventType: string; count: number }[]
  billingEvents30d: { eventType: string; count: number }[]
}

/**
 * Abstraction over the Platform DB persistence layer.
 *
 * All route handlers depend on this interface rather than on Prisma directly,
 * which allows `MemoryPlatformRepository` to be substituted in tests and
 * `MissingPlatformRepository` to be used when DATABASE_URL is absent.
 */
export interface PlatformRepository {
  createBillingEvent(input: CreateBillingEventInput): Promise<BillingEventRecord>
  getMetrics(): Promise<MetricsRecord>
  getStore(storeHash: string): Promise<null | StoreRecord>
  getStoreContext(storeHash: string, currentApp: string): Promise<null | StoreContextRecord>
  getSubscription(storeHash: string, appSlug: string): Promise<null | SubscriptionRecord>
  markUninstalled(appSlug: string, storeHash: string): Promise<InstallRecord>
  upsertChannelSnapshots(input: UpsertChannelSnapshotsInput): Promise<ChannelSnapshotRecord[]>
  upsertInstall(input: UpsertInstallInput): Promise<InstallRecord>
  upsertSubscription(input: UpsertSubscriptionInput): Promise<SubscriptionRecord>
  upsertUsageSummary(input: UpsertUsageSummaryInput): Promise<UsageSummaryRecord>
}

/**
 * Sentinel implementation of {@link PlatformRepository} used when DATABASE_URL
 * is absent. Every method throws a descriptive error so that:
 * 1. The app starts without crashing even in misconfigured environments.
 * 2. Any request that reaches a protected route fails loudly with a clear
 *    error message pointing to the missing variable.
 *
 * The health endpoint (`/healthz`) does not touch the repository, so health
 * checks succeed even in this degraded state.
 */
export class MissingPlatformRepository implements PlatformRepository {
  private error(): never {
    throw new Error('Platform DB is not configured. Set DATABASE_URL.')
  }

  createBillingEvent(): Promise<BillingEventRecord> {
    this.error()
  }

  getMetrics(): Promise<MetricsRecord> {
    this.error()
  }

  getStore(): Promise<null | StoreRecord> {
    this.error()
  }

  getStoreContext(): Promise<null | StoreContextRecord> {
    this.error()
  }

  getSubscription(): Promise<null | SubscriptionRecord> {
    this.error()
  }

  markUninstalled(): Promise<InstallRecord> {
    this.error()
  }

  upsertChannelSnapshots(): Promise<ChannelSnapshotRecord[]> {
    this.error()
  }

  upsertInstall(): Promise<InstallRecord> {
    this.error()
  }

  upsertSubscription(): Promise<SubscriptionRecord> {
    this.error()
  }

  upsertUsageSummary(): Promise<UsageSummaryRecord> {
    this.error()
  }
}
