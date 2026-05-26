/**
 * @module @arcane/platform-client
 * HTTP client for the Platform API service.
 *
 * The Platform API is the only approved gateway to the shared platform database
 * (store identity, install records, subscription snapshots, billing events).
 * Embedded app backends call this client — frontends must never call Platform API directly.
 *
 * All requests require a service bearer token (`PLATFORM_API_TOKEN`). The token is
 * validated server-side via SHA-256 hash comparison.
 *
 * If Platform API is unavailable, callers should catch `PlatformClientError` with
 * status >= 500 and proceed locally (eventual consistency) rather than failing the
 * entire request.
 */

/** Base `RequestInit` extended for any platform-specific fetch options. */
export type PlatformFetchOptions = RequestInit

/**
 * Constructor options for the platform client.
 *
 * `baseUrl` should point to the Platform API origin (e.g. `https://platform-api.railway.app`).
 * `token` is the plaintext service token matching one of the hashes in `PLATFORM_API_TOKEN_HASHES`.
 */
export type PlatformClientOptions = {
  baseUrl: string
  fetchOptions?: PlatformFetchOptions
  token: string
}

/** A shared store identity record as returned by the Platform API. */
export type StoreRecord = {
  id: string
  ownerEmail: null | string
  platform: string
  storeHash: string
  storeName: null | string
  storeUrl: null | string
}

/**
 * An app install record for a single app/store combination.
 *
 * `accessTokenEncrypted` is the AES-256-GCM encrypted BC access token stored
 * at rest. Decrypt with `@arcane/bigcommerce-auth/encryption` before use.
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
 * A subscription snapshot for one app/store combination.
 *
 * This is the Platform API's local snapshot of the BC subscription state,
 * updated via billing webhooks. It may lag the BC API by a few seconds during
 * webhook processing.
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

/** A snapshot of one BigCommerce channel as last seen by the app. */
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

/** A summary record of a single billing lifecycle event (checkout created, subscription updated, etc.). */
export type BillingEventRecord = {
  createdAt: string
  eventType: string
  id: string
  source: string
  subscriptionId: null | string
}

/** A lightweight install summary used inside `PlatformStoreContext`. */
export type AppInstallSummary = {
  appSlug: string
  installedAt: null | string
  lastOpenedAt: null | string
  status: string
  storeHash: string
  uninstalledAt: null | string
}

/**
 * Full cross-app context for a store, returned by `GET /stores/:storeHash/context`.
 *
 * Contains all installed apps, subscription snapshots, and eligible campaign keys
 * so the calling app can make entitlement and cross-sell decisions in one request.
 */
export type PlatformStoreContext = {
  eligibleCampaignKeys: string[]
  installedApps: AppInstallSummary[]
  missingApps: string[]
  store: StoreRecord
  subscriptions: SubscriptionRecord[]
}

/**
 * Input for upserting an install record.
 *
 * All fields are optional — pass only what has changed. The Platform API merges
 * the provided fields into the existing record rather than replacing it entirely.
 */
export type UpsertInstallInput = {
  accessTokenEncrypted?: string
  appName?: string
  installedAt?: string
  lastOpenedAt?: string
  ownerEmail?: string
  platform?: 'bigcommerce'
  scopes?: string[]
  status?: string
  storeName?: string
  storeUrl?: string
}

/**
 * Input for upserting a subscription snapshot.
 *
 * `status` is the only required field — all other fields are optional deltas.
 * `entitlements` is the resolved plan entitlement map stored as JSON for fast
 * read access without re-resolving the catalog on every request.
 */
export type UpsertSubscriptionInput = {
  billingInterval?: string
  appName?: string
  cancelledAt?: string
  catalogVersion?: string
  currentPeriodEnd?: string
  currencyCode?: string
  entitlements?: Record<string, unknown>
  externalId?: string
  planId?: string
  planKey?: string
  platform?: 'bigcommerce'
  priceCents?: number
  productLevel?: string
  reconciliationStatus?: string
  selectedChannelIds?: number[]
  source?: string
  status: string
  trialEndsAt?: string
}

/**
 * Input for bulk-upserting channel snapshots for a store.
 *
 * The entire `channels` array is treated as the authoritative snapshot —
 * channels absent from the list are marked as no longer seen rather than deleted.
 */
export type UpsertChannelSnapshotInput = {
  channels: Array<{
    channelId: number | string
    channelName?: string
    channelPlatform?: string
    isListableFromUi?: boolean
    isPrimary?: boolean
    lastSeenAt?: string
    platformChannelType?: string
    rawPayload?: Record<string, unknown>
    siteId?: number | string
    siteUrl?: string
    status?: string
  }>
  platform?: 'bigcommerce'
}

/** Input for recording a billing lifecycle event. */
export type CreateBillingEventInput = {
  eventType: string
  payload: unknown
  source?: string
  subscriptionId?: string
}

/** Input for the internal usage summary endpoint (aggregated per-store metrics). */
export type UpsertUsageSummaryInput = {
  appSlug: string
  metrics: Record<string, unknown>
  periodEnd: string
  periodStart: string
  storeHash: string
}

/**
 * Typed HTTP error thrown when a Platform API request fails.
 *
 * `status` maps to the HTTP response code. `body` is the parsed JSON or raw text
 * from the error response, useful for debugging in logs.
 */
export class PlatformClientError extends Error {
  body: unknown
  status: number

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'PlatformClientError'
    this.status = status
    this.body = body
  }
}

