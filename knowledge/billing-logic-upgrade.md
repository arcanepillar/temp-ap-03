# Unified Billing Integration: Analysis & Gap Plan

## Context

The user wants a thorough comparison of the current production billing implementation (using the Duplicator app as the reference) against the attached production integration guide (`bigcommerce-unified-billing-production-guide.md`). This is an analysis-first task; implementation of any gaps follows only after review.

---

## Summary Verdict

**Our implementation is significantly more advanced than the attached guide in almost every dimension.** The guide is a "getting started" reference; our codebase is a production-grade billing engine built on top of it. Where they differ, our code is correct and the guide is the simplified version.

---

## What We Have (That the Guide Covers)

### ✅ GraphQL Client (`packages/bigcommerce-billing/src/client.ts`)

- Correct endpoint: `POST https://api.bigcommerce.com/accounts/{partnerAccountUuid}/graphql`
- Correct auth header: `X-Auth-Token` with account-level API token
- All four operations implemented: `CreateCheckout`, `ListSubscriptions`, `CancelSubscription`, and `FetchCheckout` (via the billing-server proxy for local dev)
- URN translation helpers (`toScopeId`, `toProductId`, `toAccountId`, `extractStoreHash`) — all correct
- `normalizeMoneyValue` handles BC returning prices as strings or numbers — our code handles this; the guide does not mention it
- `buildGraphQlUrl` normalizes four different URL formats — more robust than the guide's single hardcoded form
- **Our code is MORE correct than the guide** on the `productLevel` filter: we use `productLevel !== undefined` (keeps empty string) and `|| 'free'` (maps empty string to free). The guide naively checks truthy, which would silently drop subscriptions with `productLevel: ""`

### ✅ Checkout Creation (`packages/billing-routes/src/index.ts` → `POST /api/billing/checkout`)

- Builds correct nested `items[]` structure (not flat object like some examples show)
- Includes `subscriptionId` in item only for updates (not new checkouts)
- `trialDays` only for initial purchases — never for subscription updates (correct per BC constraints)
- Price calculated server-side from catalog; client-submitted price is never trusted
- Idempotency: rejects if a `pending_checkout` BillingChange already exists for the store
- On failure, marks BillingChange as `failed` to prevent permanent blocking

### ✅ Subscription Querying (`listSubscriptionsByStore`)

