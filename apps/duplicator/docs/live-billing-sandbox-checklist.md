# Live Billing Sandbox Checklist

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-16`
- Canonical sources: `src/server/billing-routes.ts`, `packages/billing-routes/src/index.ts`, `lib/services/billing/**`, `lib/db.ts`, `docs/progress/current-task.md`

## Preconditions

- The configured database is migrated through `20260417000000_unified_billing_state`.
- App env is set for:
  - `BC_PLAN_ID_STARTER`
  - `BC_PLAN_ID_PRO`
  - `BC_PLAN_ID_PLUS` if Plus is enabled
  - `BC_APPLICATION_ID`
  - `BC_PARTNER_ACCOUNT_UUID`
  - `BC_ACCOUNT_API_TOKEN`
- BigCommerce billing webhook points to `https://<app-origin>/api/billing/webhook`.
- The app is installed on a sandbox store with at least two storefront channels if channel add-ons are being tested.

## Recommended Observability

- Keep the billing page open and refresh `/api/billing/status` after each billing transition.
- Inspect `Plan`, `Store`, and `BillingChange` rows in the sandbox database between scenarios.
- Watch for redirect returns to `/?billing=success` or `/?billing=abandoned`.

## Core Scenarios

1. Free baseline and reinstall retention
   - Use the app on free until the duplicate counter increments.
   - Uninstall the app from the sandbox store.
   - Reinstall the app.
   - Expected:
     - `Plan.duplicateCount` does not reset.
     - `Store` row is reused instead of recreated.
     - The app reopens on the same free-plan state.

2. Initial Starter purchase on one channel
   - Start checkout from the billing page or an upgrade prompt.
   - Complete the BigCommerce checkout.
   - Expected:
     - A `BillingChange` row is created with `kind=initial_purchase` or `upgrade`.
     - Return redirect lands back in the app with billing success.
     - `Plan.tier=starter`, `subscriptionId` is set, and `channelCount=1`.

3. Add a second channel
   - Select one additional channel on the Starter or Pro plan and start checkout.
   - Complete checkout.
   - Expected:
     - Checkout starts immediately, not as a scheduled change.
     - `Plan.activatedChannelIds` expands to the selected set.
     - `Plan.channelCount` matches the purchased channel count.

4. Upgrade Starter to Pro
   - Start an upgrade checkout while keeping the current channel selection.
   - Complete checkout.
   - Expected:
     - `BillingChange.kind=upgrade`.
     - `Plan.tier=pro` after return/webhook reconciliation.
     - Existing activated channels remain intact.

5. Schedule a downgrade or channel removal
   - Reduce channels or downgrade from Pro to Starter.
   - Expected:
     - No immediate tier/channel reduction is applied.
     - A `BillingChange` row is stored with `status=pending_effective_date`.
     - `Plan.currentPeriodEnd` is populated.
     - Billing page shows the scheduled date.

6. Cancel the subscription
   - Cancel from the billing page.
   - Expected:
     - Non-trial subscriptions stay paid until `cancelledAt/currentPeriodEnd`.
     - Trial or immediate cancellations drop the plan back to `free` immediately.
     - `cancelScheduledAt` is shown when the cancellation is deferred.

7. Apply a scheduled downgrade after the effective date
   - Once the scheduled change becomes due, use the billing page's continue action.
   - Expected:
     - A second checkout starts from the stored `BillingChange`.
     - Completing that checkout moves the store to the lower tier or reduced channel count.

## Sandbox Acceleration Notes

- Real period-end transitions may take too long for same-day QA.
- In a sandbox-only database, after BigCommerce has already accepted the downgrade/cancellation schedule, it is acceptable to temporarily move `BillingChange.effectiveAt` into the past to verify the `POST /api/billing/apply-scheduled-change` flow without waiting for a full billing cycle.
- Do not use that shortcut to fake the webhook itself; webhook and return reconciliation should still be validated from real app traffic.

## Exit Criteria

- Each billing scenario above finishes without a server error.
- `BillingChange` rows end in the expected terminal state (`completed` or `abandoned`).
- `Plan` reflects the purchased tier, selected channels, billing dates, and cancellation state after every transition.
