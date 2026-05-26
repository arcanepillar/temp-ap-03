/**
 * @module memory-platform-repository
 * In-memory implementation of {@link PlatformRepository} for use in tests.
 *
 * Data is stored in plain `Map` instances on the class instance. No database
 * connection is needed — tests instantiate this directly and seed it by
 * calling the upsert methods before exercising route handlers.
 *
 * This implementation intentionally mirrors the behaviour of the Prisma
 * implementation. Any divergence is a test-coverage gap.
 */
import type {
  BillingEventRecord,
  ChannelSnapshotRecord,
  CreateBillingEventInput,
  InstallRecord,
  MetricsRecord,
  PlatformRepository,
  StoreContextRecord,
  StoreRecord,
  SubscriptionRecord,
  UpsertInstallInput,
  UpsertChannelSnapshotsInput,
  UpsertSubscriptionInput,
  UpsertUsageSummaryInput,
  UsageSummaryRecord,
} from './platform-repository.js'

/** Converts an optional Date to an ISO-8601 string, or null if absent. */
const toIso = (date?: Date) => date?.toISOString() ?? null

/** Composite key used to look up installs and subscriptions by app+store. */
const installKey = (appSlug: string, storeHash: string) => `${appSlug}:${storeHash}`

/**
 * The set of known app slugs used as a baseline when computing cross-sell
 * eligibility. Mirrors the `DEFAULT_APP_SLUGS` constant in the Prisma
 * repository so that in-memory context queries return consistent results.
 */
const DEFAULT_APP_SLUGS = ['duplicator', 'widgets']

/**
 * In-memory {@link PlatformRepository} backed by `Map` instances.
 * Suitable for integration tests — instantiate fresh for each test suite.
 */
export class MemoryPlatformRepository implements PlatformRepository {
  private billingEvents = new Map<string, BillingEventRecord>()
  private channels = new Map<string, ChannelSnapshotRecord>()
  private installs = new Map<string, InstallRecord>()
  private stores = new Map<string, StoreRecord>()
  private subscriptions = new Map<string, SubscriptionRecord>()

  async createBillingEvent(input: CreateBillingEventInput): Promise<BillingEventRecord> {
    const id = `billing-event-${this.billingEvents.size + 1}`
    const event: BillingEventRecord = {
      createdAt: new Date(0).toISOString(),
      eventType: input.eventType,
      id,
      source: input.source ?? 'bigcommerce',
      subscriptionId: input.subscriptionId ?? null,
    }

    this.billingEvents.set(id, event)
    return event
  }

  async getStore(storeHash: string): Promise<null | StoreRecord> {
    return this.stores.get(storeHash) ?? null
  }

  async getStoreContext(storeHash: string, currentApp: string): Promise<null | StoreContextRecord> {
    const store = this.stores.get(storeHash)
    if (!store) {
      return null
    }

    const appSlugs = new Set(DEFAULT_APP_SLUGS)
    const installedApps = [...this.installs.values()].filter(
      (install) => install.storeHash === storeHash && install.status === 'installed',
    )

    // Collect all known app slugs across all installs so we can compute
    // which apps this store has NOT installed (eligible cross-sell targets).
    for (const install of this.installs.values()) {
      appSlugs.add(install.appSlug)
    }

    const installedSlugs = new Set(installedApps.map((install) => install.appSlug))
    const missingApps = [...appSlugs]
      .filter((appSlug) => appSlug !== currentApp && !installedSlugs.has(appSlug))
      .sort()
    const subscriptions = [...this.subscriptions.values()]
      .filter((subscription) => subscription.storeHash === storeHash)
      .sort((a, b) => a.appSlug.localeCompare(b.appSlug))

    return {
      eligibleCampaignKeys: missingApps.map((appSlug) => `cross_sell:${appSlug}`),
      installedApps: installedApps
        .map(({ appSlug, installedAt, lastOpenedAt, status, storeHash, uninstalledAt }) => ({
          appSlug,
          installedAt,
          lastOpenedAt,
          status,
          storeHash,
          uninstalledAt,
        }))
        .sort((a, b) => a.appSlug.localeCompare(b.appSlug)),
      missingApps,
      store,
      subscriptions,
    }
  }

  async getSubscription(storeHash: string, appSlug: string): Promise<null | SubscriptionRecord> {
    return this.subscriptions.get(installKey(appSlug, storeHash)) ?? null
  }

  async markUninstalled(appSlug: string, storeHash: string): Promise<InstallRecord> {
    const key = installKey(appSlug, storeHash)
    const existing = this.installs.get(key)
    const updated: InstallRecord = {
      accessTokenEncrypted: existing?.accessTokenEncrypted ?? null,
      appSlug,
      installedAt: existing?.installedAt ?? null,
      lastOpenedAt: existing?.lastOpenedAt ?? null,
      scopes: existing?.scopes ?? [],
      status: 'uninstalled',
      storeHash,
      uninstalledAt: new Date(0).toISOString(),
    }

    this.installs.set(key, updated)
    return updated
  }

