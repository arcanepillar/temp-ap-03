/**
 * @module prisma-platform-repository
 * Prisma-backed implementation of {@link PlatformRepository}.
 *
 * All mutations are expressed as upserts (create-or-update) to make the API
 * idempotent — repeated calls with the same key should produce the same
 * result. This is required because BigCommerce webhooks and OAuth callbacks
 * may arrive out of order or be retried.
 *
 * The store record is always upserted before install or subscription records
 * because those tables have a foreign key to `Store`. Prisma does not cascade
 * this automatically, so callers that only have subscription data must still
 * pass enough fields to create the store entry.
 */
import { Prisma, type PrismaClient } from '@arcane/platform-db'
import { createPlatformDbClient } from '@arcane/platform-db'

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

/** Converts a Prisma Date (or null/undefined) to an ISO-8601 string or null. */
const toIso = (value?: Date | null) => value?.toISOString() ?? null

/**
 * Baseline app slugs included in cross-sell eligibility checks even when they
 * do not have a `PlatformApp` row yet. Keeps the eligibility logic consistent
 * when a new app is being bootstrapped.
 */
const DEFAULT_APP_SLUGS = ['duplicator', 'widgets']

/**
 * Casts a Prisma `JsonValue` to a plain `Record<string, unknown>`.
 *
 * Prisma stores JSON columns as `Prisma.JsonValue` (which includes arrays and
 * primitives). Entitlements are always objects, so we guard against
 * accidentally storing an array or primitive and returning it as an object.
 */
const asJsonObject = (value: Prisma.JsonValue | null): null | Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null

/**
 * Prisma-backed repository. The `db` dependency is injected so that the
 * same Prisma client (connection pool) is reused across all requests.
 */
export class PrismaPlatformRepository implements PlatformRepository {
  constructor(private readonly db: PrismaClient) {}

  async createBillingEvent(input: CreateBillingEventInput): Promise<BillingEventRecord> {
    const event = await this.db.billingEvent.create({
      data: {
        eventType: input.eventType,
        payload: input.payload as Prisma.InputJsonValue,
        source: input.source ?? 'bigcommerce',
        subscriptionId: input.subscriptionId,
      },
    })

    return {
      createdAt: event.createdAt.toISOString(),
      eventType: event.eventType,
      id: event.id,
      source: event.source,
      subscriptionId: event.subscriptionId,
    }
  }

  async getStore(storeHash: string): Promise<null | StoreRecord> {
    const store = await this.db.store.findUnique({
      where: {
        platform_storeHash: {
          platform: 'bigcommerce',
          storeHash,
        },
      },
    })

    if (!store) {
      return null
    }

    return {
      id: store.id,
      ownerEmail: store.ownerEmail,
      platform: store.platform,
      storeHash: store.storeHash,
      storeName: store.storeName,
      storeUrl: store.storeUrl,
    }
  }

