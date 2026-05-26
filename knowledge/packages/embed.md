# Package: @arcane/embed

- Package name: `@arcane/embed`
- Location: `packages/embed/`
- Entry: `packages/embed/src/index.ts`
- Status: active

## Purpose

Shared embedded-app cookie helpers, trusted-origin checks, iframe request heuristics, and
entry-gating helpers for BigCommerce admin iframe apps.

The package now exposes:

- `@arcane/embed` — current Next.js proxy adapter plus shared helpers
- `@arcane/embed/core` — framework-neutral cookie, request, and redirect-decision helpers for the
  Hono/Vite embedded-app migration

## Consumers

- `apps/duplicator`
- `apps/widgets`

## Boundaries

- HTML entry gating remains lightweight only.
- API authorization still happens in app route handlers through `getSession(request)`.
