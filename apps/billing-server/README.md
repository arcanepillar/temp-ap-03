# bc-unified-billing-test-server

Local Express server that mimics the subset of BigCommerce Unified Billing GraphQL behavior used by the sibling BigCommerce apps. It now persists the simulated BigCommerce-side billing system in Postgres and includes a simple admin dashboard for checkout requests, responses, subscriptions, events, and webhook tests.

## Requirements

- Node 20+
- pnpm 10+
- PostgreSQL

## Setup

1. Copy the env template: `cp .env.example .env`
2. Set `DATABASE_URL` to a dedicated local/test Postgres database.
3. Install dependencies from the repo root: `pnpm install`
4. Apply migrations: `pnpm --filter @arcane/billing-server db:migrate`
5. Optional: import the old JSON state: `pnpm --filter @arcane/billing-server db:import-state`
6. Start the dev server: `pnpm dev:billing-server`

The server defaults to `http://localhost:4010`.

## Scripts

- `pnpm dev` - run the server with `tsx` from `apps/billing-server`
- `pnpm build` - compile TypeScript to `dist`
- `pnpm start` - run the compiled server
- `pnpm db:migrate` - apply Prisma migrations
- `pnpm db:generate` - generate Prisma client files
- `pnpm db:import-state` - import `data/state.json` into Postgres

## Dashboard

Open:

```text
http://localhost:4010/admin/dashboard
```

The dashboard shows:

- checkout requests and stored GraphQL responses
- checkout completion payloads
- subscriptions and status controls
- event history
- quick approve, abandon, expire, reset, and webhook actions

## Environment

```env
PORT=4010
PARTNER_ACCOUNT_UUID=test-partner
ACCOUNT_API_TOKEN=test-token
APPLICATION_ID=test-app
DATABASE_URL=postgresql://user:password@localhost:5432/billing_test
STATE_FILE=./data/state.json
DEFAULT_PERIOD_DAYS=30
CANCEL_MODE=period_end
TRIAL_REPEAT_POLICY=block

WEBHOOK_TARGET_URL=http://localhost:3000/api/billing/webhook
WEBHOOK_SIGNING_SECRET=

BC_PLAN_ID_STARTER=starter
BC_PLAN_ID_PRO=pro
BC_PLAN_ID_PLUS=plus
```

If `WEBHOOK_SIGNING_SECRET` is omitted, `CLIENT_SECRET` is used when available. For the sibling apps, set this to the same BigCommerce `CLIENT_SECRET` that the app uses to verify signed payload JWTs.

## Next.js App Config

Point the app at this server:

```env
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
BC_PARTNER_ACCOUNT_UUID=test-partner
BC_ACCOUNT_API_TOKEN=test-token
BC_APPLICATION_ID=test-app
BC_PLAN_ID_STARTER=starter
BC_PLAN_ID_PRO=pro
BC_PLAN_ID_PLUS=plus
```

## Endpoints

### GraphQL

- `POST /accounts/:partnerAccountUuid/graphql`
- Requires header: `X-Auth-Token: test-token`

Supported operations detected from raw query text:

- `CreateCheckout`
- `FetchCheckout` / `account.checkout(id:)`
- `ListSubscriptions`
- `CancelSubscription`

The mock supports BigCommerce-style subscription pagination with `first`, `after`, edge cursors, and `pageInfo`. Subscription filters include `productId`, `productType`, `scopeId`, `scopeType`, `updatedAfter`, `status`, and `ids`.

### Hosted Checkout

- `GET /checkout/:checkoutId`
- `POST /checkout/:checkoutId/approve`
- `POST /checkout/:checkoutId/abandon`

### Admin

- `GET /healthz`
- `GET /admin/dashboard`
- `GET /admin/state`
- `POST /admin/reset`
- `POST /admin/subscriptions/seed`
- `POST /admin/cancel-mode`
- `POST /admin/checkouts/:checkoutId/approve`
- `POST /admin/checkouts/:checkoutId/abandon`
- `POST /admin/checkouts/:checkoutId/expire`
- `POST /admin/subscriptions/:subscriptionId/status`
- `POST /admin/subscriptions/:subscriptionId/webhook`

## Seed a Subscription

```bash
curl -X POST http://localhost:4010/admin/subscriptions/seed \
  -H 'Content-Type: application/json' \
  -d '{
    "accountId": "merchant-uuid",
    "scopeId": "abc123",
    "productLevel": "starter",
    "price": 19,
    "currencyCode": "USD",
    "billingInterval": "MONTH"
  }'
```

Optional fields: `currentPeriodEnd`, `status`, and `trialEndsAt`.

## Manual Billing Flow

1. Start this test billing server.
2. Start the Next.js app.
3. Open the app billing drawer.
4. Trigger checkout.
5. The browser lands on the local fake checkout page.
6. Click `Approve` or `Abandon`.
7. The browser redirects back to the app's `/api/billing/return?...`.
8. The app reconciles by calling `ListSubscriptions`.
9. Use `/admin/dashboard` to inspect the request, response, subscription, and event records.

## Fixtures

Example GraphQL requests live in `examples/`:

- `examples/create-checkout.json`
- `examples/fetch-checkout.json`
- `examples/list-subscriptions.json`
- `examples/cancel-subscription.json`

Use them with:

```bash
curl -X POST http://localhost:4010/accounts/test-partner/graphql \
  -H 'Content-Type: application/json' \
  -H 'X-Auth-Token: test-token' \
  --data @examples/list-subscriptions.json
```

## Notes

- `CreateCheckout` creates a `PENDING` checkout and stores the raw GraphQL request.
- Approving a checkout creates a subscription or updates the referenced subscription.
- Checkouts expire after 24 hours and can be expired manually from the dashboard.
- Checkout and subscription IDs use BigCommerce-style global ID strings.
- Trial checkouts become `TRIALING`; normal checkouts become `ACTIVE`.
- `TRIAL_REPEAT_POLICY=block` simulates partner-side trial abuse prevention.
- `CancelSubscription` uses the runtime `CANCEL_MODE`, except trial subscriptions cancel immediately.
- Failed webhook deliveries are kept in a durable retry table and retried while the server is running.
- All durable state lives in Postgres. `data/state.json` is only kept for import/backward compatibility.