- Filters by both `productId` and `scopeId` (critical — partner-level API sees all apps)
- Silently drops incomplete nodes rather than throwing
- Pagination: currently fetches without `first` arg; BC default is 10 (see gap #1 below)

### ✅ Cancellation (`POST /api/billing/cancel`)

- Calls `cancelSubscription` with namespaced subscription ID
- Detects immediate vs. period-end cancellation by comparing `cancelledAt` to `Date.now()`
- Immediate: collapses to free in DB immediately
- Period-end: stores `cancelScheduledAt`, keeps paid access until then
- The guide's `canUsePaidFeature()` pattern is implemented more richly via plan-enforcer + billing status

### ✅ Billing Webhook (`POST /api/billing/webhook`)

- JWT-verified with `CLIENT_SECRET` (HMAC-SHA256)
- Idempotent: checks if state already matches before re-reconciling
- Returns HTTP 200 quickly; reconciliation errors do not block the 200 response
- Race condition: if BillingChange record is missing on webhook arrival, applies subscription fields and logs a warning rather than failing
- `plan_id` resolved via catalog with `BC_PLAN_ID_*` env var overrides; unknown non-empty values fail closed to `free`

### ✅ Checkout Return Handler (`GET /api/billing/return`)

- Uses `redirectNonce` for idempotency (same URL can be hit twice safely)
- Queries live subscriptions as source of truth (not redirect params — correct per BC docs)
- Promotes merchant's chosen `targetChannelIds` from BillingChange into Plan
- On no active subscription: abandons change and redirects with `?billing=abandoned`

### ✅ Plan Config & Pricing (`apps/duplicator/lib/billing/catalog.ts`)

- Versioned catalog (`2026-05-10`)
- First channel at full price; each additional at 50% — matches guide's formula exactly
- Pricing stored in cents to avoid float precision issues (guide stores in dollars — minor risk)
- `BC_PLAN_ID_*` env var overrides for deployed `productLevel` values (guide doesn't cover this)

### ✅ Access Control (`lib/services/plan-enforcer.ts`)

- Server-side feature gates per tier
- Paid access persists through `cancelScheduledAt` date (CANCELLING state)
- Guide's `canUsePaidFeature()` is a simplified version of what we have

### ✅ Prisma Schema

- More complete than the guide's example model
- `BillingChange` model (audit trail + idempotency) — **not in guide**
- `cancelScheduledAt`, `lockedChannelId`, `activatedChannelIds[]`, `entitlementsJson`, `catalogVersion`, `reconciliationStatus` — **not in guide**
- Prices stored in cents (`priceCents Int`) vs guide's `Decimal` dollars

### ✅ Channel Management

- `POST /api/billing/free-channel` — locks free plan to first channel on first use
- Merchant-selected channel IDs stored in `BillingChange.targetChannelIds` at checkout time
- Channel allowlist promoted into `Plan.activatedChannelIds` after subscription confirmed
- Webhook `channel_count` used as fallback hint only; merchant selection always wins

### ✅ Shared Package Architecture (`@arcane/billing-routes`)

- Factory pattern with dependency injection — exactly what guide section 20 recommends
- Config-driven per app (appKey, applicationId, plans, redirectUrl)
- All 11 billing routes implemented in one shared package consumed by duplicator (and widgets)

### ✅ Lifecycle Notifications (`lib/services/billing/notifications.ts`)

- Resend email on plan transitions
- Brevo CRM list management — **not in guide**

### ✅ Platform API Sync (`lib/platform-sync.ts`)

- Subscription snapshots sent to Platform API after every plan state change
- Usage rollup cron — **not in guide**

### ✅ Scheduled Changes (Downgrades)

- `POST /api/billing/schedule-change` — defers downgrade/channel removal to period end
- `POST /api/billing/apply-scheduled-change` — converts pending change to checkout
- `POST /api/billing/cancel-scheduled-change` — voids pending change
- **Not in the guide at all**

### ✅ Trial Reminders

- `POST /api/internal/trial-reminders` — sends email 3 days before trial ends
- **Not in the guide**

---

## Gaps: What the Guide Has That We May Need to Review

### Gap 1 — `ListSubscriptions` Missing `first: 50` and Pagination

**Severity: Low-Medium**

Our `LIST_SUBSCRIPTIONS_QUERY` in `packages/bigcommerce-billing/src/client.ts:76` does not pass `first:` to `subscriptions(filters: $filters)`. BC default page size is 10. For stores with many subscriptions (unlikely for one store+app combo, but theoretically possible if BC returns historical cancelled ones), we could silently miss subscriptions.

**Recommendation:** Add `first: 50` to the query, and if `hasNextPage` is true, log a warning (full pagination is overkill for one store).

**Files to change:**

- `packages/bigcommerce-billing/src/client.ts` — add `first: 50` and `pageInfo { hasNextPage }` to `LIST_SUBSCRIPTIONS_QUERY`, log warning if `hasNextPage = true`

---

### Gap 2 — No Periodic Reconciliation Cron

**Severity: Medium**

The guide (section 13 & 18) explicitly recommends running a periodic job every 1–6 hours to reconcile all ACTIVE, CHECKOUT_PENDING, and CANCELLING subscriptions against the live BC API. This guards against:

- Webhook delivery failures
- Status changes that happen outside the checkout flow (e.g., BC-initiated PAST_DUE → SUSPENDED → CANCELLED)
- Stores stuck in `CHECKOUT_PENDING` after 24h checkout expiry

Currently, our `internal-routes.ts` has:

- `POST /api/internal/platform-sync` — sends cached snapshots to Platform API
- `POST /api/internal/rollup` — usage metrics rollup
- `POST /api/internal/trial-reminders` — trial expiry emails

**Missing:** A `POST /api/internal/billing-reconcile` route that:

1. Finds stores with `billingStatus` in `['active', 'trialing', 'cancelling', 'past_due', 'suspended']` where `lastSyncedAt` is null or > 4 hours ago
2. Calls `listSubscriptionsByStore()` for each
3. Calls `syncPlanFromSubscription()` to update local state
4. Detects `CHECKOUT_PENDING` BillingChanges older than 24h and marks them `abandoned`

**Files to change:**

- `apps/duplicator/src/server/internal-routes.ts` — add `/api/internal/billing-reconcile` route
- `apps/duplicator/lib/db.ts` — add `getStoresForBillingReconciliation()` query helper
- `apps/duplicator/prisma/schema.prisma` — add `lastSyncedAt DateTime?` to `Plan` model (already exists as `lastSyncedAt` — **check**)

> **Note:** Check if `Plan` model already has a `lastSyncedAt` field. If not, add migration.

---

### Gap 3 — No `FetchCheckout` Operation in Production Client

**Severity: Low**

The guide uses `FetchCheckout` as a diagnostic / pending checkout recovery tool. Our `@arcane/bigcommerce-billing` client does not expose `fetchCheckout()`. The billing-server local proxy uses it, but the production client omits it.

**When it matters:** If a merchant completes checkout but our `/api/billing/return` handler fails before querying subscriptions, we have no direct way to inspect the checkout's completion status. We currently rely on `listSubscriptionsByStore()` at the return handler, which is correct per BC docs — subscriptions are the source of truth, not checkout status. So this gap is low risk.

**Recommendation:** Add `fetchCheckout(checkoutId: string)` to `BillingClient` interface and `createBigCommerceBillingClient` as a diagnostic helper. No route change needed — this is a utility for debugging stuck checkouts manually.

**Files to change:**

- `packages/bigcommerce-billing/src/client.ts` — add `fetchCheckout` method
- `packages/bigcommerce-billing/src/types.ts` — add to `BillingClient` interface

---

### Gap 4 — No `PAST_DUE` / `SUSPENDED` Access Control Logic

**Severity: Low-Medium**

Our `BillingStatus` type includes `'past_due'` and `'suspended'` but there is no explicit handling in plan-enforcer for what features to allow/block in these states. The webhook reconciliation maps these statuses and stores them, but `canUsePaidFeature()` equivalent logic (in the plan-enforcer) does not account for them.

**Guide says:** Implied that `PAST_DUE` and `SUSPENDED` should not have full paid access (BC handles the payment failure; we should mirror the restriction).

**Recommendation:** Audit `lib/services/plan-enforcer.ts` to ensure `past_due` and `suspended` statuses are either:
a) Treated as active (BC is handling the grace period) — intentional permissiveness
b) Blocked from paid features — strict enforcement

