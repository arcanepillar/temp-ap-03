# BigCommerce Unified Billing GraphQL API — Canonical Spec

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-05-06`
- Source: Official BC docs repo (github.com/bigcommerce/docs), Postman collection (postman-collection.mdx), example-queries.mdx

## Overview

BigCommerce Unified Billing lets merchants buy app subscriptions through the BC marketplace and have charges included on their BC invoice. Partners call a GraphQL API to create checkouts and query subscriptions. BC hosts the checkout UI inside the merchant control panel.

## Endpoint

```
POST https://api.bigcommerce.com/accounts/{partnerAccountUuid}/graphql
X-Auth-Token: {account-level-api-token}
Content-Type: application/json
Accept: application/json
```

- `partnerAccountUuid` — the UUID of the partner account that owns the application
- Token is an **account-level** API token, not a store-level token
- The account that created the application **must match** the account that generated the token

## Global ID Format (Critical)

Every ID in the BC Unified Billing API is a globally namespaced string. Raw values are never used.

| Object | Format |
|---|---|
| Checkout | `bc/account/checkout/{UUID}` |
| Subscription | `bc/account/subscription/{UUID}` |
| Scope (store) | `bc/account/scope/{storeHash}` |
| Product (app) | `bc/account/product/{numericAppId}` |
| Account | `bc/account/account/{merchantUUID}` |

These namespaced IDs are used in both **request inputs and response outputs**. Filters also use namespaced IDs.

## Operations

### CreateCheckout (mutation)

Creates a hosted checkout for initial purchase or subscription update.

```graphql
mutation ($checkout: CreateCheckoutInput!) {
  checkout {
    createCheckout(input: $checkout) {
      checkout {
        id
        accountId
        status
        checkoutUrl
        items(first: 1) {
          edges {
            node {
              subscriptionId
              status
              product { id type productLevel }
              scope { id type }
              pricingPlan {
                interval
                price { value currencyCode }
                trialDays
              }
              redirectUrl
              description
            }
          }
        }
      }
    }
  }
}
```

**Input structure — `items` array (NOT flat object):**

```json
{
  "checkout": {
    "accountId": "bc/account/account/{merchantUUID}",
    "items": [
      {
        "product": {
          "id": "bc/account/product/{numericAppId}",
          "type": "APPLICATION",
          "productLevel": "starter"
        },
        "scope": {
          "id": "bc/account/scope/{storeHash}",
          "type": "STORE"
        },
        "pricingPlan": {
          "interval": "MONTH",
          "price": { "value": 19.00, "currencyCode": "USD" },
          "trialDays": 0
        },
        "description": "starter plan for 1 channel",
        "redirectUrl": "https://myapp.com/api/billing/return?nonce=..."
      }
    ]
  }
}
```

For subscription updates, add `subscriptionId` inside the item (not at checkout level):

```json
{
  "checkout": {
    "accountId": "bc/account/account/{merchantUUID}",
    "items": [
      {
        "subscriptionId": "bc/account/subscription/{UUID}",
        "product": { "productLevel": "pro" },
        "pricingPlan": { "interval": "ANNUAL", "price": { "value": 49.99, "currencyCode": "USD" } },
        "redirectUrl": "...",
        "description": "..."
      }
    ]
  }
}
```

**Constraints for updates:**
- Cannot change `scope` on an existing subscription
- Cannot change `product.id` on an existing subscription (only `productLevel`)
- Cannot add `trialDays` to existing subscriptions
- Checkouts not available for active trial subscriptions

**Response — PENDING checkout:**

```json
{
  "data": {
    "checkout": {
      "createCheckout": {
        "checkout": {
          "id": "bc/account/checkout/{UUID}",
          "accountId": "bc/account/account/{merchantUUID}",
          "status": "PENDING",
          "checkoutUrl": "https://store-{hash}.my-bigcommerce.com/manage/merchant-checkout?checkoutId={UUID-only}",
          "items": {
            "edges": [{
              "node": {
                "subscriptionId": null,
                "status": "PENDING",
                "product": { "id": "bc/account/product/{appId}", "type": "APPLICATION", "productLevel": "starter" },
                "scope": { "id": "bc/account/scope/{storeHash}", "type": "STORE" },
                "pricingPlan": { "interval": "MONTH", "price": { "value": 19.00, "currencyCode": "USD" }, "trialDays": 0 },
                "redirectUrl": "...",
                "description": "starter plan for 1 channel"
              }
            }]
          }
        }
      }
    }
  }
}
```

**Checkout URL format (important):** The `checkoutUrl` points to the BC merchant control panel with just the bare UUID as `checkoutId` query param — NOT the full namespaced ID:
```
https://store-{hash}.my-bigcommerce.com/manage/merchant-checkout?checkoutId={UUID-only}
```

**Checkout status enum:** `PENDING`, `COMPLETE`. `ABANDONED` and `EXPIRED` are inferred — not explicitly shown in docs.

**Common errors:**
- `"Product is not supported for your account."` — `product.id` doesn't belong to the partner account in the URL
- `"Scope does not belong to account."` — store hash doesn't belong to the provided merchant account
- `"You do not have permission to do this operation."` — wrong auth token or mismatched account UUID

### FetchCheckout (query)

```graphql
query q1($id: ID!) {
  account {
    checkout(id: $id) {
      id
      accountId
      status
      checkoutUrl
      items {
        edges {
          node {
            subscriptionId
            status
            product { id type productLevel }
            scope { id type }
            pricingPlan {
              interval
              price { value currencyCode }
              trialDays
            }
            redirectUrl
            description
          }
        }
      }
    }
  }
}
```

**Variable:** `{ "id": "bc/account/checkout/{UUID}" }` — variable name is `$id`, NOT `$checkoutId`.

**Completed checkout response:** shows `"status": "COMPLETE"` on both the checkout and item node, and `subscriptionId` is populated on the item.

### ListSubscriptions (query)

```graphql
query ($filters: SubscriptionFiltersInput) {
  account {
    subscriptions(filters: $filters) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        cursor
        node {
          id
          accountId
          activationDate
          billingInterval
          createdAt
          currentPeriodEnd
          updatedAt
          status
          scope { type id }
          pricePerInterval { value currencyCode }
          product { productLevel id type }
        }
      }
    }
  }
}
```

**Pagination:** `subscriptions(first: 10, after: "cursor")`. Default 10, max 50 per page. Cursor-based.

**Filters (all use namespaced IDs):**

```json
{
  "filters": {
    "productId": "bc/account/product/{numericAppId}",
    "productType": "APPLICATION",
    "scopeId": "bc/account/scope/{storeHash}",
    "scopeType": "STORE",
    "updatedAfter": "2024-05-01T00:00:00Z",
    "status": "ACTIVE",
    "ids": ["bc/account/subscription/{UUID}"]
  }
}
```

**Subscription node — confirmed fields:**

| Field | Type | Notes |
|---|---|---|
| `id` | ID | `bc/account/subscription/{UUID}` |
| `accountId` | ID | `bc/account/account/{UUID}` |
| `activationDate` | DateTime | ISO 8601, when billing started |
| `billingInterval` | enum | `MONTH`, `ANNUAL`, `QUARTER`, `SEMIANNUAL`, `ONCE` |
| `createdAt` | DateTime | ISO 8601 |
| `currentPeriodEnd` | DateTime | Current billing period end |
| `updatedAt` | DateTime | ISO 8601 |
| `status` | enum | `ACTIVE`, `CANCELLED`, `PAST_DUE`, `SUSPENDED`, `TRIALING` |
| `scope.id` | ID | `bc/account/scope/{storeHash}` |
| `scope.type` | String | `"STORE"` |
| `pricePerInterval.value` | Decimal | |
| `pricePerInterval.currencyCode` | String | `"USD"` only |
| `product.id` | ID | `bc/account/product/{appId}` |
| `product.type` | String | `"APPLICATION"` |
| `product.productLevel` | String | Raw string set by partner; may be empty string `""` |

**Fields NOT on the subscription node (important):**
- `trialEndsAt` — NOT returned in subscription listings; only delivered via webhook
- `cancelledAt` — NOT returned in subscription listings; only in CancelSubscription response

**Real subscription data confirmed statuses:** `ACTIVE`, `SUSPENDED` seen in production examples. `CANCELLED`, `TRIALING`, `PAST_DUE` referenced in docs.

### CancelSubscription (mutation)

```graphql
mutation ($subscription: CancelSubscriptionInput!) {
  subscription {
    cancelSubscription(input: $subscription) {
      subscriptionId
      cancelledAt
    }
  }
}
```

Variables: `{ "subscription": { "id": "bc/account/subscription/{UUID}" } }`

**Response:**
```json
{
  "data": {
    "subscription": {
      "cancelSubscription": {
        "subscriptionId": "bc/account/subscription/{UUID}",
        "cancelledAt": "2023-11-09T00:00:00.000Z"
      }
    }
  }
}
```

**Cancellation behavior:**
- Regular subscriptions: access continues until end of current billing cycle; `cancelledAt` = period end
- Trial subscriptions: cancellation takes effect immediately; `cancelledAt` = now
- Post-trial cancellations are prorated; charges appear on next invoice

## Checkout Flow

1. App calls `CreateCheckout` → receives `checkoutUrl`
2. App redirects browser to `checkoutUrl` (BC merchant control panel)
3. Merchant completes or abandons checkout in BC UI
4. BC redirects browser to the `redirectUrl` provided in the checkout item
5. App's return handler queries `ListSubscriptions` to confirm active subscription — do NOT trust the redirect alone; the subscription list is the source of truth

**No query params are appended to `redirectUrl` on redirect** (not documented).

## Billing Intervals

`MONTH`, `ANNUAL`, `QUARTER`, `SEMIANNUAL`, `ONCE` — all five confirmed.

## Error Response Format

```json
{ "errors": [{ "message": "Error description here." }] }
```

Errors are always returned as HTTP 200 with a GraphQL errors array (standard GraphQL convention).

## Auth Constraints

- Account-level API token only (not store-level)
- The account used to create the app must match the account in the URL
- Token does not expire by default

## TypeScript Client Implementation Pattern

Every app that calls the BC Unified Billing API should implement its client using this exact pattern. Copy it verbatim and adjust only the GraphQL queries if the app needs different fields.

**Reference implementation:** `duplicator/lib/services/billing/bigcommerce.ts`

### ID helpers — required at the top of every billing client

```typescript
// Format outgoing IDs (inputs to BC API)
const toScopeId   = (hash: string) => `bc/account/scope/${hash}`;
const toProductId = (id: string)   => `bc/account/product/${id}`;
const toAccountId = (uuid: string) => `bc/account/account/${uuid}`;

