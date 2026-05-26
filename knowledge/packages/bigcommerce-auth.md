# Package: @arcane/bigcommerce-auth

- Package name: `@arcane/bigcommerce-auth`
- Location: `packages/bigcommerce-auth/`
- Entry: `packages/bigcommerce-auth/src/index.ts`
- Status: active

## Purpose

Shared BigCommerce OAuth, signed-load/session, token encryption, and server-side session helpers
for embedded apps.

## Consumers

- `apps/duplicator`
- `apps/widgets`
- `apps/widget-creator`

## Boundaries

- The package owns portable auth/session mechanics.
- Each app still owns its DB adapter, Prisma schema, plan bootstrap, and route handlers.
- Browser code never receives BigCommerce access tokens.
- The package supports the current Next request helper and framework-neutral session resolution
  from a cookie value or standard cookie header for the Hono/Vite migration.
- Runtime auth code is ESM, so CommonJS dependencies such as `jsonwebtoken` must use default
  interop imports. Namespace imports can compile under test transforms but fail in the built Hono
  server during BigCommerce load/session cookie creation.
