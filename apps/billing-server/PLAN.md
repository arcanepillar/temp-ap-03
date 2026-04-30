# Billing Server Implementation Plan

Last updated: 2026-04-25  
Reference spec: `knowledge/bigcommerce/unified-billing-api.md`

## Goal

Make this server behave exactly like the real BigCommerce Unified Billing API so apps can be tested against it with confidence before pointing at production.

## Gap Summary

| # | Gap | Phase | Status |
|---|---|---|---|
| 1 | CreateCheckout uses flat object; real BC uses `items` array | 1 | DONE |
| 2 | Scope/product/account IDs not namespaced; real BC uses `bc/account/*/` prefix | 1 | DONE |
| 3 | FetchCheckout only reads `checkoutId` variable; real BC uses `id` | 1 | DONE |
| 4 | Server returns `trialEndsAt` on subscription node; real BC doesn't | 1 | DONE |
| 5 | Server returns `cancelledAt` on subscription node; real BC doesn't | 1 | DONE |
| 6 | Server doesn't return `createdAt` on subscription node; real BC does | 1 | DONE |
| 7 | Checkout URL uses encoded path segment; real BC uses `?checkoutId={UUID-only}` | 2 | DONE |
| 8 | No auto-webhook dispatch when subscription state changes | 3 | DONE |
| 9 | No subscription lifecycle worker (trial expiry, renewal, cancellation effective) | 3 | DONE |
| 10 | EXPIRED checkouts stored as ABANDONED in DB | 4 | DONE |
| 11 | Dashboard has no cancel-mode toggle UI | 5 | DONE |
| 12 | No subscription date-edit controls for testing lifecycle transitions | 5 | DONE |

---

## Phase 1 — API Shape: `items` Array + Namespaced IDs

**Files:** `src/graphql.ts`, `src/state.ts`, `src/types.ts`

### 1.1 — Accept `items` array in CreateCheckout

Real BC input shape:
```json
{
  "checkout": {
    "accountId": "bc/account/account/{UUID}",
    "items": [{
      "product": { "id": "bc/account/product/{appId}", "type": "APPLICATION", "productLevel": "starter" },
      "scope": { "id": "bc/account/scope/{storeHash}", "type": "STORE" },
      "pricingPlan": { "interval": "MONTH", "price": { "value": 19, "currencyCode": "USD" }, "trialDays": 0 },
      "description": "...",
      "redirectUrl": "...",
      "subscriptionId": "bc/account/subscription/{UUID}"
    }]
  }
}
```

For backward compatibility also accept the current flat shape. `parseCreateCheckoutInput()` should detect which format is present and normalize to the internal `CreateCheckoutInput` type either way.

### 1.2 — Add ID normalization helpers

```typescript
// Strip namespace prefix if present (accept both raw and namespaced inputs)
function extractRawId(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}
const extractScopeHash  = (id: string) => extractRawId(id, 'bc/account/scope/');
const extractProductId  = (id: string) => extractRawId(id, 'bc/account/product/');
const extractAccountId  = (id: string) => extractRawId(id, 'bc/account/account/');
const extractSubId      = (id: string) => extractRawId(id, 'bc/account/subscription/');

// Always emit namespaced IDs in responses
const toScopeId    = (hash: string) => `bc/account/scope/${hash}`;
const toProductId  = (id: string)   => `bc/account/product/${id}`;
const toAccountId  = (uuid: string) => `bc/account/account/${uuid}`;
```

### 1.3 — Apply in GraphQL layer

In `graphql.ts`:
- `parseCreateCheckoutInput`: extract raw IDs from namespaced inputs before passing to the store
- Product ID check: compare after stripping prefix — `extractProductId(input.product.id) !== config.applicationId`
- `checkoutNode()`: return namespaced `scope.id`, `product.id`, `accountId`
- `listSubscriptionsResponse()`: return namespaced `scope.id`, `product.id`, `accountId`
- `parseCheckoutId()`: accept both `variables.id` and `variables.checkoutId`
- Remove `trialEndsAt` from `listSubscriptionsResponse` subscription node
- Remove `cancelledAt` from `listSubscriptionsResponse` subscription node
- Add `createdAt` to `listSubscriptionsResponse` subscription node (read from `subscription.createdAt` — add field to `SubscriptionRecord` type and populate from DB row)

In `state.ts`:
- `ensureStoreScope`: strip scope prefix from `scopeId` input before storing
- `createCheckout`: strip prefixes from all inputs before storing
- No DB schema change required — keep storing raw values

### 1.4 — Add `createdAt` to SubscriptionRecord

`types.ts`: add `createdAt: string` to `SubscriptionRecord`  
`state.ts`: populate `createdAt` in `subscriptionFromRow()` from `row.createdAt`  
`graphql.ts`: emit `createdAt` in `listSubscriptionsResponse()`

---

## Phase 2 — Checkout URL Format