/** Strips trailing slashes from a URL to prevent double-slash path concatenation. */
const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

/**
 * Merges two `HeadersInit` values with `override` winning on key conflicts.
 * Used to combine client-level default headers with per-request headers.
 */
function mergeHeaders(base?: HeadersInit, override?: HeadersInit) {
  const headers = new Headers(base)

  new Headers(override).forEach((value, key) => {
    headers.set(key, value)
  })

  return headers
}

/**
 * Creates an authenticated HTTP client for the Platform API.
 *
 * The service token is injected as `Authorization: Bearer <token>` on every
 * request. A 5-second `AbortSignal.timeout` prevents slow Platform API
 * responses from hanging the caller indefinitely.
 *
 * Methods are named after the Platform API routes they call; see
 * `apps/platform-api/CLAUDE.md` for the full endpoint reference.
 */
export function createPlatformClient(options: PlatformClientOptions) {
  const baseUrl = trimTrailingSlash(options.baseUrl)

  /**
   * Core HTTP request helper. Merges client-level and per-request headers,
   * sets `Authorization` and `Content-Type`, and throws `PlatformClientError`
   * on non-OK responses.
   */
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = mergeHeaders(options.fetchOptions?.headers, init.headers)
    headers.set('Accept', 'application/json')
    headers.set('Authorization', `Bearer ${options.token}`)

    // Only set Content-Type when there is a body — GET requests must not have it.
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }

    const response = await fetch(`${baseUrl}${path}`, {
      signal: AbortSignal.timeout(5000),
      ...options.fetchOptions,
      ...init,
      headers,
    })

    if (!response.ok) {
      const contentType = response.headers.get('content-type')
      const body = contentType?.includes('application/json')
        ? await response.json()
        : await response.text()

      throw new PlatformClientError(
        `Platform API request failed with status ${response.status}`,
        response.status,
        body,
      )
    }

    return (await response.json()) as T
  }

  return {
    /** Records a billing lifecycle event (e.g. checkout created, subscription updated). */
    createBillingEvent: async (input: CreateBillingEventInput) =>
      request<{ event: BillingEventRecord }>('/billing-events', {
        body: JSON.stringify(input),
        method: 'POST',
      }),

    /** Fetches the shared store identity record for the given store hash. */
    getStore: async (storeHash: string) =>
      request<{ store: StoreRecord }>(`/stores/${encodeURIComponent(storeHash)}`),

    /**
     * Fetches the full cross-app context for a store.
     *
     * `currentApp` identifies the calling app so Platform API can include
     * eligibility data specific to that app in the response.
     */
    getStoreContext: async (storeHash: string, currentApp: string) =>
      request<{ context: PlatformStoreContext }>(
        `/stores/${encodeURIComponent(storeHash)}/context?currentApp=${encodeURIComponent(currentApp)}`,
      ),

    /** Fetches the subscription snapshot for one app/store combination. */
    getSubscription: async (storeHash: string, appSlug: string) =>
      request<{ subscription: SubscriptionRecord }>(
        `/stores/${encodeURIComponent(storeHash)}/subscription?app=${encodeURIComponent(appSlug)}`,
      ),

    /** Marks an install as uninstalled without deleting the record (preserves billing history). */
    markUninstalled: async (appSlug: string, storeHash: string) =>
      request<{ install: InstallRecord }>(
        `/installs/${encodeURIComponent(appSlug)}/${encodeURIComponent(storeHash)}/uninstall`,
        {
          method: 'POST',
        },
      ),

    /**
     * Upserts an install record for the given app/store combination.
     * Called on the OAuth callback, app open, and whenever install metadata changes.
     */
    upsertInstall: async (appSlug: string, storeHash: string, input: UpsertInstallInput) =>
      request<{ install: InstallRecord }>(
        `/installs/${encodeURIComponent(appSlug)}/${encodeURIComponent(storeHash)}`,
        {
          body: JSON.stringify(input),
          method: 'PUT',
        },
      ),

    /**
     * Upserts a subscription snapshot for the given app/store combination.
     * Called from billing webhook handlers after processing a BC subscription event.
     */
    upsertSubscription: async (
      appSlug: string,
      storeHash: string,
      input: UpsertSubscriptionInput,
    ) =>
      request<{ subscription: SubscriptionRecord }>(
        `/subscriptions/${encodeURIComponent(appSlug)}/${encodeURIComponent(storeHash)}`,
        {
          body: JSON.stringify(input),
          method: 'PUT',
        },
      ),

    /**
     * Bulk-upserts channel snapshots for the given app/store combination.
     * Called after fetching the store's channel list from the BC API to keep
     * Platform API's channel data current.
     */
    upsertChannelSnapshots: async (
      appSlug: string,
      storeHash: string,
      input: UpsertChannelSnapshotInput,
    ) =>
      request<{ channels: ChannelSnapshotRecord[] }>(
        `/channels/${encodeURIComponent(appSlug)}/${encodeURIComponent(storeHash)}`,
        {
          body: JSON.stringify(input),
          method: 'PUT',
        },
      ),

    /** Submits an aggregated per-store usage summary to the internal metrics endpoint. */
    upsertUsageSummary: async (input: UpsertUsageSummaryInput) =>
      request<{ summary: unknown }>('/internal/usage-summary', {
        body: JSON.stringify(input),
        method: 'POST',
      }),
  }
}

/** Inferred type of the object returned by `createPlatformClient`. */
export type PlatformClient = ReturnType<typeof createPlatformClient>
