/**
 * Postgres-backed state store for the BigCommerce Unified Billing test server.
 *
 * `StateStore` is the single source of truth for all billing state: checkouts,
 * subscriptions, webhook deliveries, and audit events. Every mutation goes
 * through a transaction to maintain consistency (e.g. creating a checkout and
 * its event log entry atomically).
 *
 * The class is intentionally structured as a thin data-access layer — all
 * business logic (ID generation, status transitions, period calculations) lives
 * here rather than in the route handlers, so it can be exercised by unit tests
 * without spinning up an HTTP server.
 *
 * IDs are stored as raw values (without the `bc/account/…` namespace prefix).
 * The GraphQL layer in `graphql.ts` adds namespace prefixes on the way out and
 * strips them on the way in.
 */
import { randomUUID } from "node:crypto";

import { Pool, PoolClient } from "pg";

import {
  BillingEventRecord,
  CheckoutRecord,
  CreateCheckoutInput,
  SeedSubscriptionInput,
  StateShape,
  SubscriptionsPage,
  SubscriptionRecord,
  WebhookDeliveryRecord,
} from "./types";

/** Union of pool and single-client so transactional and non-transactional helpers share one type. */
type DbClient = Pool | PoolClient;

/** Returns a new Date offset from `base` by the given number of whole days. */
function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Converts a DB value to an ISO 8601 string, or null when absent.
 * Postgres drivers return Date objects for timestamp columns; the string branch
 * handles values that have already been serialized (e.g. from JSON blobs).
 */
function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Like `toIso` but always returns a string, falling back to the current
 * timestamp. Used for non-nullable fields that should never be absent in a
 * well-formed row.
 */
function requireIso(value: Date | string): string {
  return toIso(value) ?? new Date().toISOString();
}

/**
 * Coerces a DB money value to a string.
 * Postgres NUMERIC columns come back as strings from the driver, but the
 * older file-based state format stored them as numbers — handle both.
 */
function moneyToString(value: unknown): string {
  if (typeof value === "number") {
    return String(value);
  }

  return typeof value === "string" ? value : "0";
}

/**
 * Guards against unknown status values in DB rows, defaulting to ACTIVE.
 * This prevents the server from crashing if the DB contains a status value
 * that was valid in a previous schema version but has since been removed.
 */
function normalizeStatus(value: unknown): SubscriptionRecord["status"] {
  if (
    value === "ACTIVE" ||
    value === "CANCELLED" ||
    value === "PAST_DUE" ||
    value === "SUSPENDED" ||
    value === "TRIALING"
  ) {
    return value;
  }

  return "ACTIVE";
}

/**
 * Guards against unknown checkout status values, defaulting to PENDING.
 * COMPLETE and COMPLETED are both accepted because the real BC API has used
 * both spellings; either is treated as a completed checkout.
 */
function normalizeCheckoutStatus(value: unknown): CheckoutRecord["status"] {
  if (
    value === "PENDING" ||
    value === "COMPLETE" ||
    value === "COMPLETED" ||
    value === "ABANDONED" ||
    value === "EXPIRED"
  ) {
    return value;
  }

  return "PENDING";
}

/**
 * Generates a globally-namespaced checkout ID matching the real BC format.
 * The bare UUID is used as the `checkoutId` query param in the checkout URL.
 */
function makeCheckoutId(): string {
  return `bc/account/checkout/${randomUUID()}`;
}

/** Generates a globally-namespaced subscription ID matching the real BC format. */
function makeSubscriptionId(): string {
  return `bc/account/subscription/${randomUUID()}`;
}

/**
 * Encodes a pagination cursor for a subscription as a base64url string.
 *
 * The cursor encodes `[updatedAtMs, id]` — a composite sort key that matches
 * the ORDER BY clause used in `listSubscriptions`. This ensures that cursors
 * remain stable even if `updatedAt` collides across multiple rows.
 */
function encodeCursor(subscription: SubscriptionRecord): string {
  return Buffer.from(
    JSON.stringify([new Date(subscription.updatedAt).getTime(), subscription.id]),
  ).toString("base64url");
}

/** Maps a raw Postgres result row to a typed `CheckoutRecord`. */
function checkoutFromRow(row: Record<string, unknown>): CheckoutRecord {
  return {
    id: String(row.id),
    status: normalizeCheckoutStatus(row.status),
    checkoutUrl: String(row.checkoutUrl),
    redirectUrl: String(row.redirectUrl),
    accountId: String(row.accountId),
    scopeId: String(row.scopeId),
    scopeType: "STORE",
    productId: String(row.productId),
    productLevel: String(row.productLevel),
    billingInterval: row.billingInterval as CheckoutRecord["billingInterval"],
    priceValue: moneyToString(row.priceValue),
    currencyCode: String(row.currencyCode),
    subscriptionId: row.subscriptionId ? String(row.subscriptionId) : null,
    description: String(row.description),
    trialDays: typeof row.trialDays === "number" ? row.trialDays : null,
    requestJson: row.requestJson,
    responseJson: row.responseJson,
    completionJson: row.completionJson,
    expiresAt: row.expiresAt ? requireIso(row.expiresAt as Date | string) : undefined,
    createdAt: requireIso(row.createdAt as Date | string),
    updatedAt: requireIso(row.updatedAt as Date | string),
  };
}

/**
 * Maps a raw Postgres result row to a typed `SubscriptionRecord`.
 *
 * `createdAt` falls back to `activationDate` because older schema versions did
 * not have a separate `createdAt` column and the activation date is the
 * closest semantic equivalent.
 */
