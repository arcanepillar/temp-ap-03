# Billing Server — Usage Guide

Local-only test server that mimics the BigCommerce Unified Billing GraphQL API. Used during
development of `duplicator` and `widgets` apps. Not deployed to production.

---

## Starting the server

```bash
# From repo root
pnpm dev:billing-server

# Or from the app directory
cd apps/billing-server
pnpm dev
```

Server starts on port 4010 (configurable via `PORT`).

---

## Wiring a BC app to the billing server

In your BC app's `.env`:

```
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
```

The shared billing client normalizes this origin to `/accounts/{partnerAccountUuid}/graphql`.

The server handles `CreateCheckout`, `FetchCheckout`, and `ListSubscriptions` GraphQL operations.

---

## Admin dashboard

Open `http://localhost:4010/admin` to:

- View all pending checkouts and approve, abandon, or expire them
- View all subscriptions and their current status, trial end date, and cancellation date
- Manually change subscription status (`active`, `cancelled`, `trial`, etc.)
- Adjust `trialEndsAt` and `cancelledAt` dates on any subscription
- Trigger a billing webhook manually for any subscription
- Seed a subscription directly (bypasses checkout flow)
- Reset all state

---

## Simulating lifecycle events

| Scenario | How |
|----------|-----|
| Trial expiry | Set `trialEndsAt` to a past date in the subscription row, then trigger a webhook |
| Renewal | Change subscription status to `active` via the status form |
| Cancellation | Set `cancelledAt` to a future date (period-end) or past date (immediate) |
| Checkout approval | Open a checkout from a BC app, then approve it in the admin dashboard |

---

## Cancel modes

Set `CANCEL_MODE` env var (or toggle in the admin dashboard):

- `period_end` — subscription stays active until the current period ends
- `immediate` — subscription cancelled immediately when the cancel webhook fires

---

## Database

Uses Postgres (configured via `DATABASE_URL`). Run migrations before first use:

```bash
pnpm db:migrate
pnpm db:generate
```

For state seeding from a JSON snapshot:

```bash
pnpm db:import-state
```