  async getStoreContext(storeHash: string, currentApp: string): Promise<null | StoreContextRecord> {
    const store = await this.db.store.findUnique({
      where: {
        platform_storeHash: {
          platform: 'bigcommerce',
          storeHash,
        },
      },
    })

    if (!store) {
      return null
    }

    const [apps, installs, subscriptions] = await Promise.all([
      this.db.platformApp.findMany({
        where: { status: 'active' },
      }),
      this.db.storeAppInstall.findMany({
        include: { app: true },
        where: { storeId: store.id },
      }),
      this.db.subscriptionSnapshot.findMany({
        include: { app: true },
        where: { storeId: store.id },
      }),
    ])

    const appSlugs = new Set(DEFAULT_APP_SLUGS)
    for (const app of apps) {
      appSlugs.add(app.slug)
    }

    const installedApps = installs
      .filter((install) => install.status === 'installed')
      .map((install) => ({
        appSlug: install.app.slug,
        installedAt: toIso(install.installedAt),
        lastOpenedAt: toIso(install.lastOpenedAt),
        status: install.status,
        storeHash: install.storeHash,
        uninstalledAt: toIso(install.uninstalledAt),
      }))
      .sort((a, b) => a.appSlug.localeCompare(b.appSlug))
    const installedSlugs = new Set(installedApps.map((install) => install.appSlug))
    const missingApps = [...appSlugs]
      .filter((appSlug) => appSlug !== currentApp && !installedSlugs.has(appSlug))
      .sort()

    return {
      eligibleCampaignKeys: missingApps.map((appSlug) => `cross_sell:${appSlug}`),
      installedApps,
      missingApps,
      store: {
        id: store.id,
        ownerEmail: store.ownerEmail,
        platform: store.platform,
        storeHash: store.storeHash,
        storeName: store.storeName,
        storeUrl: store.storeUrl,
      },
      subscriptions: subscriptions
        .map((subscription) => ({
          appSlug: subscription.app.slug,
          billingInterval: subscription.billingInterval,
          cancelledAt: toIso(subscription.cancelledAt),
          catalogVersion: subscription.catalogVersion,
          currentPeriodEnd: toIso(subscription.currentPeriodEnd),
          currencyCode: subscription.currencyCode,
          entitlements: asJsonObject(subscription.entitlementsJson),
          externalId: subscription.externalId,
          planId: subscription.planId,
          planKey: subscription.planKey,
          priceCents: subscription.priceCents,
          productLevel: subscription.productLevel,
          reconciliationStatus: subscription.reconciliationStatus,
          selectedChannelIds: subscription.selectedChannelIds,
          source: subscription.source,
          status: subscription.status,
          storeHash: store.storeHash,
          trialEndsAt: toIso(subscription.trialEndsAt),
        }))
        .sort((a, b) => a.appSlug.localeCompare(b.appSlug)),
    }
  }

  async getSubscription(storeHash: string, appSlug: string): Promise<null | SubscriptionRecord> {
    const subscription = await this.db.subscriptionSnapshot.findFirst({
      include: {
        app: true,
        store: true,
      },
      where: {
        app: {
          slug: appSlug,
        },
        store: {
          platform: 'bigcommerce',
          storeHash,
        },
      },
    })

    if (!subscription) {
      return null
    }

    return {
      appSlug: subscription.app.slug,
      billingInterval: subscription.billingInterval,
      cancelledAt: toIso(subscription.cancelledAt),
      catalogVersion: subscription.catalogVersion,
      currentPeriodEnd: toIso(subscription.currentPeriodEnd),
      currencyCode: subscription.currencyCode,
      entitlements: asJsonObject(subscription.entitlementsJson),
      externalId: subscription.externalId,
      planId: subscription.planId,
      planKey: subscription.planKey,
      priceCents: subscription.priceCents,
      productLevel: subscription.productLevel,
      reconciliationStatus: subscription.reconciliationStatus,
      selectedChannelIds: subscription.selectedChannelIds,
      source: subscription.source,
      status: subscription.status,
      storeHash: subscription.store.storeHash,
      trialEndsAt: toIso(subscription.trialEndsAt),
    }
  }

  async markUninstalled(appSlug: string, storeHash: string): Promise<InstallRecord> {
    const app = await this.db.platformApp.upsert({
      create: {
        name: appSlug,
        slug: appSlug,
      },
      update: {},
      where: {
        slug: appSlug,
      },
    })
    const store = await this.db.store.upsert({
      create: {
        platform: 'bigcommerce',
        storeHash,
      },
      update: {},
      where: {
        platform_storeHash: {
          platform: 'bigcommerce',
          storeHash,
        },
      },
    })
    const install = await this.db.storeAppInstall.upsert({
      create: {
        appId: app.id,
        platform: 'bigcommerce',
        scopes: [],
        status: 'uninstalled',
        storeHash,
        storeId: store.id,
        uninstalledAt: new Date(),
      },
      include: {
        app: true,
      },
      update: {
        status: 'uninstalled',
        uninstalledAt: new Date(),
      },
      where: {
        storeId_appId: {
          appId: app.id,
          storeId: store.id,
        },
      },
    })

    return {
      accessTokenEncrypted: install.accessTokenEncrypted,
      appSlug: install.app.slug,
      installedAt: toIso(install.installedAt),
      lastOpenedAt: toIso(install.lastOpenedAt),
      scopes: install.scopes,
      status: install.status,
      storeHash: install.storeHash,
      uninstalledAt: toIso(install.uninstalledAt),
    }
  }