  async upsertInstall(input: UpsertInstallInput): Promise<InstallRecord> {
    // Always upsert the store record so that calling upsertInstall with minimal
    // fields is sufficient to create the store identity (used by upsertSubscription
    // and upsertChannelSnapshots as a prerequisite check).
    const store: StoreRecord = {
      id: `store-${input.storeHash}`,
      ownerEmail: input.ownerEmail ?? null,
      platform: input.platform ?? 'bigcommerce',
      storeHash: input.storeHash,
      storeName: input.storeName ?? null,
      storeUrl: input.storeUrl ?? null,
    }
    this.stores.set(input.storeHash, store)

    const key = installKey(input.appSlug, input.storeHash)
    const existing = this.installs.get(key)
    // Merge input with existing record — undefined fields on input fall back
    // to the existing stored value so partial updates don't wipe data.
    const install: InstallRecord = {
      accessTokenEncrypted: input.accessTokenEncrypted ?? existing?.accessTokenEncrypted ?? null,
      appSlug: input.appSlug,
      installedAt: toIso(input.installedAt) ?? existing?.installedAt ?? null,
      lastOpenedAt: toIso(input.lastOpenedAt) ?? existing?.lastOpenedAt ?? null,
      scopes: input.scopes ?? existing?.scopes ?? [],
      status: input.status ?? existing?.status ?? 'installed',
      storeHash: input.storeHash,
      uninstalledAt: existing?.uninstalledAt ?? null,
    }

    this.installs.set(key, install)
    return install
  }

  /**
   * Returns empty metrics — the in-memory repository does not implement
   * aggregation queries because they are not exercised by unit tests.
   * Integration tests that need real metrics should use the Prisma repository.
   */
  async getMetrics(): Promise<MetricsRecord> {
    return {
      activeInstalls: [],
      billingEvents30d: [],
      billingEvents7d: [],
      newInstalls30d: 0,
      newInstalls7d: 0,
      planDistribution: [],
    }
  }

  async upsertUsageSummary(input: UpsertUsageSummaryInput): Promise<UsageSummaryRecord> {
    return {
      appSlug: input.appSlug,
      id: `summary-${Date.now()}`,
      metrics: input.metrics,
      periodEnd: input.periodEnd.toISOString(),
      periodStart: input.periodStart.toISOString(),
      storeHash: input.storeHash,
    }
  }

  async upsertSubscription(input: UpsertSubscriptionInput): Promise<SubscriptionRecord> {
    if (!this.stores.has(input.storeHash)) {
      await this.upsertInstall({
        appSlug: input.appSlug,
        storeHash: input.storeHash,
      })
    }

    const key = installKey(input.appSlug, input.storeHash)
    const subscription: SubscriptionRecord = {
      appSlug: input.appSlug,
      billingInterval: input.billingInterval ?? null,
      cancelledAt: toIso(input.cancelledAt),
      catalogVersion: input.catalogVersion ?? null,
      currentPeriodEnd: toIso(input.currentPeriodEnd),
      currencyCode: input.currencyCode ?? null,
      entitlements: input.entitlements ?? null,
      externalId: input.externalId ?? null,
      planId: input.planId ?? null,
      planKey: input.planKey ?? null,
      priceCents: input.priceCents ?? null,
      productLevel: input.productLevel ?? null,
      reconciliationStatus: input.reconciliationStatus ?? null,
      selectedChannelIds: input.selectedChannelIds ?? [],
      source: input.source ?? 'bigcommerce',
      status: input.status,
      storeHash: input.storeHash,
      trialEndsAt: toIso(input.trialEndsAt),
    }

    this.subscriptions.set(key, subscription)
    return subscription
  }

  async upsertChannelSnapshots(input: UpsertChannelSnapshotsInput): Promise<ChannelSnapshotRecord[]> {
    if (!this.stores.has(input.storeHash)) {
      await this.upsertInstall({
        appSlug: input.appSlug,
        storeHash: input.storeHash,
      })
    }

    const records = input.channels.map((channel) => {
      const record: ChannelSnapshotRecord = {
        appSlug: input.appSlug,
        channelId: String(channel.channelId),
        channelName: channel.channelName ?? null,
        channelPlatform: channel.channelPlatform ?? null,
        isListableFromUi: channel.isListableFromUi ?? true,
        isPrimary: channel.isPrimary ?? false,
        lastSeenAt: toIso(channel.lastSeenAt) ?? new Date(0).toISOString(),
        platformChannelType: channel.platformChannelType ?? null,
        rawPayload: channel.rawPayload ?? null,
        siteId: channel.siteId === undefined ? null : String(channel.siteId),
        siteUrl: channel.siteUrl ?? null,
        status: channel.status ?? 'active',
        storeHash: input.storeHash,
      }
      this.channels.set(`${input.appSlug}:${input.storeHash}:${record.channelId}`, record)
      return record
    })

    return records
  }
}