// Extract raw value from incoming namespaced IDs (BC API responses)
const extractStoreHash = (scopeId: string) =>
    scopeId.startsWith('bc/account/scope/') ? scopeId.slice('bc/account/scope/'.length) : scopeId;
```

### createCheckout — items array (not flat object)

```typescript
const data = await postGraphQl(CREATE_CHECKOUT_MUTATION, {
    checkout: {
        accountId: toAccountId(input.accountId),   // bc/account/account/{UUID}
        items: [{
            product: {
                id: toProductId(applicationId),    // bc/account/product/{numericAppId}
                type: 'APPLICATION',
                productLevel: input.productLevel,
            },
            scope: {
                id: toScopeId(input.scopeId),      // bc/account/scope/{storeHash}
                type: input.scopeType,
            },
            pricingPlan: {
                interval: input.interval,
                price: { currencyCode: input.currencyCode, value: input.price },
                ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
            },
            description: input.description,
            redirectUrl: input.redirectUrl,
            ...(input.subscriptionId ? { subscriptionId: input.subscriptionId } : {}),
        }],
    },
});
```

### listSubscriptionsByStore — namespaced filter IDs

```typescript
const data = await postGraphQl(LIST_SUBSCRIPTIONS_QUERY, {
    filters: {
        productId: toProductId(applicationId),     // bc/account/product/{numericAppId}
        productType: 'APPLICATION',
        scopeId: toScopeId(storeHash),             // bc/account/scope/{storeHash}
        scopeType: 'STORE',
    },
});
```

### Response mapping — two critical rules

**1. Always extract the raw store hash from `scope.id`:**

```typescript
// WRONG — stores the namespaced form in the app DB
scopeId: node.scope?.id ?? storeHash,

