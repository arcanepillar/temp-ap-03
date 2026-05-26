# App Summary: Billing Server

- App name: `billing-server`
- Package name: `@arcane/billing-server` (private)
- Location: `apps/billing-server/`
- Deployed: local dev only (not deployed to production)
- Framework: Node.js / Express with GraphQL
- Status: active — all planned phases complete

## Purpose

A local test server that mimics the BigCommerce Unified Billing API. Allows BC apps
(`duplicator`, `widgets`) to be tested against a realistic billing flow without hitting
the real BigCommerce sandbox. Developers point `BC_UNIFIED_BILLING_API_URL` at this server.

## Capabilities

- GraphQL endpoint at `/accounts/:partnerAccountUuid/graphql` mimicking BC Unified Billing mutations/queries
- `CreateCheckout`, `FetchCheckout`, `ListSubscriptions` operations
- Namespaced IDs (`bc/account/scope/`, `bc/account/product/`, etc.)
- Checkout URL format matching real BC: `?checkoutId={UUID-only}`
- Auto-webhook dispatch on subscription state transitions
- Subscription lifecycle worker (trial expiry, renewal, cancellation)
- Correct `EXPIRED` vs `ABANDONED` checkout status handling
- Admin dashboard at `/admin` with:
  - Checkout list with status
  - Subscription list with date controls
  - Cancel mode toggle (`period_end` / `immediate`)
  - Webhook config status display

## How To Use

```bash
pnpm dev:billing-server   # starts on port 4010 by default
```

In BC app `.env`:
```
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
```

The shared billing client normalizes this origin to `/accounts/{partnerAccountUuid}/graphql`.

## Reference

- Full implementation plan: `apps/billing-server/PLAN.md`
- BC billing API spec: `knowledge/bigcommerce/unified-billing-api.md`

## Docs

App-specific docs in `apps/billing-server/docs/`.