  async upsertInstall(input: UpsertInstallInput): Promise<InstallRecord> {
    const platform = input.platform ?? 'bigcommerce'
    // Upsert the app record first — the install has a foreign key on it.
    const app = await this.db.platformApp.upsert({
      create: {
        name: input.appName ?? input.appSlug,
        slug: input.appSlug,
      },
      update: {
        name: input.appName,
      },
      where: {
        slug: input.appSlug,
      },
    })
    const store = await this.db.store.upsert({
      create: {
        ownerEmail: input.ownerEmail,
        platform,
        storeHash: input.storeHash,
        storeName: input.storeName,
        storeUrl: input.storeUrl,
      },
      update: {
        ownerEmail: input.ownerEmail,
        storeName: input.storeName,
        storeUrl: input.storeUrl,
      },
      where: {
        platform_storeHash: {
          platform,
          storeHash: input.storeHash,
        },
      },
    })
    const install = await this.db.storeAppInstall.upsert({
      create: {
        accessTokenEncrypted: input.accessTokenEncrypted,
        appId: app.id,
        installedAt: input.installedAt,
        lastOpenedAt: input.lastOpenedAt,
        platform,
        scopes: input.scopes ?? [],
        status: input.status ?? 'installed',
        storeHash: input.storeHash,
        storeId: store.id,
      },
      include: {
        app: true,
      },
      update: {
        accessTokenEncrypted: input.accessTokenEncrypted,
        installedAt: input.installedAt,
        lastOpenedAt: input.lastOpenedAt,
        scopes: input.scopes,
        status: input.status ?? 'installed',
        // Clear uninstalledAt when re-installing — prevents a stale timestamp
        // from persisting after a merchant uninstalls then reinstalls the app.
        uninstalledAt: input.status === 'installed' ? null : undefined,
      },
      where: {
        storeId_appId: {
          appId: app.id,
          storeId: store.id,
        },
      },
    })

    return {
      accessTokenEncrypted: install.accessTokenEncrypted,
      appSlug: install.app.slug,
      installedAt: toIso(install.installedAt),
      lastOpenedAt: toIso(install.lastOpenedAt),
      scopes: install.scopes,
      status: install.status,
      storeHash: install.storeHash,
      uninstalledAt: toIso(install.uninstalledAt),
    }
  }

  async upsertSubscription(input: UpsertSubscriptionInput): Promise<SubscriptionRecord> {
    // Ensure both the app and store records exist before writing the
    // subscription. upsertInstall handles both in one call.
    const install = await this.upsertInstall({
      appName: input.appName,
      appSlug: input.appSlug,
      platform: input.platform,
      storeHash: input.storeHash,
    })
    const app = await this.db.platformApp.findUniqueOrThrow({
      where: {
        slug: input.appSlug,
      },
    })
    const store = await this.db.store.findUniqueOrThrow({
      where: {
        platform_storeHash: {
          platform: input.platform ?? 'bigcommerce',
          storeHash: input.storeHash,
        },
      },
    })
    const subscription = await this.db.subscriptionSnapshot.upsert({
      create: {
        appId: app.id,
        billingInterval: input.billingInterval,
        cancelledAt: input.cancelledAt,
        catalogVersion: input.catalogVersion,
        currentPeriodEnd: input.currentPeriodEnd,
        currencyCode: input.currencyCode,
        entitlementsJson: input.entitlements as Prisma.InputJsonValue,
        externalId: input.externalId,
        planId: input.planId,
        planKey: input.planKey,
        priceCents: input.priceCents,
        productLevel: input.productLevel,
        reconciliationStatus: input.reconciliationStatus,
        selectedChannelIds: input.selectedChannelIds ?? [],
        source: input.source ?? 'bigcommerce',
        status: input.status,
        storeId: store.id,
        trialEndsAt: input.trialEndsAt,
      },
      update: {
        billingInterval: input.billingInterval,
        cancelledAt: input.cancelledAt,
        catalogVersion: input.catalogVersion,
        currentPeriodEnd: input.currentPeriodEnd,
        currencyCode: input.currencyCode,
        entitlementsJson: input.entitlements as Prisma.InputJsonValue,
        externalId: input.externalId,
        planId: input.planId,
        planKey: input.planKey,
        priceCents: input.priceCents,
        productLevel: input.productLevel,
        reconciliationStatus: input.reconciliationStatus,
        selectedChannelIds: input.selectedChannelIds,
        source: input.source ?? 'bigcommerce',
        status: input.status,
        trialEndsAt: input.trialEndsAt,
      },
      where: {
        storeId_appId: {
          appId: app.id,
          storeId: store.id,
        },
      },
    })

    return {
      appSlug: input.appSlug,
      billingInterval: subscription.billingInterval,
      cancelledAt: toIso(subscription.cancelledAt),
      catalogVersion: subscription.catalogVersion,
      currentPeriodEnd: toIso(subscription.currentPeriodEnd),
      currencyCode: subscription.currencyCode,
      entitlements: asJsonObject(subscription.entitlementsJson),
      externalId: subscription.externalId,
      planId: subscription.planId,
      planKey: subscription.planKey,
      priceCents: subscription.priceCents,
      productLevel: subscription.productLevel,
      reconciliationStatus: subscription.reconciliationStatus,
      selectedChannelIds: subscription.selectedChannelIds,
      source: subscription.source,
      status: subscription.status,
      storeHash: install.storeHash,
      trialEndsAt: toIso(subscription.trialEndsAt),
    }
  }

