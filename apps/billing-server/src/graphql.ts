/**
 * GraphQL endpoint handler for the BigCommerce Unified Billing test server.
 *
 * BC Unified Billing uses a single POST endpoint per partner account:
 *   POST /accounts/{partnerAccountUuid}/graphql
 *
 * Rather than running a real GraphQL runtime, this module uses heuristic
 * operation detection on the `operationName` and `query` fields, then
 * dispatches to the corresponding `StateStore` method. This keeps the
 * implementation lean and avoids schema/resolver boilerplate for a server
 * that only needs to replicate four operations.
 *
 * All response shapes mirror the real BC Unified Billing API exactly —
 * any deviation risks breaking the consuming apps in ways that are hard to
 * catch until they hit the real BC sandbox.
 *
 * @see knowledge/bigcommerce/unified-billing-api.md
 */
import { Router } from "express";

import { StateStore } from "./state";
import {
  CheckoutRecord,
  CreateCheckoutInput,
  ListSubscriptionsFilters,
  RuntimeConfig,
  SubscriptionRecord,
  SubscriptionsPage,
} from "./types";
import { dispatchWebhookIfConfigured } from "./webhooks";

const VALID_INTERVALS = new Set(["MONTH", "ANNUAL", "QUARTER", "SEMIANNUAL", "ONCE"]);

// ---------------------------------------------------------------------------
// Global ID helpers
// Real BC Unified Billing API uses globally namespaced IDs for every object.
// Inputs accept both raw and namespaced forms (backward compat).
// Outputs always emit the namespaced form.
// ---------------------------------------------------------------------------

/** Removes `prefix` from the start of `value` if present; otherwise returns `value` unchanged. */
function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

const extractScopeHash  = (id: string) => stripPrefix(id, "bc/account/scope/");
const extractProductId  = (id: string) => stripPrefix(id, "bc/account/product/");
const extractAccountId  = (id: string) => stripPrefix(id, "bc/account/account/");

const toScopeId   = (hash: string) => `bc/account/scope/${hash}`;
const toProductId = (id: string)   => `bc/account/product/${id}`;
const toAccountId = (uuid: string) => `bc/account/account/${uuid}`;

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

/**
 * Builds a GraphQL-style error response.
 *
 * The real BC Unified Billing API returns HTTP 200 with an `errors` array for
 * all application-level errors (invalid input, permission denied, not found).
 * HTTP 4xx is used only for auth/protocol failures. We replicate that
 * behaviour so consuming code can use the same error-handling path for both
 * local and production.
 */
function graphQlError(message: string) {
  return {
    errors: [{ message }],
  };
}

// ---------------------------------------------------------------------------
// Operation detection
// ---------------------------------------------------------------------------

/**
 * Determines which of the four supported operations a request maps to.
 *
 * Prefers the explicit `operationName` field (set by well-behaved GraphQL
 * clients) and falls back to regex heuristics on the `query` string for
 * clients that omit `operationName` or use non-standard names.
 *
 * The FetchCheckout regex `account\s*\{[^}]*checkout\s*\(` is deliberately
 * narrow to avoid false-positive matches against the `createCheckout` mutation
 * document, which also contains the word "checkout".
 */