Pick a policy and document it. Currently the behaviour is implicit/undefined.

**Files to change:**

- `apps/duplicator/lib/services/plan-enforcer.ts` — explicit handling + comment
- `apps/duplicator/docs/billing-lifecycle.md` — document the policy

---

### Gap 5 — `cancelledAt` Field Not Stored After Cancellation

**Severity: Low**

When `cancelSubscription` is called, `cancelledAt` is stored as `cancelScheduledAt` in the Plan model (for period-end cancellations) and as `currentPeriodEnd`. But there is no dedicated `cancelledAt` field on the Plan — the guide's schema has one. This is a naming distinction; the data is preserved, just under a different field name. No functional gap, but the `cancelScheduledAt` field could be confused with a scheduled-downgrade change (which also uses the same field).

**Not a priority** — current implementation is correct, just documented differently.

---

### Gap 6 — Security: No CSRF Protection on Billing Action Routes

**Severity: Medium (per guide section 17)**

The guide's security checklist calls out CSRF protection on app actions. Our billing routes (`/api/billing/checkout`, `/api/billing/cancel`, etc.) are POST endpoints protected by BigCommerce embed session validation. Whether this constitutes sufficient CSRF protection (vs. a CSRF token) should be verified.

BigCommerce embedded app sessions use the `context` JWT which is origin-bound, providing implicit CSRF protection. This is likely sufficient, but should be documented explicitly.

