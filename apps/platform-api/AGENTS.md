# Platform API — Agent Operating Notes

> You are in `apps/platform-api/`. Knowledge is at `../../knowledge/`.

## Read First

1. `../../knowledge/architecture.md`
2. `../../knowledge/working-rules.md`
3. `../../knowledge/decisions/0004-platform-api.md`
4. `../../knowledge/platform/prisma-patterns.md`
5. `../../knowledge/bigcommerce/auth-session.md`
6. `../../knowledge/bigcommerce/billing-webhooks.md`

## App Summary

Shared Hono API for platform-level BigCommerce store identity, app install records, subscription
snapshots, and future cross-app eligibility logic. Runs on Railway with a shared Postgres database.

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Constraints

- Keep BigCommerce access tokens server-side and encrypted before storage.
- Embedded app frontends must not call this API directly; app backends call it with service tokens.
- Do not put app-specific operational data here.
- The Platform API is the only gateway to the shared Platform DB.