function subscriptionFromRow(row: Record<string, unknown>): SubscriptionRecord {
  return {
    id: String(row.id),
    accountId: String(row.accountId),
    activationDate: requireIso(row.activationDate as Date | string),
    billingInterval: row.billingInterval as SubscriptionRecord["billingInterval"],
    createdAt: requireIso((row.createdAt ?? row.activationDate) as Date | string),
    currentPeriodEnd: toIso(row.currentPeriodEnd as Date | string | null),
    updatedAt: requireIso(row.updatedAt as Date | string),
    status: normalizeStatus(row.status),
    scopeId: String(row.scopeId),
    scopeType: "STORE",
    pricePerInterval: {
      value: moneyToString(row.priceValue),
      currencyCode: String(row.currencyCode),
    },
    product: {
      id: String(row.productId),
      type: "APPLICATION",
      productLevel: String(row.productLevel),
    },
    cancelledAt: toIso(row.cancelledAt as Date | string | null),
    trialEndsAt: toIso(row.trialEndsAt as Date | string | null),
  };
}

/** Maps a raw Postgres result row to a typed `BillingEventRecord`. */
function eventFromRow(row: Record<string, unknown>): BillingEventRecord {
  return {
    id: Number(row.id),
    type: String(row.type),
    checkoutId: row.checkoutId ? String(row.checkoutId) : null,
    subscriptionId: row.subscriptionId ? String(row.subscriptionId) : null,
    payloadJson: row.payloadJson,
    responseJson: row.responseJson,
    createdAt: requireIso(row.createdAt as Date | string),
  };
}

/** Maps a raw Postgres result row to a typed `WebhookDeliveryRecord`. */
function webhookDeliveryFromRow(row: Record<string, unknown>): WebhookDeliveryRecord {
  return {
    id: Number(row.id),
    subscriptionId: row.subscriptionId ? String(row.subscriptionId) : null,
    storeHash: String(row.storeHash),
    targetUrl: String(row.targetUrl),
    payloadJson: row.payloadJson,
    status: String(row.status),
    attempts: Number(row.attempts),
    nextAttemptAt: requireIso(row.nextAttemptAt as Date | string),
    lastAttemptAt: toIso(row.lastAttemptAt as Date | string | null),
    lastStatusCode:
      row.lastStatusCode === null || row.lastStatusCode === undefined
        ? null
        : Number(row.lastStatusCode),
    lastResponse: row.lastResponse ? String(row.lastResponse) : null,
    createdAt: requireIso(row.createdAt as Date | string),
    updatedAt: requireIso(row.updatedAt as Date | string),
  };
}

/**
 * Postgres-backed state store for all billing entities.
 *
 * All public methods correspond directly to operations exposed through
 * the GraphQL endpoint or admin routes. Private helpers (`transaction`,
 * `ensureStoreScope`, `recordEvent`, etc.) are intentionally kept private
 * to prevent callers from bypassing the consistency invariants built into
 * each public operation.
 */
export class StateStore {
  private pool: Pool;

  /**
   * Creates the connection pool. Throws immediately if `databaseUrl` is
   * empty so that misconfiguration is caught at startup rather than on
   * the first query.
   */
  constructor(private readonly databaseUrl: string) {
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required for the billing test server");
    }

