# Billing, Plans, And Gating Rebuild Guide

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `lib/billing/catalog.ts`, `src/server/billing-routes.ts`, `packages/billing-routes/src/index.ts`, `lib/services/billing/**`, `lib/services/plan-enforcer.ts`, `lib/services/channel-access.ts`, `src/db/schema.ts`, `drizzle/**`

## Summary

Duplicator uses BigCommerce Unified Billing as the subscription source of truth, but the app owns
feature entitlements, selected channel allowlists, free-plan quota, restore/history access, and
pending billing intent.

This split is important:

- BigCommerce knows whether a subscription is active.
- Duplicator knows what features that subscription unlocks.
- Duplicator knows which store channels the merchant selected.
- Duplicator records pending billing operations so webhook and return routes can reconcile safely.

## Ownership Table

| Concern | Owner |
| --- | --- |
| Hosted checkout UI | BigCommerce |
| Subscription status | BigCommerce Unified Billing |
| Product level string | BigCommerce, mapped through app catalog |
| Plan feature matrix | `lib/billing/catalog.ts` |
| Prices and channel add-on math | `@arcane/billing` plus app catalog |
| Selected channel IDs | Duplicator `Plan.activatedChannelIds` |
| Free duplicate count | Duplicator `Plan.duplicateCount` |
| Free channel lock | Duplicator `Plan.lockedChannelId` |
| Pending checkout/schedule/cancel intent | Duplicator `BillingChange` |
| Cross-app subscription snapshot | Platform API, eventually consistent |

## Plan Catalog

Current catalog file:

- `lib/billing/catalog.ts`

Plan keys:

- `free`
- `starter`
- `pro`
- `plus`

Catalog version:

- `2026-05-10`

Feature matrix:

| Feature | Free | Starter | Pro | Plus |
| --- | --- | --- | --- | --- |
| Full copy | yes | yes | yes | yes |
| Duplicate quota | 5 total | unlimited | unlimited | unlimited |
| Channel access | first-use lock | paid selected channels | paid selected channels | paid selected channels |
| History | no | yes | yes | yes |
| Restore | no | yes | yes | yes |
| Selective widgets | no | no | yes | yes |
| Drag/drop editor | no | no | yes | yes |
| Rearrange | no | no | yes | yes |
| Layout export/import | no | no | yes | yes |
| Multi-page copy | no | no | no | yes |

Prices:

| Plan | Base price | Included channels | Extra channel price |
| --- | ---: | ---: | ---: |
| Free | $0 | 1 locked channel | N/A |
| Starter | $19/month | 1 | $9.50/month |
| Pro | $49/month | 1 | $24.50/month |
| Plus | $79/month | 1 | $39.50/month |

The catalog stores money in integer cents. UI converts cents to dollars for display. BigCommerce
checkout payloads also receive dollar values at the API boundary.

## Shared Billing Catalog DSL

Future apps should define plans through a shared billing catalog DSL instead of hand-wiring
pricing, product levels, entitlements, UI cards, and tests separately.

Example:

```ts
export const catalog = defineBillingCatalog({
  currencyCode: "USD",
  plans: {
    starter: {
      label: "Starter",
      productLevel: "starter",
      monthlyPriceCents: 1900,
      annualPriceCents: 19000,
      includedChannels: 1,
      extraChannelPriceCents: 950,
      features: ["history", "restore"],
    },
  },
})
```

The DSL should generate or validate:

- entitlement matrix
- quote math
- checkout item payloads
- annual/monthly interval options
- BigCommerce product-level mappings
- pricing UI data
- Platform API subscription snapshot fields
- plan gate tests

## BigCommerce Product Levels

Each paid plan has a `providerProductLevel`:

- Starter: `BC_PLAN_ID_STARTER` or `starter`
- Pro: `BC_PLAN_ID_PRO` or `pro`
- Plus: `BC_PLAN_ID_PLUS` or `plus`

BigCommerce webhook payloads and subscription listings return product levels. The app maps those
strings back to internal plan keys. Unknown non-empty product levels fail closed to free access and
set reconciliation metadata for follow-up.

## Database State

### `Plan`

`Plan` is the current usable entitlement snapshot.

Key fields:

- `tier`: internal app plan key.
- `duplicateCount`: free-plan quota counter.
- `channelCount`: number of covered selected channels.
- `lockedChannelId`: first channel used on free plan.
- `activatedChannelIds`: explicit paid-plan channel allowlist.
- `billingStatus`: `active`, `trialing`, `past_due`, `suspended`, or `cancelled`.
- `subscriptionId`: BigCommerce namespaced subscription ID.
- `billingInterval`: current interval from BC, typically `MONTH`.
- `currencyCode`: currently `USD`.
- `priceCents`: current total subscription amount.
- `providerProductLevel`: BigCommerce product level.
- `catalogVersion`: catalog version used during reconciliation.
- `reconciliationStatus`: `ok` or warning state.
- `entitlementsJson`: resolved entitlement snapshot.
- `trialEndsAt`, `currentPeriodEnd`, `cancelScheduledAt`.

