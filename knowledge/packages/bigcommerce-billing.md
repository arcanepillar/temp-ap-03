# Package: @arcane/bigcommerce-billing

- Package name: `@arcane/bigcommerce-billing`
- Location: `packages/bigcommerce-billing/`
- Entry: `packages/bigcommerce-billing/src/index.ts`
- Status: active

## Purpose

Portable BigCommerce Unified Billing GraphQL client, subscription selection, provider-shaped
payload types, and low-level product-level normalization.

Plan catalogs, app feature entitlements, quote math, and channel billing rules live in
`@arcane/billing` and each app's billing manifest.

## Consumers

- `apps/duplicator`
- `apps/widgets`

## Boundaries

- The package owns provider transport and provider-shaped types.
- It does not own the workspace plan list or app feature gates.
- Apps still own billing reconciliation, local plan persistence, pending billing changes, and
  channel entitlement decisions.
- App-specific `productLevel` values should be resolved through the app catalog helpers in
  `@arcane/billing`. Empty provider levels map to free; unknown non-empty levels should fail closed
  and be surfaced through reconciliation metadata.

## Transport Notes

- `BC_UNIFIED_BILLING_API_URL` is preferably an origin such as `https://api.bigcommerce.com` or
  `http://localhost:4010`.
- The client normalizes origin, `/accounts/{partnerAccountUuid}`, and full
  `/accounts/{partnerAccountUuid}/graphql` values to one GraphQL endpoint before sending requests.
