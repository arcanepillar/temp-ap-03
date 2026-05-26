# Prisma Patterns

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `apps/duplicator/prisma/schema.prisma`, `apps/duplicator/lib/prisma.ts`, `apps/duplicator/lib/db.ts`

## Summary

Prisma is the default persistence layer for store tenancy, plan state, billing intent, and product
history in this workspace.

## Rules And Invariants

- keep generated Prisma client output inside the app repo, not inside `knowledge/`
- prefer a small DB helper layer over scattering raw Prisma calls across route handlers
- store-scoped records should share one stable store identifier, typically `storeHash`
- encrypted store access tokens must never be treated as plaintext fields
- treat build commands carefully if they also run `prisma migrate deploy`

## Default Model Categories

- `User`
- `Store`
- `StoreUser`
- `Plan`
- `BillingChange` or equivalent pending-billing-intent model
- app-specific audit logs
- app-specific restore/snapshot/history models as needed
- app-local outbox tables, such as `PlatformSyncEvent`, for optional Platform API sync that must
  not block app runtime behavior

## Persistence Patterns

- use `upsert` for install/load synchronization when callbacks can repeat
- keep auth/session persistence helpers centralized
- centralize plan/billing updates so entitlement changes are not spread across many files
- use explicit helper functions for append-only logs and restore/snapshot pruning

## Risks

- rotating encryption keys without migration planning breaks token reads
- treating build as harmless validation can accidentally run migrations
- allowing raw Prisma calls everywhere usually leads to duplicated entitlement logic

## Related Docs

- [nextjs-patterns.md](./nextjs-patterns.md)
- [../bigcommerce/auth-session.md](../bigcommerce/auth-session.md)
