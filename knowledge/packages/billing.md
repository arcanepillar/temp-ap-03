# Package: @arcane/billing

- Package name: `@arcane/billing`
- Location: `packages/billing/`
- Entry: `packages/billing/src/index.ts`
- Status: active

## Purpose

Provider-neutral billing engine for app-owned plan catalogs. Apps define their own plan keys,
prices, feature entitlements, BigCommerce product levels, and channel policies, while this package
provides shared validation and calculation helpers.

## Owns

- Typed billing catalog definitions and validation
- Cent-based quote calculation for plan base prices and channel add-ons
- Billing interval and currency types used by app manifests and Platform snapshots
- Plan rank comparison and billing change classification
- Feature entitlement lookups
- Channel policy helpers for eligible BigCommerce storefront channels
- BigCommerce `productLevel` resolution into app-local `planKey` values

## Does Not Own

- BigCommerce GraphQL transport; that stays in `@arcane/bigcommerce-billing`
- App checkout, webhook, or database routes
- App-specific plan copy, prices, feature names, or product levels
- Platform API persistence

## Rules

- Plan keys are app-defined strings, not a workspace-wide enum.
- Prices are stored and calculated in integer cents.
- Apps may keep compatibility request fields such as `tier`, but canonical billing input is
  `planKey`, `channelIds`, and `interval`.
- Empty or missing BigCommerce product levels resolve to the catalog's free plan.
- Unknown non-empty product levels fail closed to free access and should be surfaced through
  reconciliation metadata.
- Webhook payloads do not carry selected channel allowlists; apps must reconcile channel access
  from pending billing intent or deterministic legacy fallback.

## Consumers

- `apps/duplicator`
- `apps/widgets`
- Future BigCommerce apps that need shared catalog, entitlement, quote, or channel billing logic

## Commands

```bash
pnpm --filter @arcane/billing build
pnpm --filter @arcane/billing test
```