### `BillingChange`

`BillingChange` is durable workflow state for billing intent.

Kinds:

- `initial_purchase`
- `upgrade`
- `add_channels`
- `downgrade`
- `remove_channels`
- `cancel`

Statuses:

- `pending_checkout`
- `pending_effective_date`
- `completed`
- `abandoned`
- `failed`

Important fields:

- `targetTier`
- `targetChannelIds`
- `quotedAmount`
- `billingInterval`
- `targetSubscriptionId`
- `checkoutId`
- `checkoutUrl`
- `redirectNonce`
- `effectiveAt`
- `completedAt`
- `failureReason`

## Shared Billing Routes

Duplicator delegates most billing route behavior to `@arcane/billing-routes`. The app injects:

- session getter
- BigCommerce signed payload verifier
- app origin getter
- Drizzle plan and billing-change helpers
- catalog helpers
- reconciliation helpers
- BigCommerce Unified Billing client
- event recorder
- channel normalizer
- local checkout URL rewrite hook

Registered routes:

| Route | Purpose |
| --- | --- |
| `GET /api/billing/status` | current plan, pending change, pricing snapshot |
| `GET /api/billing/upgrade` | compatibility redirect for older links |
| `POST /api/billing/webhook` | signed BigCommerce billing webhook |
| `GET /api/billing/return` | hosted checkout return reconciliation |
| `POST /api/billing/checkout` | initial purchase, upgrade, add-channel checkout |
| `POST /api/billing/schedule-change` | schedule downgrade or channel reduction |
| `POST /api/billing/apply-scheduled-change` | convert due scheduled change to checkout |
| `POST /api/billing/cancel-scheduled-change` | abandon scheduled change |
| `POST /api/billing/cancel` | cancel active subscription |
| `POST /api/billing/free-channel` | lock free plan to a channel |
| `POST /api/billing/clear-pending-checkout` | abandon stalled checkout |

## Immediate Checkout Flow

Applies to:

- first paid purchase
- tier upgrade
- channel additions

Steps:

1. Authenticate.
2. Parse `planKey` or legacy `tier`.
3. Normalize channel IDs.
4. Load current `Plan`.
5. Load pending `BillingChange`.
6. Load billing identity.
7. Reject if a checkout is already pending.
8. Classify billing change.
9. Reject downgrades and channel removals. They use scheduled change.
10. Resolve merchant account UUID.
11. Quote target plan/channel set.
12. Create `BillingChange(status = pending_checkout)`.
13. Create BigCommerce hosted checkout.
14. Persist `checkoutId` and `checkoutUrl`.
15. Record `billing.checkout`.
16. Return checkout URL to client.
17. Client redirects merchant to hosted checkout.

Failure behavior:

- If checkout creation fails after creating `BillingChange`, the row is marked `failed`.
- This prevents merchants from being blocked by a stale `pending_checkout`.

## Checkout Return Flow

Route:

- `GET /api/billing/return?nonce=...`

Steps:

1. Lookup `BillingChange` by nonce.
2. If already `completed`, redirect success.
3. If not `pending_checkout`, redirect abandoned.
4. List live subscriptions from BigCommerce.
5. Select active or trialing subscription.
6. If no paid subscription exists, abandon the change and redirect abandoned.
7. Sync `Plan` from live subscription.
8. Promote `BillingChange.targetChannelIds` into `Plan.activatedChannelIds`.
9. Mark `BillingChange` completed.
10. Redirect to app home with `?billing=success`.

Important invariant:

The return URL does not prove payment success. The subscription list is the source of truth.

## Webhook Flow

Route:

- `POST /api/billing/webhook`

Payload:

```json
{ "signed_payload_jwt": "<jwt>" }
```

Steps:

1. Parse JSON body.
2. Require `signed_payload_jwt`.
3. Verify payload with BigCommerce shared secret.
4. Extract `store_hash`.
5. Normalize subscription:
   - `status`
   - `plan_id`
   - `id`
   - `current_period_end`
   - `trial_ends_at`
   - `channel_count`
6. Map `plan_id` to internal tier.
7. Call `syncPlanFromWebhookPayload()`.
8. Complete matching pending checkout if the webhook confirms it.
9. Enqueue Platform subscription snapshot.
10. Send lifecycle notification if transition warrants it.

Important invariant:

Webhook payloads do not include the merchant's selected channel allowlist. If a webhook matches a
pending checkout, channel IDs come from `BillingChange.targetChannelIds`. Otherwise the app clips
existing selected IDs to the new channel count.

## Scheduled Downgrade Or Channel Reduction

Applies to:

- lower tier
- fewer selected channels

Steps:

1. Authenticate.
2. Reject if hosted checkout is pending.
3. Abandon any existing scheduled change.
4. Classify requested change.
5. Require `downgrade` or `remove_channels`.
6. Read active subscription from BigCommerce.
7. Sync local plan dates from active subscription.
8. Create `BillingChange(status = pending_effective_date)`.
9. Set `effectiveAt = currentPeriodEnd`.
10. Billing UI shows scheduled change.

When due:

1. `POST /api/billing/apply-scheduled-change`.
2. Verify pending effective-date change exists and is due.
3. Create lower-price checkout.
4. Mark row `pending_checkout`.
5. Merchant confirms checkout.
6. Return/webhook reconciliation completes change.

## Cancellation

Route:

- `POST /api/billing/cancel`

Steps:

1. Authenticate.
2. Reject if another billing change is pending.
3. If already free with no subscription, return no-op success.
4. Call BigCommerce `cancelSubscription`.
5. Create `BillingChange(kind = cancel)`.
6. If cancellation is immediate:
   - set tier to free
   - clear paid channel IDs
   - status cancelled
   - complete billing change
7. If cancellation is future-effective:
   - keep paid access
   - set `cancelScheduledAt`
   - keep `currentPeriodEnd`

## Channel Gating

Server-side gate:

- `lib/services/channel-access.ts`

Rules:

- Free plan:
  - If `lockedChannelId` is null, the request may proceed.
  - First successful duplication locks the channel.
  - If locked to another channel, reject.
- Paid plan:
  - If `activatedChannelIds` has values, requested channel must be in that list.
  - If no explicit allowlist exists, fallback to deterministic eligible channels up to `channelCount`.

Why fallback exists:

Legacy paid records may have channel count but not selected channel IDs. Fallback prevents breaking
existing stores while nudging future flows toward explicit allowlists.

## Feature Gating

Server-side gates:

- Duplicate route checks free count and selective access.
- History route requires Starter+.
- Restore routes require Starter+.
- Layout export/import require Pro+.
- Rearrange/editor routes are UI-gated Pro+, and writes still flow through duplicate route gates.
- Multi-page is UI-gated Plus+, and each duplicate call still enforces channel/plan constraints.

Client-side gates:

- `PlanGate`
- `AppNav`
- feature cards
- billing upgrade prompts

Rebuild rule:

Client gates improve UX. Server gates protect data.

## Shared Entitlement Decision Contract

Move plan, feature, channel, quota, and billing-action checks behind a shared entitlement decision
API before app #2 copies these patterns.

Recommended action helpers:

- `canUseFeature(store, featureKey)`
- `canAccessChannel(store, channelId)`
- `canDuplicate(store, input)`
- `canUseBillingAction(store, actionKey)`

Decision shape:

```ts
type EntitlementDecision = {
  allowed: boolean
  reason:
    | "allowed"
    | "requires_plan"
    | "channel_not_allowed"
    | "quota_exceeded"
    | "billing_status_blocked"
    | "pending_checkout"
    | "unknown_product_level"
  requiredPlan?: "starter" | "pro" | "plus"
  upgradeAction?: "checkout" | "contact_support" | "none"
  messageKey: string
}
```

Use the same decision object for:

- server-side route enforcement
- client disabled states and upgrade prompts
- billing checkout prompts
- structured logs
- AppEvent metadata
- support/admin repair diagnostics

Fail closed when the app cannot map a BigCommerce product level, billing status, or plan state.

## Trialing, Past Due, Suspended

Billing status semantics:

- `trialing`: paid access.
- `active`: paid access.
- `past_due`: restrict to free-tier behavior unless product policy changes.
- `suspended`: restrict to free-tier behavior.
- `cancelled`: free-tier behavior.

If a rebuild changes these semantics, update both plan enforcement and billing docs.

## Platform Snapshot After Billing

After plan reconciliation, the app enqueues a Platform API subscription snapshot containing:

- app name and slug
- plan key
- product level
- status
- billing interval
- price cents
- currency code
- selected channel IDs
- entitlements JSON
- current period end
- trial end
- reconciliation status
- source: `bigcommerce-unified-billing`

This snapshot is for cross-app context and reporting. App-local `Plan` remains the source of truth
for Duplicator enforcement.

## Local Billing Test Server

For local development, set:

```env
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
```

Duplicator has a local checkout-page proxy:

- `/api/billing/checkout-page`
- `/api/billing/checkout-page/approve`
- `/api/billing/checkout-page/abandon`

Why:

Chrome Private Network Access can block navigation from a public app origin to localhost. The app
proxies the local billing test page through the app origin.

## Tests To Rebuild

Minimum tests:

- catalog validation
- quote calculation for each plan and channel count
- product level mapping
- free quota enforcement
- free channel lock
- paid channel allowlist
- initial purchase classification
- upgrade classification
- add-channel classification
- downgrade scheduling
- channel reduction scheduling
- checkout return idempotency
- webhook idempotency
- cancellation no-op when already free
- unknown product level fails closed
