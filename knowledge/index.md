# Knowledge Index

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `page-duplicate` app docs and implementation

## Purpose

`knowledge/` is the shared memory layer for this workspace. It stores reusable BigCommerce app
patterns, architecture rules, bootstrap guidance, and platform defaults that should survive across
multiple sibling apps.

## Read First

1. [00-overview.md](./00-overview.md)
2. [01-working-rules.md](./01-working-rules.md)
3. [02-architecture.md](./02-architecture.md)

Then choose the relevant domain docs:

### BigCommerce

- [bigcommerce/auth-session.md](./bigcommerce/auth-session.md)
- [bigcommerce/embed-security.md](./bigcommerce/embed-security.md)
- [bigcommerce/env-and-secrets.md](./bigcommerce/env-and-secrets.md)
- [bigcommerce/content-api-patterns.md](./bigcommerce/content-api-patterns.md)
- [bigcommerce/billing-webhooks.md](./bigcommerce/billing-webhooks.md)
- [bigcommerce/widgets-api.md](./bigcommerce/widgets-api.md) — widget templates and placements (apps using the BC Widgets API)

### Platform

- [platform/nextjs-patterns.md](./platform/nextjs-patterns.md)
- [platform/prisma-patterns.md](./platform/prisma-patterns.md)
- [platform/testing-strategy.md](./platform/testing-strategy.md)

### Bootstrap

- [bootstrap/new-bigcommerce-app.md](./bootstrap/new-bigcommerce-app.md)

## Ownership Rules

- `knowledge/`: cross-app patterns and durable platform decisions
- `app-name/docs/**`: app-specific product docs and deep dives
- `packages/**`: reusable code, once modules stabilize enough to extract

## Maintenance Rules

- Update shared docs when reusable behavior changes.
- Update app-local docs when one app's product behavior changes.
- Use decision logs when a workspace-wide pattern changes in a durable way.