function detectOperation(
  operationName: string | undefined,
  query: string,
): "CreateCheckout" | "FetchCheckout" | "ListSubscriptions" | "CancelSubscription" | null {
  // Prefer the explicit operationName field when present (standard GraphQL protocol).
  if (operationName) {
    if (/createCheckout/i.test(operationName)) return "CreateCheckout";
    if (/cancelSubscription/i.test(operationName)) return "CancelSubscription";
    if (/listSubscriptions/i.test(operationName) || /subscriptions/i.test(operationName)) return "ListSubscriptions";
    if (/fetchCheckout/i.test(operationName) || /checkout/i.test(operationName)) return "FetchCheckout";
  }

  // Fall back to query-string heuristics.
  if (/createCheckout|CreateCheckout/.test(query)) return "CreateCheckout";
  if (/cancelSubscription|CancelSubscription/.test(query)) return "CancelSubscription";
  // FetchCheckout: look for account { checkout( pattern to avoid false positives on CreateCheckout responses
  if (/account\s*\{[^}]*checkout\s*\(/.test(query)) return "FetchCheckout";
  if (/ListSubscriptions|subscriptions/.test(query)) return "ListSubscriptions";

  return null;
}

// ---------------------------------------------------------------------------
// Input parsers
// ---------------------------------------------------------------------------

/** Type guard: returns true when `value` is a non-null, non-array object. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Accepts both the real BC "items array" format and the legacy flat format for
 * backward compatibility during transition.
 *
 * Real BC format:
 *   { checkout: { accountId, items: [{ product, scope, pricingPlan, description, redirectUrl, subscriptionId? }] } }
 *
 * Legacy flat format (used by older app versions):
 *   { checkout: { accountId, description, pricingPlan, product, redirectUrl, scope, subscriptionId? } }
 */
function parseCreateCheckoutInput(value: unknown): CreateCheckoutInput | null {
  if (!isObject(value)) return null;

  const checkout = value.checkout;
  if (!isObject(checkout)) return null;

  if (typeof checkout.accountId !== "string") return null;

  // Detect format: items array vs flat
  if (Array.isArray(checkout.items)) {
    // Real BC "items array" format
    const item = checkout.items[0];
    if (!isObject(item)) return null;

    const pricingPlan = item.pricingPlan;
    const product = item.product;
    const scope = item.scope;
    if (!isObject(pricingPlan) || !isObject(product) || !isObject(scope)) return null;

    const price = pricingPlan.price;
    if (!isObject(price)) return null;

    if (
      typeof pricingPlan.interval !== "string" ||
      typeof price.currencyCode !== "string" ||
      typeof price.value !== "number" ||
      typeof product.type !== "string" ||
      typeof scope.id !== "string" ||
      typeof scope.type !== "string"
    ) {
      return null;
    }

    if (item.subscriptionId !== undefined && typeof item.subscriptionId !== "string") return null;
    if (pricingPlan.trialDays !== undefined && typeof pricingPlan.trialDays !== "number") return null;
    if (item.description !== undefined && typeof item.description !== "string") return null;
    if (item.redirectUrl !== undefined && typeof item.redirectUrl !== "string") return null;

    // product.id is optional for subscription updates (only productLevel is required)
    const rawProductId = typeof product.id === "string" ? extractProductId(product.id) : "";
    const rawProductLevel = typeof product.productLevel === "string" ? product.productLevel : "";

    return {
      accountId: extractAccountId(checkout.accountId),
      description: typeof item.description === "string" ? item.description : "",
      pricingPlan: {
        interval: pricingPlan.interval as CreateCheckoutInput["pricingPlan"]["interval"],
        price: {
          currencyCode: price.currencyCode as string,
          value: price.value as number,
        },
        trialDays: typeof pricingPlan.trialDays === "number" ? pricingPlan.trialDays : undefined,
      },
      product: {
        id: rawProductId,
        productLevel: rawProductLevel,
        type: product.type as "APPLICATION",
      },
      redirectUrl: typeof item.redirectUrl === "string" ? item.redirectUrl : "",
      scope: {
        id: extractScopeHash(scope.id),
        type: scope.type as "STORE",
      },
      subscriptionId: typeof item.subscriptionId === "string" ? item.subscriptionId : undefined,
    };
  }

  // Legacy flat format
  const pricingPlan = checkout.pricingPlan;
  const product = checkout.product;
  const scope = checkout.scope;
  if (!isObject(pricingPlan) || !isObject(product) || !isObject(scope)) return null;

  const price = pricingPlan.price;
  if (!isObject(price)) return null;

  if (
    typeof checkout.description !== "string" ||
    typeof checkout.redirectUrl !== "string" ||
    typeof pricingPlan.interval !== "string" ||
    typeof price.currencyCode !== "string" ||
    typeof price.value !== "number" ||
    typeof product.id !== "string" ||
    typeof product.productLevel !== "string" ||
    typeof product.type !== "string" ||
    typeof scope.id !== "string" ||
    typeof scope.type !== "string"
  ) {
    return null;
  }

  if (checkout.subscriptionId !== undefined && typeof checkout.subscriptionId !== "string") return null;
  if (pricingPlan.trialDays !== undefined && typeof pricingPlan.trialDays !== "number") return null;

  return {
    accountId: extractAccountId(checkout.accountId),
    description: checkout.description,
    pricingPlan: {
      interval: pricingPlan.interval as CreateCheckoutInput["pricingPlan"]["interval"],
      price: {
        currencyCode: price.currencyCode as string,
        value: price.value as number,
      },
      trialDays: typeof pricingPlan.trialDays === "number" ? pricingPlan.trialDays : undefined,
    },
    product: {
      id: extractProductId(product.id),
      productLevel: product.productLevel,
      type: product.type as "APPLICATION",
    },
    redirectUrl: checkout.redirectUrl,
    scope: {
      id: extractScopeHash(scope.id),
      type: scope.type as "STORE",
    },
    subscriptionId: typeof checkout.subscriptionId === "string" ? checkout.subscriptionId : undefined,
  };
}

/**
 * Extracts and validates ListSubscriptions filter variables from the GraphQL
 * request body. Returns an empty object when the input is absent or malformed
 * rather than throwing — an unfiltered subscription list is a valid response.
 */
function parseListSubscriptionsFilters(value: unknown): ListSubscriptionsFilters {
  if (!isObject(value) || !isObject(value.filters)) {
    return {};
  }

  const filters = value.filters;
  const parsed: ListSubscriptionsFilters = {};

  // Strip namespace prefix from filter values — accept both raw and namespaced forms.
  if (typeof filters.productId === "string") parsed.productId = extractProductId(filters.productId);
  if (typeof filters.productType === "string") parsed.productType = filters.productType as never;
  if (typeof filters.scopeId === "string") parsed.scopeId = extractScopeHash(filters.scopeId);
  if (typeof filters.scopeType === "string") parsed.scopeType = filters.scopeType as never;
  if (typeof filters.updatedAfter === "string") parsed.updatedAfter = filters.updatedAfter;
  if (typeof filters.status === "string") parsed.status = filters.status as never;
  if (Array.isArray(filters.ids)) {
    parsed.ids = filters.ids.filter((id): id is string => typeof id === "string");
  }

  return parsed;
}

/** Extracts optional `first` and `after` pagination fields from GraphQL variables. */
function parsePagination(value: unknown): { first?: number; after?: string } {
  if (!isObject(value)) return {};
  return {
    first: typeof value.first === "number" ? value.first : undefined,
    after: typeof value.after === "string" ? value.after : undefined,
  };
}

/**
 * Accepts both `variables.id` (real BC Postman format) and `variables.checkoutId`
 * (legacy format used by our apps). Both refer to the full namespaced checkout ID.
 */
function parseCheckoutId(value: unknown): string | null {
  if (!isObject(value)) return null;
  const id = value.id ?? value.checkoutId;
  return typeof id === "string" ? id : null;
}

/**
 * Extracts the subscription ID from CancelSubscription variables.
 * The real BC mutation takes `{ subscription: { id } }`.
 */
function parseCancelSubscriptionId(value: unknown): string | null {
  if (!isObject(value) || !isObject(value.subscription)) return null;
  return typeof value.subscription.id === "string" ? value.subscription.id : null;
}

// ---------------------------------------------------------------------------
// Response builders — always emit namespaced IDs
// ---------------------------------------------------------------------------

/**
 * Builds the checkout node object returned inside GraphQL responses.
 *
 * The BC API models checkout line items as a `{ items: { edges: [{ node }] } }`
 * connection. We always produce exactly one edge (single-item checkout) to match
 * how the real API responds for app checkouts.
 */
function checkoutNode(checkout: CheckoutRecord) {
  return {
    id: checkout.id,
    accountId: toAccountId(checkout.accountId),
    checkoutUrl: checkout.checkoutUrl,
    status: checkout.status,
    items: {
      edges: [
        {
          node: {
            description: checkout.description,
            status: checkout.status,
            product: {
              id: toProductId(checkout.productId),
              productLevel: checkout.productLevel,
              type: "APPLICATION",
            },
            scope: {
              id: toScopeId(checkout.scopeId),
              type: checkout.scopeType,
            },
            pricingPlan: {
              interval: checkout.billingInterval,
              price: {
                value: Number(checkout.priceValue),
                currencyCode: checkout.currencyCode,
              },
              trialDays: checkout.trialDays ?? null,
            },
            subscriptionId: checkout.subscriptionId,
            redirectUrl: checkout.redirectUrl,
          },
        },
      ],
    },
  };
}

/** Wraps a checkout node in the CreateCheckout mutation response envelope. */
function createCheckoutResponse(checkout: CheckoutRecord) {
  return {
    data: {
      checkout: {
        createCheckout: {
          checkout: checkoutNode(checkout),
        },
      },
    },
  };
}

/**
 * Wraps a checkout node (or null) in the FetchCheckout query response envelope.
 * Returns `account.checkout: null` when the checkout is not found — matches
 * the real BC API which also returns a null field rather than an error.
 */
function fetchCheckoutResponse(checkout: CheckoutRecord | undefined) {
  return {
    data: {
      account: {
        checkout: checkout ? checkoutNode(checkout) : null,
      },
    },
  };
}

/**
 * Builds the subscription node returned in ListSubscriptions responses.
 *
 * Note: `trialEndsAt` and `cancelledAt` are intentionally omitted from the
 * output. The real BC Unified Billing API does not include these fields on the
 * subscription node — they are internal lifecycle fields that apps receive
 * only via webhook payloads.
 */
function subscriptionNode(subscription: SubscriptionRecord) {
  return {
    id: subscription.id,
    accountId: toAccountId(subscription.accountId),
    activationDate: subscription.activationDate,
    billingInterval: subscription.billingInterval,
    createdAt: subscription.createdAt,
    currentPeriodEnd: subscription.currentPeriodEnd,
    updatedAt: subscription.updatedAt,
    status: subscription.status,
    scope: {
      id: toScopeId(subscription.scopeId),
      type: subscription.scopeType,
    },
    pricePerInterval: {
      value: Number(subscription.pricePerInterval.value),
      currencyCode: subscription.pricePerInterval.currencyCode,
    },
    product: {
      productLevel: subscription.product.productLevel,
      id: toProductId(subscription.product.id),
      type: subscription.product.type,
    },
    // trialEndsAt and cancelledAt are NOT returned on the subscription node in the real BC API.
    // They live only in the server DB for internal lifecycle management.
    // trialEndsAt is delivered to apps via webhook payload only.
  };
}

/**
 * Wraps a subscriptions page in the ListSubscriptions query response envelope.
 * Each edge includes a cursor for the next-page `after` parameter.
 */
function listSubscriptionsResponse(page: SubscriptionsPage) {
  return {
    data: {
      account: {
        subscriptions: {
          pageInfo: page.pageInfo,
          edges: page.subscriptions.map((subscription) => ({
            cursor: Buffer.from(
              JSON.stringify([new Date(subscription.updatedAt).getTime(), subscription.id]),
            ).toString("base64url"),
            node: subscriptionNode(subscription),
          })),
        },
      },
    },
  };
}

/** Wraps a cancellation result in the CancelSubscription mutation response envelope. */
function cancelSubscriptionResponse(subscriptionId: string, cancelledAt: string) {
  return {
    data: {
      subscription: {
        cancelSubscription: {
          subscriptionId,
          cancelledAt,
        },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

/**
 * Creates and returns the Express Router that handles the GraphQL endpoint.
 *
 * Mounts a single POST handler at `/accounts/:partnerAccountUuid/graphql`
 * which validates credentials, detects the operation, delegates to `StateStore`,
 * and returns the correctly-shaped GraphQL response.
 *
 * Authentication mirrors the real BC API:
 * - The `:partnerAccountUuid` path segment must match `config.partnerAccountUuid`.
 * - The `X-Auth-Token` header must match `config.accountApiToken`.
 *
 * Both failures return HTTP 403 (not 401) to match BC's observed behaviour.
 */
export function createGraphqlRouter(
  store: StateStore,
  config: RuntimeConfig,
): Router {
  const router = Router();

  router.post("/accounts/:partnerAccountUuid/graphql", async (req, res) => {
    if (req.params.partnerAccountUuid !== config.partnerAccountUuid) {
      return res.status(403).json(graphQlError("You do not have permission to do this operation."));
    }

    const authToken = req.header("X-Auth-Token");
    if (!authToken) {
      return res.status(401).json(graphQlError("Missing X-Auth-Token"));
    }

    if (authToken !== config.accountApiToken) {
      return res.status(403).json(graphQlError("You do not have permission to do this operation."));
    }

    if (!isObject(req.body)) {
      return res.status(400).json(graphQlError("Request body must be JSON"));
    }

    const { query, variables, operationName } = req.body;
    if (typeof query !== "string") {
      return res.status(400).json(graphQlError("Request body must include query"));
    }

    const operation = detectOperation(
      typeof operationName === "string" ? operationName : undefined,
      query,
    );
    if (!operation) {
      return res.status(200).json(graphQlError("Unsupported operation"));
    }

    const variableObject = isObject(variables) ? variables : {};

    if (operation === "FetchCheckout") {
      const checkoutId = parseCheckoutId(variableObject);
      if (!checkoutId) {
        return res.status(200).json(graphQlError("Invalid checkout id"));
      }

      const checkout = await store.getCheckoutById(checkoutId);
      return res.status(200).json(fetchCheckoutResponse(checkout));
    }

    if (operation === "CreateCheckout") {
      const checkoutInput = parseCreateCheckoutInput(variableObject);
      if (!checkoutInput) {
        return res.status(200).json(graphQlError("Invalid CreateCheckout variables"));
      }

      // Compare raw product IDs (strip namespace prefix from both sides) so
      // that callers using either `bc/account/product/{id}` or a bare ID are
      // accepted consistently — the real BC API normalizes this server-side.
      const rawConfigAppId = extractProductId(config.applicationId);
      if (checkoutInput.product.id && checkoutInput.product.id !== rawConfigAppId) {
        return res.status(200).json(graphQlError("Product is not supported for your account."));
      }

      if (checkoutInput.product.type !== "APPLICATION") {
        return res.status(200).json(graphQlError("product.type must be APPLICATION"));
      }

      if (checkoutInput.scope.type !== "STORE") {
        return res.status(200).json(graphQlError("scope.type must be STORE"));
      }

      if (!VALID_INTERVALS.has(checkoutInput.pricingPlan.interval)) {
        return res.status(200).json(graphQlError("Invalid billing interval."));
      }

      if (checkoutInput.pricingPlan.price.currencyCode !== "USD") {
        return res.status(200).json(graphQlError("Only USD is currently supported."));
      }

      if (
        config.trialRepeatPolicy === "block" &&
        checkoutInput.pricingPlan.trialDays &&
        await store.hasTrialHistory({
          scopeId: checkoutInput.scope.id,
          productId: checkoutInput.product.id || rawConfigAppId,
          productType: checkoutInput.product.type,
        })
      ) {
        return res.status(200).json(graphQlError("This scope is not eligible for another trial."));
      }

      if (checkoutInput.subscriptionId) {
        const existingSubscription = await store.getSubscriptionById(checkoutInput.subscriptionId);
        if (!existingSubscription) {
          return res.status(200).json(graphQlError("Subscription not found"));
        }
        if (
          existingSubscription.accountId !== checkoutInput.accountId ||
          existingSubscription.scopeId !== checkoutInput.scope.id
        ) {
          return res.status(200).json(graphQlError("Scope does not belong to account."));
        }
        if (existingSubscription.status === "CANCELLED") {
          return res.status(200).json(graphQlError("Subscription is already cancelled."));
        }
      }

      // Fill in the product ID from config when the client omits it (update-only requests).
      if (!checkoutInput.product.id) {
        checkoutInput.product.id = rawConfigAppId;
      }

      try {
        const checkout = await store.createCheckout(
          checkoutInput,
          config.baseUrl,
          req.body,
        );
        return res.status(200).json(createCheckoutResponse(checkout));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to create checkout";
        return res.status(200).json(graphQlError(message));
      }
    }

    if (operation === "ListSubscriptions") {
      try {
        const page = await store.listSubscriptions({
          ...parseListSubscriptionsFilters(variableObject),
          ...parsePagination(variableObject),
        });
        return res.status(200).json(listSubscriptionsResponse(page));
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to list subscriptions";
        return res.status(200).json(graphQlError(message));
      }
    }

    const subscriptionId = parseCancelSubscriptionId(variableObject);
    if (!subscriptionId) {
      return res.status(200).json(graphQlError("Invalid CancelSubscription variables"));
    }

    try {
      const cancellation = await store.cancelSubscription(
        subscriptionId,
        config.getCancelMode(),
        config.defaultPeriodDays,
      );

      if (!cancellation) {
        return res.status(200).json(graphQlError("Subscription not found"));
      }

      if (cancellation.subscription) {
        void dispatchWebhookIfConfigured(store, config, cancellation.subscription);
      }

      return res
        .status(200)
        .json(cancelSubscriptionResponse(subscriptionId, cancellation.cancelledAt));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to cancel subscription";
      return res.status(200).json(graphQlError(message));
    }
  });

  return router;
}