// CORRECT — strips the prefix before storing
scopeId: extractStoreHash(node.scope?.id ?? storeHash),
```

**2. Use `!== undefined` (not truthy) when filtering by `productLevel`, and `|| 'free'` (not `??`) when mapping it:**

```typescript
// WRONG — silently drops subscriptions where productLevel is ""
.filter((node) => Boolean(node.product?.productLevel))
// When mapping: productLevel: node.product?.productLevel ?? 'free'

// CORRECT — keeps empty-string productLevel and maps it to 'free'
.filter((node) => node.product?.productLevel !== undefined)
// When mapping: productLevel: node.product?.productLevel || 'free'
```

Empty-string `productLevel` is valid in real BC subscription responses (confirmed in production data).

### Environment variables every billing app needs

```env
BC_APPLICATION_ID=          # Numeric app ID from Developer Portal (e.g. 16267)
                            # Client formats this as bc/account/product/{BC_APPLICATION_ID}
BC_PARTNER_ACCOUNT_UUID=    # UUID of the partner account that owns the app
BC_ACCOUNT_API_TOKEN=       # Account-level API token (not store-level)
BC_UNIFIED_BILLING_API_URL= # Optional: override API origin; use http://localhost:4010 for local billing test server
BC_PLAN_ID_STARTER=         # Optional provider productLevel alias for app catalog plan key "starter"
BC_PLAN_ID_PRO=
BC_PLAN_ID_PLUS=
```

`BC_APPLICATION_ID` is the **numeric** ID, not an arbitrary string. The client wraps it: `bc/account/product/${BC_APPLICATION_ID}`.
`BC_UNIFIED_BILLING_API_URL` should normally be an origin such as `https://api.bigcommerce.com`
or `http://localhost:4010`. The shared client normalizes origin, `/accounts/{partnerAccountUuid}`,
and full `/accounts/{partnerAccountUuid}/graphql` forms before sending the GraphQL request.