**Recommendation:** Verify that `getSessionFromRequest()` validates the BC context JWT on every billing POST and document this as the CSRF mitigation strategy. No code change likely needed, but add a comment.

---

## Implementation Priority Order

If implementing gaps, do them in this order:

1. **Gap 2 (Periodic Reconciliation)** — highest business risk; webhook failures leave stores stuck
2. **Gap 1 (Pagination `first: 50`)** — small change, prevents silent subscription misses
3. **Gap 4 (PAST_DUE/SUSPENDED Policy)** — document and enforce a clear policy
4. **Gap 3 (FetchCheckout)** — diagnostic utility, low priority
5. **Gap 6 (CSRF documentation)** — document existing protection

---

## Correctness Verdict: Our Code vs. The Guide

| Area                          | Our Code                        | The Guide               | Verdict                      |
| ----------------------------- | ------------------------------- | ----------------------- | ---------------------------- |
| GraphQL client structure      | Factory + DI                    | Inline function         | **Ours is better**           |
| URN translation               | Correct + extractStoreHash      | Correct                 | **Equal**                    |
| `productLevel` empty string   | `!== undefined` + `\|\| 'free'` | Truthy check (wrong)    | **Our code is correct**      |
| Price stored in cents         | Yes (`priceCents Int`)          | Dollars (`Decimal`)     | **Ours is safer**            |
| Idempotency (checkout)        | `redirectNonce` + pending check | None                    | **Ours is production-grade** |
| Scheduled downgrades          | Full flow                       | Not covered             | **Ours only**                |
| Channel entitlement           | `activatedChannelIds[]`         | `channelCount` Int only | **Ours is richer**           |
| Reconciliation cron           | Missing                         | Recommended             | **Gap**                      |
| `first: 50` pagination        | Missing                         | Recommended             | **Gap**                      |
| Trial reminders               | Implemented                     | Not covered             | **Ours only**                |
| Platform API sync             | Implemented                     | Not covered             | **Ours only**                |
| BillingChange audit log       | Full model                      | Not covered             | **Ours only**                |
| Webhook idempotency           | Full state machine              | Basic check             | **Ours is better**           |
| `PAST_DUE`/`SUSPENDED` policy | Implicit                        | Not specified           | **Gap**                      |

---

## Files to Be Modified (If Implementing)

### Gap 1 — Pagination

- `packages/bigcommerce-billing/src/client.ts` (LIST_SUBSCRIPTIONS_QUERY + hasNextPage warning)

### Gap 2 — Reconciliation Cron

- `apps/duplicator/src/server/internal-routes.ts` (new route)
- `apps/duplicator/lib/db.ts` (new query helper)
- `apps/duplicator/prisma/schema.prisma` (verify `lastSyncedAt` exists on Plan)

### Gap 3 — FetchCheckout

- `packages/bigcommerce-billing/src/client.ts`
- `packages/bigcommerce-billing/src/types.ts`

### Gap 4 — PAST_DUE/SUSPENDED Policy

- `apps/duplicator/lib/services/plan-enforcer.ts`

---

## Verification (After Implementation)

1. **Unit tests:** Run `pnpm test` in `apps/duplicator/` — billing-logic and reconcile tests should pass
2. **Type check:** `pnpm typecheck` across all apps
3. **Lint:** `pnpm lint`
4. **Manual reconcile test:** Call `POST /api/internal/billing-reconcile` via curl with `CRON_SECRET` header; verify it updates `lastSyncedAt` without errors
5. **Pagination test:** Confirm `first: 50` is present in GraphQL request body via network log or billing-server log
6. **FetchCheckout test:** Call the new method against the local billing-server (`http://localhost:4010`); verify correct response shape