**Files:** `src/state.ts`, `src/routes/checkout.ts`

### 2.1 — Change URL format

Real BC: `https://store-{hash}.my-bigcommerce.com/manage/merchant-checkout?checkoutId={UUID-only}`

Test server target: `http://localhost:4010/checkout?checkoutId={UUID-only}`

In `state.ts` `createCheckout()`:
```typescript
const uuid = checkoutId.split('/').at(-1)!;  // extract UUID from bc/account/checkout/{UUID}
const checkoutUrl = `${baseUrl}/checkout?checkoutId=${uuid}`;
```

### 2.2 — Update checkout router

In `routes/checkout.ts`:
- Change `router.get('/:checkoutId', ...)` to `router.get('/', ...)`  
- Read `req.query.checkoutId` (string), reconstruct full ID as `bc/account/checkout/${req.query.checkoutId}`
- Same for approve and abandon POST routes — use query param or form body field

---

## Phase 3 — Lifecycle Behavior

**Files:** `src/webhooks.ts`, `src/state.ts`, `src/server.ts`

### 3.1 — Auto-webhook dispatch helper

In `webhooks.ts`:
```typescript
export async function dispatchWebhookIfConfigured(
  store: StateStore,
  config: RuntimeConfig,
  subscription: SubscriptionRecord,
  storeHash: string,
): Promise<void>
```
- If `config.webhookTargetUrl` is not set: return immediately
- If `config.webhookSigningSecret` is not set: log warning, return
- Create `WebhookDelivery` row, send immediately, log error on failure (fire-and-forget)

### 3.2 — Wire dispatch into state transitions

In `state.ts`:
- `approveCheckout()`: call dispatch after transaction commits (pass resulting subscription + scopeId)
- `cancelSubscription()`: call dispatch after transaction commits
- `updateSubscriptionStatus()`: call dispatch after update

Note: `dispatchWebhookIfConfigured` takes the store and config as params. Pass them in from the call sites in `graphql.ts` and `routes/admin.ts`.

### 3.3 — Subscription lifecycle worker

In `state.ts`, add `processLifecycle(config)`:
1. Find `ACTIVE` subs where `cancelledAt IS NOT NULL AND cancelledAt <= now()` → set `CANCELLED`, dispatch webhook
2. Find `TRIALING` subs where `trialEndsAt IS NOT NULL AND trialEndsAt <= now()` → set `ACTIVE`, clear `trialEndsAt`, dispatch webhook
3. Find `ACTIVE` subs where `currentPeriodEnd <= now() AND cancelledAt IS NULL` → extend `currentPeriodEnd` by interval, dispatch webhook

Interval extension:
```
MONTH      → +30 days
ANNUAL     → +365 days
QUARTER    → +90 days
SEMIANNUAL → +180 days
ONCE       → skip (one-time, no renewal)
```

In `server.ts`, add `startLifecycleWorker(store, config)` — `setInterval` every 60 seconds.

---

## Phase 4 — Correctness Fixes

### 4.1 — EXPIRED checkout status

In `state.ts`:
- `expireCheckout()` and `expireCheckoutInTransaction()`: write `status = 'EXPIRED'` (currently writes `'ABANDONED'`)

In `routes/admin.ts` dashboard HTML:
- Add `.status-EXPIRED { font-weight: bold; color: #b45309; }` CSS

---

## Phase 5 — Dashboard Improvements

### 5.1 — Cancel mode toggle

Add `<form method="post" action="/admin/cancel-mode">` in dashboard header:
```html
<form method="post" action="/admin/cancel-mode">
  <select name="mode">
    <option value="period_end">period_end</option>
    <option value="immediate">immediate</option>
  </select>
  <button type="submit">Set</button>
</form>
```

### 5.2 — Subscription date controls

New endpoint: `POST /admin/subscriptions/:id/dates` accepting `{ currentPeriodEnd?, trialEndsAt?, cancelledAt? }`

Per-subscription row: inline form with date inputs and "Advance period to now" button (sets `currentPeriodEnd = now()`).

### 5.3 — Webhook config status in header

Show `WEBHOOK_TARGET_URL` value and whether signing secret is configured.

---

## New Env Vars

```env
# Existing (no changes required for Phase 1)
APPLICATION_ID=1234   # Numeric BC app ID — server formats as bc/account/product/1234 in responses
                      # Also accepts bc/account/product/1234 in inputs
```

No new env vars are required through Phase 4. Phase 5 date controls require no new env vars either.

---

## What to Do if BC API Behavior is Ambiguous

For anything marked "unconfirmed" in `knowledge/bigcommerce/unified-billing-api.md`:
1. Check the live BC sandbox by creating a real checkout and inspecting the network traffic
2. Ask BC partner support
3. Default to the most conservative interpretation (return less, validate more)

Do not guess and hard-code assumptions for unconfirmed behavior — document what you assumed in `unified-billing-api.md`.
