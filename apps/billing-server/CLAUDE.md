# Billing Server — Claude Instructions

> You are working in `apps/billing-server/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Local test server that mimics the BigCommerce Unified Billing API. Used during development and
testing of `duplicator` and `widgets` apps. Not deployed to production. All planned implementation
phases are complete (see `PLAN.md`).

## Repo Map

- `src/` — all source code
- `src/server.ts` — Express app entry, lifecycle worker setup
- `src/graphql.ts` — GraphQL resolvers (CreateCheckout, FetchCheckout, ListSubscriptions)
- `src/state.ts` — Postgres-backed state store and billing business logic
- `src/types.ts` — type definitions
- `src/webhooks.ts` — webhook dispatch helper
- `src/routes/` — HTTP route handlers (admin dashboard, checkout flow, admin API)
- `prisma/` — Postgres schema for local persistence
- `data/` — optional JSON state import source for backward compatibility
- `examples/` — example requests

## Commands

```bash
pnpm dev:billing-server       # from repo root
cd apps/billing-server
pnpm dev              # starts on port 4010
pnpm build
pnpm typecheck
```

To use from a BC app, set:
```
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
```

The shared billing client normalizes this origin to `/accounts/{partnerAccountUuid}/graphql`.

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Mimics the real BC Unified Billing API exactly — any change must match the BC API spec.
- Reference: `../../knowledge/bigcommerce/unified-billing-api.md` for the full API spec.
- Admin dashboard at `http://localhost:4010/admin` for testing lifecycle flows.
- No production deployment — local dev/test only.

## Task-Based Knowledge (load only what applies)

| Task                          | Read                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| BC billing API spec           | `../../knowledge/bigcommerce/unified-billing-api.md`        |
| BC billing webhooks           | `../../knowledge/bigcommerce/billing-webhooks.md`           |

## App Docs

- `PLAN.md` — implementation plan and phase breakdown (all complete)
- `docs/monorepo-integration.md` — monorepo integration todos

## Memory Policy

- App-specific durable findings: update `docs/`
- BC billing API spec changes: update `../../knowledge/bigcommerce/unified-billing-api.md`
- This file: only when stable repo-wide rules change
