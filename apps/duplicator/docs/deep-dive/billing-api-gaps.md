# Billing API Gaps — App-Side Changes Required

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-25`
- Canonical sources: `lib/services/billing/bigcommerce.ts`, `src/server/billing-routes.ts`, `packages/billing-routes/src/index.ts`
- Reference spec: `knowledge/bigcommerce/unified-billing-api.md`

## Summary

The duplicator app's billing client (`lib/services/billing/bigcommerce.ts`) was built against the test server's non-standard API shape. It does not match the real BigCommerce Unified Billing API in two critical ways: ID format and mutation input structure. Connecting the app to the real BC API as-is will fail.

## Critical Gaps

### Gap 1 — Wrong CreateCheckout Input Structure

**Current app sends (flat object):**
```typescript
{
  checkout: {
    accountId: merchantAccountUuid,       // raw UUID
    description: "...",
    pricingPlan: { interval, price, trialDays },
    product: { id: applicationId, type: 'APPLICATION', productLevel: tier },
    redirectUrl: "...",
    scope: { id: storeHash, type: 'STORE' },
    subscriptionId: "bc/account/subscription/..."  // optional
  }
}
```

**Real BC expects (`items` array):**
```typescript
{
  checkout: {
    accountId: "bc/account/account/{merchantUUID}",
    items: [{
      product: { id: "bc/account/product/{appId}", type: 'APPLICATION', productLevel: tier },
      scope: { id: "bc/account/scope/{storeHash}", type: 'STORE' },
      pricingPlan: { interval, price, trialDays },
      description: "...",
      redirectUrl: "...",
      subscriptionId: "bc/account/subscription/..."  // optional, inside item
    }]
  }
}
```

**Fix:** Rewrite `createCheckout()` in `bigcommerce.ts` to use the `items` array format.

### Gap 2 — Wrong ID Formats

**Current (raw values):**
```typescript
filters: {
  productId: applicationId,    // e.g. "test-app" or "16267"
  scopeId: storeHash,          // e.g. "abc123"
  ...
}
```

**Real BC (namespaced global IDs):**
```typescript
filters: {
  productId: "bc/account/product/16267",
  scopeId: "bc/account/scope/abc123",
  ...
}
```

**Same issue in createCheckout:**
- `accountId` sent as raw UUID → must be `bc/account/account/{UUID}`
- `product.id` sent as raw app ID → must be `bc/account/product/{appId}`
- `scope.id` sent as raw store hash → must be `bc/account/scope/{storeHash}`

**Fix:** Add formatting helpers (`toScopeId`, `toProductId`, `toAccountId`) and extraction helpers (`extractStoreHash`) in `bigcommerce.ts`. Apply everywhere.

### Gap 3 — Subscription Response scopeId Contains Namespaced Form

After the server fix, subscriptions will return `scope.id = "bc/account/scope/{hash}"`. The app currently maps this directly to `scopeId` in `BillingSubscription`:

```typescript
scopeId: node.scope?.id ?? storeHash,  // will become "bc/account/scope/hash" instead of "hash"
```

**Fix:** Use `extractStoreHash(node.scope?.id)` when mapping subscription nodes so `BillingSubscription.scopeId` always holds the raw hash.

## Medium Gaps

### Gap 4 — `trialEndsAt` Not Returned by Real BC Subscriptions

The real BC API does not return `trialEndsAt` on subscription nodes. Trial information only comes through webhooks (`data.subscription.trial_ends_at`).

**Current impact:** The app does not read `trialEndsAt` from subscription nodes in the current code paths (it reads from webhooks). No functional breakage expected, but the `BillingSubscription` type should remove `trialEndsAt` from its optional fields to avoid future confusion.

### Gap 5 — `BC_APPLICATION_ID` Env Var Convention

**Current:** `BC_APPLICATION_ID=test-app` (arbitrary string)  
**Real BC:** Numeric app ID (e.g. `16267`)

The app formats the full ID in code: `bc/account/product/${applicationId}`. So `BC_APPLICATION_ID` should be just the numeric part. Update env examples and README.

## Implementation Plan

### Files to change

**`lib/services/billing/bigcommerce.ts`** (primary):

1. Add helpers at top:
```typescript
const toScopeId = (hash: string) => `bc/account/scope/${hash}`;
const toProductId = (id: string) => `bc/account/product/${id}`;
const toAccountId = (uuid: string) => `bc/account/account/${uuid}`;
const extractStoreHash = (scopeId: string) =>
  scopeId.startsWith('bc/account/scope/') ? scopeId.slice('bc/account/scope/'.length) : scopeId;
```

2. Update `createCheckout()`:
   - Wrap item fields under `items: [{ product, scope, pricingPlan, description, redirectUrl, subscriptionId? }]`
   - Format `accountId`, `product.id`, `scope.id` with namespace helpers

3. Update `listSubscriptionsByStore()` filters:
   - `productId: toProductId(applicationId)`
   - `scopeId: toScopeId(storeHash)`
   - Apply `extractStoreHash()` when mapping `node.scope?.id` to `scopeId` in the return value

**`lib/types/index.ts`** or wherever `BillingSubscription` is defined:
- Consider removing `trialEndsAt` from the type if it's there

**`.env.example`** and **`README.md`** or **`CLAUDE.md`**:
- Document that `BC_APPLICATION_ID` is the numeric BC app ID

### Dependency on billing-server Phase 1

These app changes must ship **together with** the billing server Phase 1 changes (items array + namespaced ID support). Do not ship app changes before the server accepts the new format.

## Testing

After changes, verify against the test billing server:

1. `CreateCheckout` → server receives items array, creates checkout, returns namespaced IDs
2. `ListSubscriptions` → filter by `bc/account/scope/{hash}` returns correct subscriptions
3. Subscription `scopeId` in app memory holds raw hash (not namespaced)
4. Full billing flow: checkout → approve → return → plan reconciled

## Related Docs

- [billing-lifecycle.md](./billing-lifecycle.md) — End-to-end billing flow
- [api-surface.md](../api-surface.md) — All billing routes
- `knowledge/bigcommerce/unified-billing-api.md` — Real BC API spec
