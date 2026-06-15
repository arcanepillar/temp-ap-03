# Billing Lifecycle

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `src/server/billing-routes.ts`, `packages/billing-routes/src/index.ts`, `lib/services/billing/**`, `lib/db.ts`, `prisma/schema.prisma`

## Purpose

This subsystem maps BigCommerce Unified Billing into app-level entitlements, channel allowances,
and merchant-facing plan state.

## Ownership Split

| Concern | Owner |
| --- | --- |
| subscription truth | BigCommerce Unified Billing |
| hosted checkout UI | BigCommerce |
| app plan tier names | this app |
| channel allowlist | this app |
| pending billing intent | this app via `BillingChange` |
| feature gating | this app via `Plan` |

## Persisted State

### `Plan`

Holds the merchant's current usable entitlement:

- `tier`
- `channelCount`
- `activatedChannelIds`
- `billingStatus`
- `subscriptionId`
- `trialEndsAt`
- `currentPeriodEnd`
- `cancelScheduledAt`

### `BillingChange`

Holds the merchant's in-flight or historical billing intent.

Important statuses:

- `pending_checkout`
- `pending_effective_date`
- `completed`
- `abandoned`
- `failed`

Common kinds:

- `initial_purchase`
- `upgrade`
- `add_channels`
- `downgrade`
- `remove_channels`
- `cancel`

## Pricing Model

Files:
- `lib/services/plan-enforcer.ts`
- `lib/services/billing/billing-logic.ts`

Rules:

- base price is defined per paid tier
- additional channels cost 50% of the base plan rate
- quotes are normalized to sorted unique channel ids

## Immediate Checkout Flow

Applies to:

- initial purchase
- upgrade
- added channels

Route:
- `POST /api/billing/checkout`

Steps:

1. Authenticate.
2. Read `Plan`, pending `BillingChange`, and billing identity.
3. Reject if another `pending_checkout` already exists.
4. Classify requested change.
5. Reject if change is actually a downgrade or channel reduction.
6. Ensure merchant account UUID is available.
7. Quote the requested tier/channel combination.
8. Create `BillingChange`.
9. Create hosted checkout through GraphQL.
10. Save checkout id/url back to the same row.
11. Browser redirects to checkout URL.

Failure recovery:

- if checkout creation fails, mark the row `failed`
- this prevents the store from being blocked forever by a stale `pending_checkout`

## Scheduled Change Flow

Applies to:

- downgrade
- remove channels

Route:
- `POST /api/billing/schedule-change`

Steps:

1. Authenticate.
2. Reject if a hosted checkout is already pending.
3. Replace any existing `pending_effective_date` row.
4. Verify the requested change is lower-cost.
5. Read active subscription from BC.
6. Sync local plan dates from the live subscription.
7. Create `BillingChange` with `status = pending_effective_date`.
8. Store `effectiveAt = currentPeriodEnd`.

When due:

- `POST /api/billing/apply-scheduled-change` starts the lower-price checkout
- the same `BillingChange` row is updated with checkout id/url and becomes `pending_checkout`

Cancellation of scheduled change:

- `POST /api/billing/cancel-scheduled-change`
- marks the row abandoned
- clears `cancelScheduledAt` in `Plan`

## Subscription Cancellation Flow

Route:
- `POST /api/billing/cancel`

Steps:

1. Authenticate.
2. Reject if another billing change is pending.
3. Cancel subscription through Unified Billing.
4. Create `BillingChange(kind = cancel)`.
5. If cancellation is immediate:
   - collapse `Plan` to free immediately
   - clear paid-only fields
   - complete the billing change
6. If cancellation is period-end:
   - keep current paid access
   - store `cancelScheduledAt` and `currentPeriodEnd`

## Checkout Return Flow

Route:
- `GET /api/billing/return`

Steps:

1. Find the billing change by `redirectNonce`.
2. Query live subscriptions from BC.
3. Select the active subscription.
4. If none is found:
   - abandon the billing change
   - redirect back with `?billing=abandoned`
5. If an active subscription is found:
   - sync plan from subscription
   - promote pending target channel ids into the plan
   - complete the billing change
   - redirect back with `?billing=success`

Why query subscriptions instead of trusting the return URL:

- the return redirect proves only that the merchant left checkout
- the subscription list is the actual source of truth

## Webhook Reconciliation Flow

Route:
- `POST /api/billing/webhook`

Steps:

1. Verify signed payload through `getBCVerify()`.
2. Normalize billing status and dates.
3. Map BC plan ids to app tiers.
4. Call `syncPlanFromWebhookPayload()`.
5. If webhook confirms a matching pending checkout:
   - complete the `BillingChange`
   - promote target channel ids into `Plan`

Important detail:

webhook payloads do not include the merchant's chosen channel allowlist, so that part must come
from the pending billing-change record.

## Status Semantics

### `Plan.billingStatus`

Used for merchant-facing current subscription health:

- `active`
- `cancelled`
- `past_due`
- `trialing`
- `suspended`

### `BillingChange.status`

Used for workflow orchestration:

- `pending_checkout`
- `pending_effective_date`
- `completed`
- `abandoned`
- `failed`

Do not confuse the two. `Plan.billingStatus` is not a replacement for `BillingChange.status`.

## What Lives In Config vs Database

### Config / code constants

- BC plan id env vars
- base plan pricing
- additional-channel rate
- BC application/account credentials

### Database

- which store has which subscription id
- which tier is currently active
- which channel ids the merchant is actually allowed to use
- which billing action is pending

## Uninstall / Reinstall Behavior

Uninstall revokes access but retains `Store`, `Plan`, and `BillingChange`.

Why:

- free-plan duplicate counts should survive reinstall
- billing reconciliation should not lose local history
- merchant account UUID and subscription linkage may still matter after reinstall

Consequence:

- billing code must tolerate stores whose install is currently revoked

## Debug Checklist

| Symptom | First checks |
| --- | --- |
| checkout button does nothing | `/api/billing/checkout`, env vars, pending checkout row |
| billing page shows stale tier | webhook delivery, `/api/billing/status`, `syncPlanFromWebhookPayload()` |
| merchant cannot change channels | `activatedChannelIds`, `channelCount`, pending billing change |
| downgrade never applies | `effectiveAt`, due scheduled change row, `apply-scheduled-change` |