---

## Known Unknowns / Unconfirmed Details

The following have not been explicitly documented in public sources and should be verified against the real BC API or partner support. Items marked **[impl]** are consistent with the billing server implementation but have not been verified against the live BC API.

1. **Webhook format** — **[impl]** Payload structure is fully documented in `billing-webhooks.md` and mirrors the billing server implementation: JWT-signed body `{ signed_payload_jwt }` decoding to `{ store_hash, data: { subscription: { id, status, plan_id, current_period_end, trial_ends_at, channel_count } } }`. `plan_id` is resolved through each app's billing catalog, with optional `BC_PLAN_ID_*` aliases for deployed provider product levels. Empty product levels map to free; unknown non-empty values fail closed and should be tracked through reconciliation metadata. `channel_count` is hardcoded `1`. Still verify against live BC sandbox.
2. **Webhook events** — Which events trigger a webhook? Assumed: subscription created, status changed, cancelled, renewed. Not confirmed.
3. **Checkout status `ABANDONED` and `EXPIRED`** — **[impl]** Billing server normalizes and stores both. Consistent with real API behavior but not shown in official examples. Only `PENDING` and `COMPLETE` are confirmed from BC docs. Billing server auto-expires `PENDING` checkouts after 24 hours (checked on each GraphQL read) and emits `ABANDONED` via an explicit admin action.
4. **`TRIALING`, `PAST_DUE` statuses** — Referenced in BC docs. `TRIALING` is fully implemented: checkouts with `trialDays > 0` create a `TRIALING` subscription; lifecycle processing auto-transitions `TRIALING → ACTIVE` when `trialEndsAt` passes and fires a webhook. `PAST_DUE` and `SUSPENDED` are accepted enum values but BC's automatic transition logic (e.g. failed payment → `PAST_DUE`) is not implemented in the billing server — status changes require manual admin action. Verify actual transition triggers against live BC sandbox.
5. **Redirect query params** — No params appended in the billing server's implementation. Assumed BC behaves the same; not officially documented.
6. **Subscription renewal** — **[impl]** Billing server renews `ACTIVE` subscriptions when `currentPeriodEnd` is reached and no cancellation is pending. Renewal advances `currentPeriodEnd` from the previous period end (not from now) by: `MONTH`=30d, `ANNUAL`=365d, `QUARTER`=90d, `SEMIANNUAL`=180d. `ONCE` subscriptions are never renewed. A webhook fires after each renewal cycle. Whether BC auto-renews in production and the exact timing/webhook trigger are still unconfirmed.
7. **`PAST_DUE → SUSPENDED → CANCELLED` lifecycle timing** — Grace period details not documented. Billing server does not auto-transition through these states; they must be set manually via admin API.
8. **`trialDays: 0`** — **[impl]** Billing server stores `trialDays: 0` explicitly (not as `null`), but checkout approval uses a falsy check (`checkout.trialDays ? addDays(...) : null`), so `trialDays: 0` produces the same outcome as omitting it: `status = 'ACTIVE'`, no trial period. Whether the real BC API distinguishes between `0` and omitted is unconfirmed.
9. **One-subscription-per-store rule** — Documented as a design principle. Billing server does not enforce a single-subscription limit at the DB level — the `StoreScope` table only enforces that a given scope belongs to one merchant account. App code is responsible for checking for an existing active subscription before creating a new checkout.
10. **`currentPeriodEnd` for ONCE interval** — **[impl]** Billing server always sets `currentPeriodEnd` to `now + defaultPeriodDays` on checkout approval regardless of billing interval. `ONCE` subscriptions are excluded from period renewal, so `currentPeriodEnd` is set once and never advanced. Whether the real BC API behaves the same is unconfirmed.
11. **`productLevel` empty string** — Shown in production data; confirmed that it can be empty. Billing server maps empty string to `'free'` — match this in all client code.
12. **Scope filter format** — **[impl]** Billing server accepts `"scopeId": "bc/account/scope/{hash}"` as a filter input (stripping prefix). Postman collection shows this pattern; no explicit filter example in official docs.

## Related Docs

- [billing-webhooks.md](./billing-webhooks.md) — Webhook rules and payload format
- Test server: `billing-server/` — local double that mirrors the real BC API exactly
- Reference client: `duplicator/lib/services/billing/bigcommerce.ts` — canonical implementation