  async upsertChannelSnapshots(input: UpsertChannelSnapshotsInput): Promise<ChannelSnapshotRecord[]> {
    const platform = input.platform ?? 'bigcommerce'
    const app = await this.db.platformApp.upsert({
      create: { name: input.appSlug, slug: input.appSlug },
      update: {},
      where: { slug: input.appSlug },
    })
    const store = await this.db.store.upsert({
      create: { platform, storeHash: input.storeHash },
      update: {},
      where: { platform_storeHash: { platform, storeHash: input.storeHash } },
    })

    const records = []
    for (const channel of input.channels) {
      const lastSeenAt = channel.lastSeenAt ?? new Date()
      const record = await this.db.appChannel.upsert({
        create: {
          appId: app.id,
          channelId: String(channel.channelId),
          channelName: channel.channelName,
          channelPlatform: channel.channelPlatform,
          isListableFromUi: channel.isListableFromUi ?? true,
          isPrimary: channel.isPrimary ?? false,
          lastSeenAt,
          platformChannelType: channel.platformChannelType,
          rawPayload: channel.rawPayload as Prisma.InputJsonValue,
          siteId: channel.siteId === undefined ? undefined : String(channel.siteId),
          siteUrl: channel.siteUrl,
          status: channel.status ?? 'active',
          storeId: store.id,
        },
        update: {
          channelName: channel.channelName,
          channelPlatform: channel.channelPlatform,
          isListableFromUi: channel.isListableFromUi ?? true,
          isPrimary: channel.isPrimary ?? false,
          lastSeenAt,
          platformChannelType: channel.platformChannelType,
          rawPayload: channel.rawPayload as Prisma.InputJsonValue,
          siteId: channel.siteId === undefined ? undefined : String(channel.siteId),
          siteUrl: channel.siteUrl,
          status: channel.status ?? 'active',
        },
        where: {
          storeId_appId_channelId: {
            appId: app.id,
            channelId: String(channel.channelId),
            storeId: store.id,
          },
        },
      })

      records.push({
        appSlug: input.appSlug,
        channelId: record.channelId,
        channelName: record.channelName,
        channelPlatform: record.channelPlatform,
        isListableFromUi: record.isListableFromUi,
        isPrimary: record.isPrimary,
        lastSeenAt: record.lastSeenAt.toISOString(),
        platformChannelType: record.platformChannelType,
        rawPayload: asJsonObject(record.rawPayload),
        siteId: record.siteId,
        siteUrl: record.siteUrl,
        status: record.status,
        storeHash: input.storeHash,
      })
    }

    return records
  }

