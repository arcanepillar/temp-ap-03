# BigCommerce Billing Webhooks

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `page-duplicate/app/api/billing/*.ts`, `page-duplicate/lib/services/billing/*.ts`

## Summary

Billing state is owned by BigCommerce Unified Billing. The app should start immediate checkouts for
purchases/upgrades, store period-end changes durably, and reconcile live subscription state back
into local plan entitlements.

## Rules And Invariants

- webhook payloads are verified through the same signed-payload verification path used by app load
- Unified Billing uses one subscription per store
- the app may still own feature entitlements, channel allowlists, and pending billing intent
- immediate changes should use hosted checkout
- lower-cost changes may need a scheduled-change path that becomes due later

## Webhook Payload Format

The webhook body sent to your endpoint is:

```json
{ "signed_payload_jwt": "<jwt>" }
```

The JWT is signed with the app `CLIENT_SECRET` (same secret used for app-load verification). After verifying, the decoded payload is:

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
- `status` — uppercase enum matching the Subscription status; normalize to lowercase for local `billingStatus`
- `plan_id` — the `productLevel` string set when creating the subscription; map to internal tier via `BC_PLAN_ID_*` env vars
- `trial_ends_at` — only present on TRIALING subscriptions; null otherwise
- `channel_count` — number of channels in the subscription; the app uses this as a hint but owns the actual channel allowlist

**Important:** The webhook payload does NOT include the merchant's chosen channel allowlist. That must come from the pending `BillingChange` record in the app's DB.

**Unconfirmed:** The exact events that trigger a webhook are not officially documented. Assumed events: subscription created, subscription status changed, subscription cancelled, subscription renewed. Verify against a live BC sandbox.

## Default Route Responsibilities

- checkout route: create immediate hosted checkout for purchase, upgrade, or added channels
- clear-pending-checkout route: abandon stalled hosted checkout
- schedule-change route: store downgrade or channel-removal intent for period end
- apply-scheduled-change route: start the lower-price checkout when due
- cancel route: cancel current subscription
- cancel-scheduled-change route: abandon pending period-end change
- return route: reconcile checkout return into local plan state
- webhook route: normalize billing payload and reconcile local plan state
- status route: expose current plan, billing dates, pending changes, and pricing breakdown

## Reconciliation Notes

- webhook reconciliation and checkout-return reconciliation should share one plan-sync path
- pending hosted checkout should be completed when the live subscription matches the expected change
- cancellation or scheduled free downgrade should collapse local paid state when the subscription is gone
- if the app owns channel allowlists, reconcile them from the pending billing intent because webhook
  payloads generally do not include that app-specific choice

## Default Pricing Model

- keep plan pricing in code or config, not in ad hoc UI constants
- if channels add cost, calculate them centrally
- map external BC plan ids to internal app plan tiers through env/config

## Risks

- missing plan-id config can silently mis-map stores back to a default tier
- plan enforcement must remain server-side even when the UI already gates actions
- scheduled changes require durable local state because they outlive one browser session
- uninstall may revoke access while durable billing records remain, so reconciliation must tolerate
  stores with no current access token

## Related Docs

- [auth-session.md](./auth-session.md)
- [env-and-secrets.md](./env-and-secrets.md)