    this.pool = new Pool({
      connectionString: databaseUrl,
    });
  }

  /**
   * Validates that the Postgres schema is reachable and the expected tables
   * exist by issuing a lightweight probe query. Throws if the DB is
   * unreachable or the schema has not been migrated.
   */
  async init(): Promise<void> {
    await this.pool.query('SELECT 1 FROM "MerchantAccount" LIMIT 1');
  }

  /** Drains the connection pool. Called during graceful shutdown. */
  async close(): Promise<void> {
    await this.pool.end();
  }

  /**
   * Returns a snapshot of all checkouts and subscriptions.
   * Expired-but-still-PENDING checkouts are transitioned before the read so
   * the snapshot reflects the current lifecycle state.
   */
  async getState(): Promise<StateShape> {
    await this.expireDuePendingCheckouts();
    const [checkouts, subscriptions] = await Promise.all([
      this.listCheckouts(),
      this.listAllSubscriptions(),
    ]);

    return { checkouts, subscriptions };
  }

  /**
   * Returns all data needed to render the admin dashboard in a single round-trip.
   * Includes recent events and webhook deliveries in addition to the core entities.
   * Limits are capped to keep the dashboard page responsive under large test datasets.
   */
  async getDashboardState(): Promise<{
    checkouts: CheckoutRecord[];
    subscriptions: SubscriptionRecord[];
    events: BillingEventRecord[];
    webhookDeliveries: WebhookDeliveryRecord[];
  }> {
    await this.expireDuePendingCheckouts();
    const [checkouts, subscriptions, events, webhookDeliveries] = await Promise.all([
      this.listCheckouts(100),
      this.listAllSubscriptions(100),
      this.listEvents(150),
      this.listWebhookDeliveries(100),
    ]);

    return { checkouts, subscriptions, events, webhookDeliveries };
  }

  /**
   * Looks up a checkout by its full namespaced ID.
   * Triggers expiry of any overdue PENDING checkouts before the lookup so
   * the returned record always reflects the correct current status.
   */
  async getCheckoutById(checkoutId: string) {
    await this.expireDuePendingCheckouts();
    const result = await this.pool.query('SELECT * FROM "Checkout" WHERE "id" = $1', [
      checkoutId,
    ]);
    return result.rows[0] ? checkoutFromRow(result.rows[0]) : undefined;
  }

  async getSubscriptionById(subscriptionId: string) {
    const result = await this.pool.query('SELECT * FROM "Subscription" WHERE "id" = $1', [
      subscriptionId,
    ]);
    return result.rows[0] ? subscriptionFromRow(result.rows[0]) : undefined;
  }

  /**
   * Implements the ListSubscriptions GraphQL operation with cursor-based
   * pagination.
   *
   * The cursor encodes `[updatedAtMs, id]` and is decoded here to produce a
   * keyset-pagination WHERE clause. Fetching `first + 1` rows lets us detect
   * whether a next page exists without an extra COUNT query.
   *
   * The page size is clamped to 1–50 to match real BC API limits.
   */
  async listSubscriptions(filters: {
    scopeId?: string;
    scopeType?: string;
    productId?: string;
    productType?: string;
    status?: string;
    updatedAfter?: string;
    ids?: string[];
    first?: number;
    after?: string;
  }): Promise<SubscriptionsPage> {
    const values: unknown[] = [];
    const clauses: string[] = [];

    if (filters.scopeId) {
      values.push(filters.scopeId);
      clauses.push(`"scopeId" = $${values.length}`);
    }

    if (filters.productId) {
      values.push(filters.productId);
      clauses.push(`"productId" = $${values.length}`);
    }

    if (filters.productType) {
      values.push(filters.productType);
      clauses.push(`"productType" = $${values.length}`);
    }

    if (filters.scopeType) {
      values.push(filters.scopeType);
      clauses.push(`"scopeType" = $${values.length}`);
    }

    if (filters.status) {
      values.push(filters.status);
      clauses.push(`"status" = $${values.length}`);
    }

    if (filters.updatedAfter) {
      values.push(new Date(filters.updatedAfter));
      clauses.push(`"updatedAt" > $${values.length}`);
    }

    if (filters.ids?.length) {
      values.push(filters.ids);
      clauses.push(`"id" = ANY($${values.length})`);
    }

    if (filters.after) {
      try {
        const [updatedAtMs, id] = JSON.parse(
          Buffer.from(filters.after, "base64url").toString("utf8"),
        ) as [number, string];
        values.push(new Date(updatedAtMs), id);
        clauses.push(
          `("updatedAt" < $${values.length - 1} OR ("updatedAt" = $${values.length - 1} AND "id" < $${values.length}))`,
        );
      } catch {
        throw new Error("Invalid pagination cursor.");
      }
    }

    const first = Math.min(Math.max(filters.first ?? 10, 1), 50);
    values.push(first + 1);

    const result = await this.pool.query(
      `SELECT * FROM "Subscription"
       ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
       ORDER BY "updatedAt" DESC, "id" DESC
       LIMIT $${values.length}`,
      values,
    );

    const subscriptions = result.rows.slice(0, first).map(subscriptionFromRow);
    const cursors = subscriptions.map(encodeCursor);
    return {
      subscriptions,
      pageInfo: {
        hasNextPage: result.rows.length > first,
        hasPreviousPage: Boolean(filters.after),
        startCursor: cursors[0] ?? null,
        endCursor: cursors.at(-1) ?? null,
      },
    };
  }

  /**
   * Persists a new PENDING checkout and its corresponding audit event in a
   * single transaction.
   *
   * The `checkoutUrl` uses only the bare UUID (not the full namespaced ID) as
   * the `checkoutId` query parameter — this matches the URL format produced by
   * the real BC checkout page.
   *
   * The `responseJson` blob is stored at creation time so the admin dashboard
   * can show exactly what was returned to the caller.
   *
   * @param input - Normalized checkout input (namespace prefixes already stripped).
   * @param baseUrl - Server base URL used to build the `checkoutUrl`.
   * @param requestJson - Raw GraphQL request body, stored for audit purposes.
   */
  async createCheckout(
    input: CreateCheckoutInput,
    baseUrl: string,
    requestJson: unknown,
  ): Promise<CheckoutRecord> {
    return this.transaction(async (client) => {
      // ensureStoreScope also strips namespace prefixes internally.
      await this.ensureStoreScope(client, input.accountId, input.scope.id);

      // Normalise to raw values before storing — graphql.ts already strips prefixes
      // from items-array inputs but the flat format may come through with raw values
      // already, so strip defensively.
      const rawAccountId = input.accountId.startsWith("bc/account/account/")
        ? input.accountId.slice("bc/account/account/".length)
        : input.accountId;
      const rawScopeId = input.scope.id.startsWith("bc/account/scope/")
        ? input.scope.id.slice("bc/account/scope/".length)
        : input.scope.id;
      const rawProductId = input.product.id.startsWith("bc/account/product/")
        ? input.product.id.slice("bc/account/product/".length)
        : input.product.id;

      const checkoutId = makeCheckoutId();
      const now = new Date();
      const expiresAt = addDays(now, 1);

      // Real BC checkout URL uses the bare UUID as the checkoutId query param.
      const uuid = checkoutId.split("/").at(-1)!;
      const checkoutUrl = `${baseUrl}/checkout?checkoutId=${uuid}`;
      // Store the response JSON with namespaced IDs (matches what graphql.ts emits).
      const responseJson = {
        data: {
          checkout: {
            createCheckout: {
              checkout: {
                id: checkoutId,
                status: "PENDING",
                checkoutUrl,
                accountId: `bc/account/account/${rawAccountId}`,
                items: {
                  edges: [
                    {
                      node: {
                        subscriptionId: input.subscriptionId ?? null,
                        status: "PENDING",
                        product: {
                          id: `bc/account/product/${rawProductId}`,
                          type: input.product.type,
                          productLevel: input.product.productLevel,
                        },
                        scope: {
                          id: `bc/account/scope/${rawScopeId}`,
                          type: input.scope.type,
                        },
                        pricingPlan: input.pricingPlan,
                        redirectUrl: input.redirectUrl,
                        description: input.description,
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      };

      await client.query(
        `INSERT INTO "Checkout" (
          "id", "status", "checkoutUrl", "redirectUrl", "accountId", "scopeId",
          "scopeType", "productId", "productType", "productLevel", "billingInterval",
          "priceValue", "currencyCode", "subscriptionId", "description", "trialDays",
          "requestJson", "responseJson", "expiresAt", "updatedAt"
        ) VALUES (
          $1, 'PENDING', $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16::jsonb, $17::jsonb, $18, $19
        )`,
        [
          checkoutId,
          checkoutUrl,
          input.redirectUrl,
          rawAccountId,
          rawScopeId,
          input.scope.type,
          rawProductId,
          input.product.type,
          input.product.productLevel,
          input.pricingPlan.interval,
          input.pricingPlan.price.value,
          input.pricingPlan.price.currencyCode,
          input.subscriptionId ?? null,
          input.description,
          input.pricingPlan.trialDays ?? null,
          JSON.stringify(requestJson),
          JSON.stringify(responseJson),
          expiresAt,
          now,
        ],
      );

      await this.recordEvent(client, "checkout.created", {
        checkoutId,
        request: requestJson,
        response: responseJson,
      }, checkoutId);

      const checkout = await this.getCheckoutByIdWithClient(client, checkoutId);
      if (!checkout) {
        throw new Error("Checkout was not persisted");
      }
      return checkout;
    });
  }

  /**
   * Marks a PENDING checkout as ABANDONED.
   * Idempotent: if the checkout is already in a terminal state, returns the
   * current record unchanged without writing anything to the DB.
   */
  async abandonCheckout(checkoutId: string) {
    return this.transaction(async (client) => {
      const checkout = await this.getCheckoutByIdWithClient(client, checkoutId);
      if (!checkout) {
        return undefined;
      }

      let updated = checkout;
      if (checkout.status === "PENDING") {
        const now = new Date();
        const completionJson = { status: "ABANDONED", completedAt: now.toISOString() };
        await client.query(
          `UPDATE "Checkout"
           SET "status" = 'ABANDONED', "completionJson" = $2::jsonb, "updatedAt" = $3
           WHERE "id" = $1`,
          [checkoutId, JSON.stringify(completionJson), now],
        );
        await this.recordEvent(client, "checkout.abandoned", completionJson, checkoutId);
        updated = (await this.getCheckoutByIdWithClient(client, checkoutId)) ?? checkout;
      }

      return updated;
    });
  }

  /**
   * Marks a PENDING checkout as EXPIRED.
   * Only PENDING checkouts can be expired; terminal states are returned as-is.
   */
  async expireCheckout(checkoutId: string) {
    return this.transaction(async (client) => {
      const checkout = await this.getCheckoutByIdWithClient(client, checkoutId);
      if (!checkout) {
        return undefined;
      }

      if (checkout.status !== "PENDING") {
        return checkout;
      }

      const now = new Date();
      const completionJson = { status: "EXPIRED", completedAt: now.toISOString() };
      await client.query(
        `UPDATE "Checkout"
         SET "status" = 'EXPIRED', "completionJson" = $2::jsonb, "updatedAt" = $3
         WHERE "id" = $1`,
        [checkoutId, JSON.stringify(completionJson), now],
      );
      await this.recordEvent(client, "checkout.expired", completionJson, checkoutId);
      return this.getCheckoutByIdWithClient(client, checkoutId);
    });
  }

  /**
   * Approves a PENDING checkout, creating or updating the associated subscription.
   *
   * Two scenarios:
   * 1. New subscription — `checkout.subscriptionId` is null: a new subscription
   *    is inserted with status TRIALING (when a trial is configured) or ACTIVE.
   * 2. Plan upgrade — `checkout.subscriptionId` is set: the existing subscription
   *    row is updated in-place with the new plan details.
   *
   * The checkout is expired instead of approved if its `expiresAt` has passed
   * by the time approval is attempted — this mirrors real BC behaviour where
   * a merchant can only complete a checkout within the validity window.
   *
   * @returns The updated checkout and subscription, or undefined if not found.
   */
  async approveCheckout(checkoutId: string, defaultPeriodDays: number) {
    return this.transaction(async (client) => {
      const checkout = await this.getCheckoutByIdWithClient(client, checkoutId);
      if (!checkout) {
        return undefined;
      }

      let subscription = checkout.subscriptionId
        ? await this.getSubscriptionByIdWithClient(client, checkout.subscriptionId)
        : undefined;

      if (checkout.status !== "PENDING") {
        return { checkout, subscription };
      }

      // If the checkout has passed its expiry window, expire it instead of
      // approving — matches real BC behaviour where the merchant must complete
      // the checkout before it times out.
      if (checkout.expiresAt && new Date(checkout.expiresAt).getTime() <= Date.now()) {
        const expired = await this.expireCheckoutInTransaction(client, checkoutId);
        return { checkout: expired ?? checkout, subscription };
      }

      if (checkout.subscriptionId && !subscription) {
        throw new Error(`Subscription ${checkout.subscriptionId} not found`);
      }

      const now = new Date();
      const trialEndsAt = checkout.trialDays ? addDays(now, checkout.trialDays) : null;
      const currentPeriodEnd = addDays(now, defaultPeriodDays);
      const status = trialEndsAt ? "TRIALING" : "ACTIVE";

      if (subscription) {
        await client.query(
          `UPDATE "Subscription"
           SET "accountId" = $2, "billingInterval" = $3, "currentPeriodEnd" = $4,
             "updatedAt" = $5, "status" = $6, "scopeId" = $7, "scopeType" = $8,
             "priceValue" = $9, "currencyCode" = $10, "productId" = $11,
             "productType" = 'APPLICATION', "productLevel" = $12,
             "cancelledAt" = NULL, "trialEndsAt" = $13
           WHERE "id" = $1`,
          [
            subscription.id,
            checkout.accountId,
            checkout.billingInterval,
            currentPeriodEnd,
            now,
            status,
            checkout.scopeId,
            checkout.scopeType,
            checkout.priceValue,
            checkout.currencyCode,
            checkout.productId,
            checkout.productLevel,
            trialEndsAt,
          ],
        );
      } else {
        const subscriptionId = makeSubscriptionId();
        await client.query(
          `INSERT INTO "Subscription" (
            "id", "accountId", "activationDate", "billingInterval", "currentPeriodEnd",
            "updatedAt", "status", "scopeId", "scopeType", "priceValue", "currencyCode",
            "productId", "productType", "productLevel", "cancelledAt", "trialEndsAt"
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'APPLICATION', $13, NULL, $14
          )`,
          [
            subscriptionId,
            checkout.accountId,
            now,
            checkout.billingInterval,
            currentPeriodEnd,
            now,
            status,
            checkout.scopeId,
            checkout.scopeType,
            checkout.priceValue,
            checkout.currencyCode,
            checkout.productId,
            checkout.productLevel,
            trialEndsAt,
          ],
        );
        checkout.subscriptionId = subscriptionId;
      }

      const completionJson = {
        status: "COMPLETE",
        completedAt: now.toISOString(),
        subscriptionId: checkout.subscriptionId,
      };
      await client.query(
        `UPDATE "Checkout"
         SET "status" = 'COMPLETE', "subscriptionId" = $2,
           "completionJson" = $3::jsonb, "updatedAt" = $4
         WHERE "id" = $1`,
        [checkoutId, checkout.subscriptionId, JSON.stringify(completionJson), now],
      );

      await this.recordEvent(
        client,
        "checkout.approved",
        completionJson,
        checkoutId,
        checkout.subscriptionId ?? undefined,
      );

      const updatedCheckout = await this.getCheckoutByIdWithClient(client, checkoutId);
      subscription = checkout.subscriptionId
        ? await this.getSubscriptionByIdWithClient(client, checkout.subscriptionId)
        : undefined;

      return {
        checkout: updatedCheckout ?? checkout,
        subscription,
      };
    });
  }

  /**
   * Cancels a subscription according to the configured cancel mode.
   *
   * Cancel modes:
   * - `immediate`: `cancelledAt` is set to now; status transitions to CANCELLED
   *   immediately.
   * - `period_end`: `cancelledAt` is set to `currentPeriodEnd`; the subscription
   *   stays in its current status until the lifecycle worker detects the
   *   cancellation date and flips it to CANCELLED.
   *
   * Trials always cancel immediately regardless of mode — there is no useful
   * concept of "cancel at period end" for a free trial.
   *
   * Already-CANCELLED subscriptions throw rather than silently no-op so that
   * callers can surface the error to the developer.
   */
  async cancelSubscription(
    subscriptionId: string,
    mode: "period_end" | "immediate",
    defaultPeriodDays: number,
  ) {
    return this.transaction(async (client) => {
      const subscription = await this.getSubscriptionByIdWithClient(client, subscriptionId);
      if (!subscription) {
        return undefined;
      }

      if (subscription.status === "CANCELLED") {
        throw new Error("Subscription is already cancelled.");
      }

      const now = new Date();
      const currentPeriodEnd = subscription.currentPeriodEnd
        ? new Date(subscription.currentPeriodEnd)
        : addDays(now, defaultPeriodDays);
      const isTrial = subscription.status === "TRIALING";
      // Trials always cancel immediately — period_end has no meaning during a trial.
      const cancelledAt = mode === "immediate" || isTrial ? now : currentPeriodEnd;
      // Transition to CANCELLED immediately when cancelledAt is in the past or now;
      // otherwise let the lifecycle worker handle the deferred transition.
      const status = cancelledAt.getTime() <= Date.now() ? "CANCELLED" : subscription.status;

      await client.query(
        `UPDATE "Subscription"
         SET "updatedAt" = $2, "cancelledAt" = $3, "status" = $4
         WHERE "id" = $1`,
        [subscriptionId, now, cancelledAt, status],
      );

      await this.recordEvent(
        client,
        "subscription.cancelled",
        { mode, subscriptionId, cancelledAt: cancelledAt.toISOString() },
        undefined,
        subscriptionId,
      );

      return {
        subscription: await this.getSubscriptionByIdWithClient(client, subscriptionId),
        cancelledAt: cancelledAt.toISOString(),
      };
    });
  }

  /**
   * Directly inserts a subscription into the DB, bypassing the checkout flow.
   *
   * Used by the admin API (`POST /admin/subscriptions/seed`) to set up specific
   * test preconditions without needing to simulate a full checkout. The
   * application ID is sourced from `RuntimeConfig` rather than the request so
   * that seeded subscriptions are always associated with the configured app.
   */
  async seedSubscription(
    input: SeedSubscriptionInput,
    applicationId: string,
    defaultPeriodDays: number,
  ) {
    return this.transaction(async (client) => {
      await this.ensureStoreScope(client, input.accountId, input.scopeId);
      const now = new Date();
      const subscriptionId = makeSubscriptionId();
      const currentPeriodEnd = input.currentPeriodEnd
        ? new Date(input.currentPeriodEnd)
        : addDays(now, defaultPeriodDays);
      const trialEndsAt = input.trialEndsAt ? new Date(input.trialEndsAt) : null;
      const status = input.status ?? (trialEndsAt ? "TRIALING" : "ACTIVE");

      await client.query(
        `INSERT INTO "Subscription" (
          "id", "accountId", "activationDate", "billingInterval", "currentPeriodEnd",
          "updatedAt", "status", "scopeId", "scopeType", "priceValue", "currencyCode",
          "productId", "productType", "productLevel", "cancelledAt", "trialEndsAt"
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, 'STORE', $9, $10, $11, 'APPLICATION', $12, NULL, $13
        )`,
        [
          subscriptionId,
          input.accountId,
          now,
          input.billingInterval,
          currentPeriodEnd,
          now,
          status,
          input.scopeId,
          input.price,
          input.currencyCode,
          applicationId,
          input.productLevel,
          trialEndsAt,
        ],
      );

      await this.recordEvent(
        client,
        "subscription.seeded",
        { input, subscriptionId },
        undefined,
        subscriptionId,
      );

      return this.getSubscriptionByIdWithClient(client, subscriptionId);
    });
  }

  /**
   * Processes time-based subscription lifecycle transitions and returns all
   * subscriptions that changed state so that the caller can dispatch webhooks.
   *
   * Three classes of transitions are handled in order:
   * 1. **Trial expiry** — TRIALING subscriptions whose `trialEndsAt` has passed
   *    transition to ACTIVE and have `trialEndsAt` cleared.
   * 2. **Deferred cancellation** — subscriptions with a non-null `cancelledAt`
   *    that has passed transition to CANCELLED (regardless of current status).
   * 3. **Period renewal** — ACTIVE subscriptions with no pending cancellation
   *    whose `currentPeriodEnd` has passed advance to the next period.
   *
   * The `ONCE` billing interval has no renewal entry in `intervalDays` and is
   * intentionally skipped — one-time charges do not renew.
   */
  async processLifecycle(): Promise<SubscriptionRecord[]> {
    const changed: SubscriptionRecord[] = [];
    const now = new Date();

    // Trial expired: TRIALING → ACTIVE, clear trialEndsAt
    const trialExpired = await this.pool.query<{ id: string }>(
      `SELECT "id" FROM "Subscription"
       WHERE "status" = 'TRIALING' AND "trialEndsAt" IS NOT NULL AND "trialEndsAt" <= $1`,
      [now],
    );
    for (const row of trialExpired.rows) {
      await this.pool.query(
        `UPDATE "Subscription" SET "status" = 'ACTIVE', "trialEndsAt" = NULL, "updatedAt" = $2 WHERE "id" = $1`,
        [row.id, now],
      );
      await this.recordEvent(this.pool, "subscription.trial_ended", { subscriptionId: row.id }, undefined, row.id);
      const sub = await this.getSubscriptionById(row.id);
      if (sub) changed.push(sub);
    }

    // Cancellation effective: cancelledAt reached → CANCELLED
    const cancellationDue = await this.pool.query<{ id: string }>(
      `SELECT "id" FROM "Subscription"
       WHERE "status" NOT IN ('CANCELLED') AND "cancelledAt" IS NOT NULL AND "cancelledAt" <= $1`,
      [now],
    );
    for (const row of cancellationDue.rows) {
      await this.pool.query(
        `UPDATE "Subscription" SET "status" = 'CANCELLED', "updatedAt" = $2 WHERE "id" = $1`,
        [row.id, now],
      );
      await this.recordEvent(this.pool, "subscription.cancelled_effective", { subscriptionId: row.id }, undefined, row.id);
      const sub = await this.getSubscriptionById(row.id);
      if (sub) changed.push(sub);
    }

    // Period renewal: ACTIVE with currentPeriodEnd reached and no pending cancellation
    const intervalDays: Record<string, number> = {
      MONTH: 30, ANNUAL: 365, QUARTER: 90, SEMIANNUAL: 180,
    };
    const renewalDue = await this.pool.query<{ id: string; billingInterval: string; currentPeriodEnd: Date }>(
      `SELECT "id", "billingInterval", "currentPeriodEnd" FROM "Subscription"
       WHERE "status" = 'ACTIVE' AND "currentPeriodEnd" IS NOT NULL AND "currentPeriodEnd" <= $1 AND "cancelledAt" IS NULL`,
      [now],
    );
    for (const row of renewalDue.rows) {
      const days = intervalDays[row.billingInterval];
      if (!days) continue; // ONCE — no renewal
      const newPeriodEnd = addDays(new Date(row.currentPeriodEnd), days);
      await this.pool.query(
        `UPDATE "Subscription" SET "currentPeriodEnd" = $2, "updatedAt" = $3 WHERE "id" = $1`,
        [row.id, newPeriodEnd, now],
      );
      await this.recordEvent(this.pool, "subscription.period_renewed", { subscriptionId: row.id, newPeriodEnd }, undefined, row.id);
      const sub = await this.getSubscriptionById(row.id);
      if (sub) changed.push(sub);
    }

    return changed;
  }

  /**
   * Updates one or more date fields on a subscription.
   *
   * Used by the admin dashboard to manually manipulate dates for testing
   * specific lifecycle scenarios (e.g. set `currentPeriodEnd` to now to
   * immediately trigger a renewal on the next lifecycle tick, or set
   * `cancelledAt` to a past time to test CANCELLED webhook dispatch).
   *
   * Only fields present in `dates` are updated; omitted fields are left
   * unchanged. Passing an empty string for a date field clears it to NULL.
   */
  async updateSubscriptionDates(
    subscriptionId: string,
    dates: { currentPeriodEnd?: string; trialEndsAt?: string; cancelledAt?: string },
  ): Promise<SubscriptionRecord | undefined> {
    const now = new Date();
    const sets: string[] = ['"updatedAt" = $2'];
    const values: unknown[] = [subscriptionId, now];

    if (dates.currentPeriodEnd !== undefined) {
      values.push(dates.currentPeriodEnd ? new Date(dates.currentPeriodEnd) : null);
      sets.push(`"currentPeriodEnd" = $${values.length}`);
    }
    if (dates.trialEndsAt !== undefined) {
      values.push(dates.trialEndsAt ? new Date(dates.trialEndsAt) : null);
      sets.push(`"trialEndsAt" = $${values.length}`);
    }
    if (dates.cancelledAt !== undefined) {
      values.push(dates.cancelledAt ? new Date(dates.cancelledAt) : null);
      sets.push(`"cancelledAt" = $${values.length}`);
    }

    await this.pool.query(
      `UPDATE "Subscription" SET ${sets.join(", ")} WHERE "id" = $1`,
      values,
    );
    await this.recordEvent(
      this.pool,
      "subscription.dates_updated",
      { subscriptionId, dates },
      undefined,
      subscriptionId,
    );
    return this.getSubscriptionById(subscriptionId);
  }

  /**
   * Directly sets the status of a subscription without triggering lifecycle logic.
   * Used by the admin dashboard to put a subscription into any state for testing
   * (e.g. PAST_DUE, SUSPENDED) that would normally require specific platform events.
   */
  async updateSubscriptionStatus(subscriptionId: string, status: SubscriptionRecord["status"]) {
    return this.transaction(async (client) => {
      const now = new Date();
      await client.query(
        `UPDATE "Subscription" SET "status" = $2, "updatedAt" = $3 WHERE "id" = $1`,
        [subscriptionId, status, now],
      );
      await this.recordEvent(
        client,
        "subscription.status_changed",
        { subscriptionId, status },
        undefined,
        subscriptionId,
      );
      return this.getSubscriptionByIdWithClient(client, subscriptionId);
    });
  }

  /**
   * Returns true if the given scope has ever had a trial for the specified product.
   *
   * Used to enforce the `trialRepeatPolicy === "block"` mode: BC does not allow
   * a store to claim multiple free trials for the same app, and this check
   * replicates that constraint locally. The detection criterion is the presence
   * of a subscription row with a non-null `trialEndsAt` for the scope/product
   * combination (even if the subscription was later cancelled).
   */
  async hasTrialHistory(filters: {
    scopeId: string;
    productId: string;
    productType: string;
  }): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM "Subscription"
       WHERE "scopeId" = $1 AND "productId" = $2 AND "productType" = $3
         AND "trialEndsAt" IS NOT NULL
       LIMIT 1`,
      [filters.scopeId, filters.productId, filters.productType],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Truncates all billing tables and resets their auto-increment sequences.
   * Used by the admin dashboard's "Reset all" button to wipe state between
   * test runs. CASCADE handles FK-ordered deletion automatically.
   */
  async reset() {
    await this.pool.query('TRUNCATE "BillingEvent", "Checkout", "Subscription", "StoreScope", "MerchantAccount" RESTART IDENTITY CASCADE');
    return this.getState();
  }

  async listEvents(limit = 100): Promise<BillingEventRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM "BillingEvent" ORDER BY "createdAt" DESC, "id" DESC LIMIT $1',
      [limit],
    );
    return result.rows.map(eventFromRow);
  }

  async listWebhookDeliveries(limit = 100): Promise<WebhookDeliveryRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM "WebhookDelivery" ORDER BY "createdAt" DESC, "id" DESC LIMIT $1',
      [limit],
    );
    return result.rows.map(webhookDeliveryFromRow);
  }

  /**
   * Creates a new webhook delivery record in the DB with an initial status of
   * `pending`. The `signedPayload` (JWT) is stored so that the retry worker
   * can re-send without re-signing.
   */
  async createWebhookDelivery(input: {
    subscriptionId?: string;
    storeHash: string;
    targetUrl: string;
    payload: unknown;
    signedPayload: string;
  }): Promise<WebhookDeliveryRecord> {
    const result = await this.pool.query(
      `INSERT INTO "WebhookDelivery"
       ("subscriptionId", "storeHash", "targetUrl", "payloadJson", "signedPayload", "updatedAt")
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING *`,
      [
        input.subscriptionId ?? null,
        input.storeHash,
        input.targetUrl,
        JSON.stringify(input.payload),
        input.signedPayload,
        new Date(),
      ],
    );
    return webhookDeliveryFromRow(result.rows[0]);
  }

  /**
   * Returns pending or previously-failed deliveries whose `nextAttemptAt` has
   * arrived, ordered by `nextAttemptAt ASC` so the oldest attempts go first.
   * The result type extends `WebhookDeliveryRecord` with `signedPayload` because
   * the base record omits that field (it is not surfaced in the admin UI).
   */
  async listDueWebhookDeliveries(limit = 10): Promise<Array<WebhookDeliveryRecord & { signedPayload: string }>> {
    const result = await this.pool.query(
      `SELECT * FROM "WebhookDelivery"
       WHERE "status" IN ('pending', 'failed') AND "nextAttemptAt" <= $1
       ORDER BY "nextAttemptAt" ASC, "id" ASC
       LIMIT $2`,
      [new Date(), limit],
    );
    return result.rows.map((row) => ({
      ...webhookDeliveryFromRow(row),
      signedPayload: String(row.signedPayload),
    }));
  }

  /**
   * Records the outcome of a webhook delivery attempt and schedules the next
   * retry when the delivery failed.
   *
   * The retry schedule uses exponential backoff capped at 48 hours:
   *   `delay = min(48h, 2^min(attempts, 8)) minutes`
   *
   * On success, `nextAttemptAt` is set to a sentinel far-future date
   * (9999-12-31) to prevent the retry worker from ever picking it up again —
   * this is simpler than adding a separate `delivered` filter index.
   *
   * Response bodies are truncated at 2000 characters to guard against
   * accidentally storing large HTML error pages in the DB.
   */
  async markWebhookDeliveryAttempt(
    deliveryId: number,
    result: { ok: boolean; statusCode: number; responseBody: string },
  ): Promise<void> {
    const current = await this.pool.query<{ attempts: number }>(
      'SELECT "attempts" FROM "WebhookDelivery" WHERE "id" = $1',
      [deliveryId],
    );
    const attempts = current.rows[0]?.attempts ?? 0;
    const nextAttemptAt = new Date(
      Date.now() + Math.min(48 * 60, 2 ** Math.min(8, attempts)) * 60 * 1000,
    );
    await this.pool.query(
      `UPDATE "WebhookDelivery"
       SET "status" = $2, "attempts" = "attempts" + 1, "lastAttemptAt" = $3,
         "lastStatusCode" = $4, "lastResponse" = $5, "nextAttemptAt" = $6, "updatedAt" = $3
       WHERE "id" = $1`,
      [
        deliveryId,
        result.ok ? "delivered" : "failed",
        new Date(),
        result.statusCode,
        result.responseBody.slice(0, 2000),
        result.ok ? new Date("9999-12-31T00:00:00.000Z") : nextAttemptAt,
      ],
    );
  }

  /**
   * Writes a `webhook.sent` event to the audit log with the full payload and
   * server response. Kept separate from `markWebhookDeliveryAttempt` so the
   * event log records both the delivery tracking data and the raw exchange.
   */
  async recordWebhookResult(
    payload: unknown,
    response: unknown,
    subscriptionId?: string,
  ): Promise<void> {
    await this.recordEvent(
      this.pool,
      "webhook.sent",
      payload,
      undefined,
      subscriptionId,
      response,
    );
  }

  /**
   * Finds all PENDING checkouts whose `expiresAt` has passed and expires them.
   * Called lazily before any read that could surface stale PENDING checkouts
   * to consumers (e.g. `getCheckoutById`, `getState`), ensuring the returned
   * state is always consistent with real BC behaviour where expired checkouts
   * auto-transition.
   */
  async expireDuePendingCheckouts(): Promise<void> {
    const due = await this.pool.query<{ id: string }>(
      `SELECT "id" FROM "Checkout"
       WHERE "status" = 'PENDING' AND "expiresAt" <= $1`,
      [new Date()],
    );

    for (const row of due.rows) {
      await this.expireCheckout(row.id);
    }
  }

  private async listCheckouts(limit = 100): Promise<CheckoutRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM "Checkout" ORDER BY "createdAt" DESC LIMIT $1',
      [limit],
    );
    return result.rows.map(checkoutFromRow);
  }

  private async listAllSubscriptions(limit = 100): Promise<SubscriptionRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM "Subscription" ORDER BY "updatedAt" DESC LIMIT $1',
      [limit],
    );
    return result.rows.map(subscriptionFromRow);
  }

  /**
   * Upserts the `MerchantAccount` and `StoreScope` rows required as FK
   * parents of any Checkout or Subscription.
   *
   * The check that a scope belongs to only one account enforces the BC
   * invariant that a store hash (scopeId) cannot be associated with multiple
   * partner accounts — an attempt to do so throws, preventing data corruption
   * in multi-account test setups.
   *
   * Namespace prefixes are stripped before storing because the DB holds raw
   * values and the GraphQL layer is responsible for adding them on the way out.
   */
  private async ensureStoreScope(
    client: DbClient,
    accountId: string,
    scopeId: string,
  ): Promise<void> {
    // Strip global ID namespace prefixes — the DB stores raw values.
    const rawAccountId = accountId.startsWith("bc/account/account/")
      ? accountId.slice("bc/account/account/".length)
      : accountId;
    const rawScopeId = scopeId.startsWith("bc/account/scope/")
      ? scopeId.slice("bc/account/scope/".length)
      : scopeId;
    accountId = rawAccountId;
    scopeId = rawScopeId;

    const account = await client.query<{ id: number }>(
      `INSERT INTO "MerchantAccount" ("accountId", "updatedAt")
       VALUES ($1, $2)
       ON CONFLICT ("accountId") DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"
       RETURNING "id"`,
      [accountId, new Date()],
    );

    const existingScope = await client.query<{ merchantAccountId: number }>(
      'SELECT "merchantAccountId" FROM "StoreScope" WHERE "scopeId" = $1',
      [scopeId],
    );

    if (
      existingScope.rows[0] &&
      existingScope.rows[0].merchantAccountId !== account.rows[0].id
    ) {
      throw new Error("Scope does not belong to account.");
    }

    await client.query(
      `INSERT INTO "StoreScope" ("scopeId", "merchantAccountId", "updatedAt")
       VALUES ($1, $2, $3)
       ON CONFLICT ("scopeId") DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"`,
      [scopeId, account.rows[0].id, new Date()],
    );
  }

  private async getCheckoutByIdWithClient(client: DbClient, checkoutId: string) {
    const result = await client.query('SELECT * FROM "Checkout" WHERE "id" = $1', [
      checkoutId,
    ]);
    return result.rows[0] ? checkoutFromRow(result.rows[0]) : undefined;
  }

  private async getSubscriptionByIdWithClient(client: DbClient, subscriptionId: string) {
    const result = await client.query('SELECT * FROM "Subscription" WHERE "id" = $1', [
      subscriptionId,
    ]);
    return result.rows[0] ? subscriptionFromRow(result.rows[0]) : undefined;
  }

  /**
   * Expires a checkout within an already-open transaction.
   * Used by `approveCheckout` to expire an overdue checkout inline rather than
   * requiring a separate round-trip to `expireCheckout` (which would open a
   * nested transaction).
   */
  private async expireCheckoutInTransaction(client: DbClient, checkoutId: string) {
    const now = new Date();
    const completionJson = { status: "EXPIRED", completedAt: now.toISOString() };
    await client.query(
      `UPDATE "Checkout"
       SET "status" = 'EXPIRED', "completionJson" = $2::jsonb, "updatedAt" = $3
       WHERE "id" = $1`,
      [checkoutId, JSON.stringify(completionJson), now],
    );
    await this.recordEvent(client, "checkout.expired", completionJson, checkoutId);
    return this.getCheckoutByIdWithClient(client, checkoutId);
  }

  /**
   * Inserts an audit event into the `BillingEvent` table.
   * Every significant state transition calls this so the admin dashboard
   * can display a complete event timeline for each checkout and subscription.
   *
   * The `response` parameter is optional — it is only meaningful for
   * `webhook.sent` events where we want to record the HTTP response alongside
   * the outbound payload.
   */
  private async recordEvent(
    client: DbClient,
    type: string,
    payload: unknown,
    checkoutId?: string,
    subscriptionId?: string,
    response?: unknown,
  ): Promise<void> {
    await client.query(
      `INSERT INTO "BillingEvent"
       ("type", "checkoutId", "subscriptionId", "payloadJson", "responseJson")
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)`,
      [
        type,
        checkoutId ?? null,
        subscriptionId ?? null,
        JSON.stringify(payload ?? {}),
        response === undefined ? null : JSON.stringify(response),
      ],
    );
  }

  /**
   * Runs `callback` within a Postgres transaction, committing on success and
   * rolling back on any thrown error. The client is always released back to
   * the pool in the `finally` block to prevent pool exhaustion.
   */
  private async transaction<T>(callback: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await callback(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