  async upsertUsageSummary(input: UpsertUsageSummaryInput): Promise<UsageSummaryRecord> {
    const app = await this.db.platformApp.upsert({
      create: { name: input.appSlug, slug: input.appSlug },
      update: {},
      where: { slug: input.appSlug },
    })
    const store = await this.db.store.upsert({
      create: { platform: 'bigcommerce', storeHash: input.storeHash },
      update: {},
      where: { platform_storeHash: { platform: 'bigcommerce', storeHash: input.storeHash } },
    })
    const summary = await this.db.usageSummary.upsert({
      create: {
        appId: app.id,
        metrics: input.metrics as Prisma.InputJsonValue,
        periodEnd: input.periodEnd,
        periodStart: input.periodStart,
        storeId: store.id,
      },
      update: { metrics: input.metrics as Prisma.InputJsonValue },
      where: {
        storeId_appId_periodStart_periodEnd: {
          appId: app.id,
          periodEnd: input.periodEnd,
          periodStart: input.periodStart,
          storeId: store.id,
        },
      },
    })

    return {
      appSlug: input.appSlug,
      id: summary.id,
      metrics: input.metrics,
      periodEnd: summary.periodEnd.toISOString(),
      periodStart: summary.periodStart.toISOString(),
      storeHash: input.storeHash,
    }
  }

  async getMetrics(): Promise<MetricsRecord> {
    const now = new Date()
    const ago7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const ago30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

    // Run all six aggregation queries in parallel for performance.
    const [activeInstallsRaw, planDistributionRaw, newInstalls7d, newInstalls30d, billingEvents7dRaw, billingEvents30dRaw] =
      await Promise.all([
        this.db.storeAppInstall.groupBy({
          _count: { id: true },
          by: ['appId'],
          where: { status: 'installed' },
        }),
        this.db.subscriptionSnapshot.groupBy({
          _count: { id: true },
          by: ['appId', 'productLevel'],
        }),
        this.db.storeAppInstall.count({
          where: { installedAt: { gte: ago7d }, status: 'installed' },
        }),
        this.db.storeAppInstall.count({
          where: { installedAt: { gte: ago30d }, status: 'installed' },
        }),
        this.db.billingEvent.groupBy({
          _count: { id: true },
          by: ['eventType'],
          where: { createdAt: { gte: ago7d } },
        }),
        this.db.billingEvent.groupBy({
          _count: { id: true },
          by: ['eventType'],
          where: { createdAt: { gte: ago30d } },
        }),
      ])

    // Collect all distinct app IDs across both groupBy results so we can
    // fetch their slugs in a single query. groupBy returns numeric IDs;
    // we need slugs for the API response.
    const appIds = [...new Set([
      ...activeInstallsRaw.map((r) => r.appId),
      ...planDistributionRaw.map((r) => r.appId),
    ])]

    const apps = await this.db.platformApp.findMany({
      select: { id: true, slug: true },
      where: { id: { in: appIds } },
    })
    // Build a lookup map to avoid O(n²) resolution in the mapping step below.
    const appSlugById = new Map(apps.map((a) => [a.id, a.slug]))

    return {
      activeInstalls: activeInstallsRaw.map((r) => ({
        appSlug: appSlugById.get(r.appId) ?? r.appId,
        count: r._count.id,
      })),
      billingEvents30d: billingEvents30dRaw.map((r) => ({
        count: r._count.id,
        eventType: r.eventType,
      })),
      billingEvents7d: billingEvents7dRaw.map((r) => ({
        count: r._count.id,
        eventType: r.eventType,
      })),
      newInstalls30d,
      newInstalls7d,
      planDistribution: planDistributionRaw.map((r) => ({
        appSlug: appSlugById.get(r.appId) ?? r.appId,
        count: r._count.id,
        productLevel: r.productLevel,
      })),
    }
  }
}

/**
 * Factory that creates a Prisma DB client from the connection string and
 * wraps it in a {@link PrismaPlatformRepository}.
 *
 * Called once at startup — the single client instance is reused across all
 * requests so connection pooling (via `@prisma/adapter-pg`) works correctly.
 *
 * @param connectionString - PostgreSQL connection URI (e.g. from DATABASE_URL).
 */
export function createPrismaPlatformRepository(connectionString: string) {
  return new PrismaPlatformRepository(createPlatformDbClient(connectionString))
}
