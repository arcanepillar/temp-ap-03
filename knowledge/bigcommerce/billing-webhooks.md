# BigCommerce Billing Webhooks

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`
- Seed source: `apps/duplicator/app/api/billing/*.ts`, `apps/duplicator/lib/services/billing/*.ts`

## Summary

Billing state is owned by BigCommerce Unified Billing. The app should start immediate checkouts for
purchases/upgrades, store period-end changes durably, and reconcile live subscription state back
into local plan entitlements.

## Rules And Invariants

- Webhook payloads are verified through the same signed-payload verification path used by app load.
- Unified Billing uses one subscription per store.
- The app may still own feature entitlements, channel allowlists, and pending billing intent.
- Immediate changes should use hosted checkout.
- Lower-cost changes may need a scheduled-change path that becomes due later.
- Webhook routes must be idempotent — the same payload delivered twice must produce the same DB state.
- Webhook routes must return `200` quickly. Do not let slow DB writes delay the response past BC's timeout.

## Webhook Delivery

BigCommerce will retry webhook delivery on non-2xx responses. Write the route to be idempotent:
compare the incoming `status` and `plan_id` against what's already stored — if they match, return
`200` immediately without re-running reconciliation. If they differ, run reconciliation and return
`200` when done.

The retry window and backoff schedule are not officially documented. Assume retries happen within
minutes to hours. Design the DB writes so a concurrent duplicate delivery cannot corrupt state
(use upsert, not insert).

## Signature Verification

The webhook body is:

```json
{ "signed_payload_jwt": "<jwt>" }
```

The JWT is signed with `CLIENT_SECRET` (HMAC-SHA256, same secret used for app-load payload
verification). Verify before reading any payload fields:

```ts
import { verify } from 'jsonwebtoken';

export function verifyBillingWebhook(body: unknown, clientSecret: string) {
  if (!body || typeof body !== 'object' || !('signed_payload_jwt' in body)) {
    throw new Error('missing signed_payload_jwt');
  }
  return verify((body as any).signed_payload_jwt, clientSecret) as BillingWebhookPayload;
}
```

Return `401` on verification failure. Return `400` if the body is malformed. Never process an
unverified payload.

## Webhook Payload Format

After verifying, the decoded payload is:

```json
{
  "store_hash": "abc123",
  "data": {
    "subscription": {
      "id": "bc/account/subscription/{UUID}",
      "status": "ACTIVE",
      "plan_id": "starter",
      "current_period_end": "2024-09-05T00:00:00.000Z",
      "trial_ends_at": null,
      "channel_count": 1
    }
  }
}
```

When a subscription is cancelled or the store has no active subscription, `data.subscription` is `null`.

**Field notes:**
- `store_hash` — raw store hash (not namespaced)
- `status` — uppercase enum (`ACTIVE`, `CANCELLED`, `TRIALING`, `EXPIRED`); normalize to lowercase for local `billingStatus`
- `plan_id` — the `productLevel` string set when creating the subscription; resolve through the
  app billing catalog, with optional `BC_PLAN_ID_*` aliases for provider-specific values
- `trial_ends_at` — only present on `TRIALING` subscriptions; null otherwise
- `channel_count` — number of channels in the subscription; the app uses this as a hint but owns the actual channel allowlist

**Important:** The webhook payload does NOT include the merchant's chosen channel allowlist. That must come from the pending `BillingChange` record in the app's DB.

**Assumed events** (not officially documented): subscription created, status changed, subscription cancelled, subscription renewed. Verify against a live BC sandbox.

## Idempotency Pattern

```ts
// In the webhook route handler:
const payload = verifyBillingWebhook(body, env.CLIENT_SECRET);
const storeHash = payload.store_hash;
const incoming = payload.data.subscription;

const store = await db.store.findUnique({ where: { storeHash } });
if (!store) return new Response('store not found', { status: 404 });

// If state already matches, skip reconciliation
if (store.billingStatus === incoming?.status?.toLowerCase() &&
    store.billingPlan === resolvePlanTier(incoming?.plan_id)) {
  return new Response('ok', { status: 200 });
}

await syncPlanFromWebhookPayload(store, incoming);
return new Response('ok', { status: 200 });
```

## Race Condition: Webhook Arrives Before BillingChange Record

A webhook may arrive before the app has recorded the merchant's `BillingChange` intent (e.g.,
the checkout return route hasn't been hit yet). In that case:

- Apply the subscription fields that are present in the webhook (`status`, `plan_id`, `channel_count`).
- Log a warning that the `BillingChange` record was missing.
- Do NOT fail the webhook — it would trigger retries and produce duplicate processing once the
  record arrives.
- When the return route eventually reconciles, it should be idempotent and simply confirm the
  already-applied state.

## Default Route Responsibilities

| Route | Responsibility |
|-------|---------------|
| `checkout` | Create immediate hosted checkout for purchase, upgrade, or added channels |
| `clear-pending-checkout` | Abandon stalled hosted checkout |
| `schedule-change` | Store downgrade or channel-removal intent for period end |
| `apply-scheduled-change` | Start the lower-price checkout when due |
| `cancel` | Cancel current subscription |
| `cancel-scheduled-change` | Abandon pending period-end change |
| `return` | Reconcile checkout return into local plan state |
| `webhook` | Verify payload, run idempotent plan reconciliation |
| `status` | Expose current plan, billing dates, pending changes, and pricing |

The `cancel` route must be idempotent for stores that are already on the free plan with no active
subscription. If the client accidentally submits a free-plan cancellation in that state, return a
successful no-op response and do not create a `BillingChange` or call BigCommerce.

## Reconciliation Notes

- Webhook reconciliation and checkout-return reconciliation should share one plan-sync path.
- Pending hosted checkout should be completed when the live subscription matches the expected change.
- Cancellation or scheduled free downgrade should collapse local paid state when the subscription is gone.
- If the app owns channel allowlists, reconcile them from the pending billing intent because webhook
  payloads generally do not include that app-specific choice.

## Default Pricing Model

- Keep plan pricing in app-owned TypeScript billing manifests consumed by `@arcane/billing`, not in
  ad hoc UI constants.
- Store and calculate prices in integer cents. App route wrappers may convert to dollar values only
  at the BigCommerce Unified Billing API boundary.
- If channels add cost, calculate base price and channel add-ons through shared quote helpers.
- Plan keys are app-defined strings. Do not add new workspace-wide tier enums for billing logic.
- App manifests define the BigCommerce `providerProductLevel` for each plan. `BC_PLAN_ID_*` env
  vars may override provider aliases for existing commercial levels; when unset, manifests use the
  plan key as the provider product level.
- Empty provider product levels resolve to free. Unknown non-empty provider product levels should
  fail closed to free access and set reconciliation metadata for follow-up.

## Uninstall-Safe Billing Retention

`Plan` and `BillingChange` rows survive store uninstall. Apps must NOT delete them on the uninstall
webhook because:

1. The merchant's billing commitment with BigCommerce persists past app removal.
2. If the merchant reinstalls, the existing plan row allows seamless plan recovery without a new checkout.
3. Reconciliation code must tolerate stores that have a billing record but no current access token.

**Billing status semantics:**
- `TRIALING` — counts as paid access; treat the same as `ACTIVE` for entitlement checks.
- `PAST_DUE` — restrict access to free-tier features; do not delete the plan row.
- `suspended` / `CANCELLED` — restrict to free tier; retain the row for reconciliation and reinstatement.

**Replay safety:** Checkout return URLs must be idempotent. If the `BillingChange` status is already
`completed`, redirect back to the app as a success without re-syncing subscription state. If the
status is anything other than `pending_checkout`, redirect to abandoned.

## Risks

- Unknown provider product levels fail closed to free; monitor reconciliation metadata so legitimate
  BigCommerce plan aliases are added to the correct app manifest or environment.
- Plan enforcement must remain server-side even when the UI already gates actions.
- Scheduled changes require durable local state because they outlive one browser session.
- Uninstall may revoke access while durable billing records remain, so reconciliation must tolerate
  stores with no current access token.
- Duplicate webhook delivery without idempotency protection can double-apply state changes.

## Related Docs

- [auth-session.md](./auth-session.md)
- [env-and-secrets.md](./env-and-secrets.md)
- [unified-billing-api.md](./unified-billing-api.md)
