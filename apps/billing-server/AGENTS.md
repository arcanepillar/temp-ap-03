# Billing Server — Agent Operating Notes

> You are in `apps/billing-server/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/bigcommerce/unified-billing-api.md` — BC billing API spec (primary reference)
2. `../../knowledge/bigcommerce/billing-webhooks.md` — webhook shape and delivery
3. `PLAN.md` — implementation plan and phase breakdown (all phases complete)
4. App docs in `docs/`

## App Summary

Local test server mimicking the BigCommerce Unified Billing API. Node.js/Express + GraphQL.
Postgres for local state. Allows `duplicator` and `widgets` to be tested against a realistic
billing flow without the real BC sandbox.

## Repo Map

- `src/server.ts` — app entry, lifecycle worker
- `src/graphql.ts` — CreateCheckout, FetchCheckout, ListSubscriptions resolvers
- `src/state.ts` — state store, business logic, lifecycle processing
- `src/types.ts` — type definitions
- `src/webhooks.ts` — webhook dispatch
- `src/routes/` — HTTP handlers (admin dashboard, checkout, admin API)
- `prisma/` — Postgres schema
- `PLAN.md` — implementation reference (all phases done)

## Commands

- `pnpm dev` — starts on port 4010 from `apps/billing-server`
- `pnpm build`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Constraints

- Local dev only — no production deployment
- Must match BC Unified Billing API shape exactly
- When changing behavior, verify against `../../knowledge/bigcommerce/unified-billing-api.md`
- Admin dashboard: `http://localhost:4010/admin`

## Memory Policy

- BC API spec findings: update `../../knowledge/bigcommerce/unified-billing-api.md`
- App-specific notes: update `docs/`
- This file: only when stable repo-wide agent rules change
