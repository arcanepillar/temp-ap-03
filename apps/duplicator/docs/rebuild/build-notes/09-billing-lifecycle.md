# 09. Billing Lifecycle

## Goal

Implement Unified Billing, local plan snapshots, billing changes, pending checkout recovery, and
server-side entitlement checks.

## Why This Exists

Billing is both product UX and security. Merchants must not get stuck in invisible pending states,
and paid features must be enforced server-side.

## Learn Before Coding

- BigCommerce Unified Billing product levels.
- Difference between `Plan` and `BillingChange`.
- Why webhook and checkout return both reconcile state.
- Why billing action checks must be server-side.

## Files To Create

```txt
apps/duplicator/lib/billing/catalog.ts
apps/duplicator/src/server/routes/billing.ts
apps/duplicator/lib/services/billing/
packages/billing/
packages/billing-catalog/
packages/bigcommerce-billing/
packages/billing-routes/
```

## Routes

```txt
GET /api/billing/status
POST /api/billing/checkout
GET /api/billing/return
POST /api/billing/webhook
POST /api/billing/clear-pending-checkout
POST /api/billing/cancel
POST /api/billing/schedule-change
```

## Required State

- current tier
- billing status
- interval
- trial state and trial expiry when trials are offered
- included channel count
- selected/covered channels
- additional channel charges or explicit not-applicable reason
- pending checkout
- scheduled change
- cancellation
- subscription ID, product level, scope ID, plan alias, and last synchronized timestamp
- webhook reconciliation result
- billing timeline and audit fields

## Required Test Cases

```txt
free install
paid install
trial start if offered
trial expiry if offered
checkout started
checkout return success
checkout abandoned
webhook before return
return before webhook
webhook replay
upgrade
downgrade or scheduled downgrade
cancel
reinstall after cancellation
pending checkout continue
pending checkout clear
channel add/remove pricing if channel billing is enabled
usage billing explicitly not applicable unless the app declares usage charges
```

## Acceptance Criteria

- Checkout creates durable `BillingChange`.
- Return and webhook are idempotent.
- Stale pending checkout can be continued or cleared.
- Billing timeline is visible in app/admin.
- Entitlement decisions fail closed for unknown product levels.
- Plan IDs, names, prices, product levels, intervals, and trial settings match BigCommerce Unified
  Billing setup, app UI, docs, and Marketplace listing.
- Usage billing and channel-discount billing are either tested or explicitly marked not applicable
  with a product-specific reason.

## Verification

```bash
pnpm --filter duplicator test -- billing
pnpm --filter duplicator test -- billing-webhook
pnpm --filter duplicator test -- plan-enforcer
```

## Codex Review Questions

- Why is `Plan` a local snapshot rather than direct BigCommerce truth?
- What happens if webhook arrives before return?
- What happens if return arrives but webhook never arrives?
- Which billing states block product actions?
