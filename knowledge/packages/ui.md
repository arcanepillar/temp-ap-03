# Package: @arcane/ui

- Package name: `@arcane/ui`
- Location: `packages/ui/`
- Entry: `packages/ui/src/index.ts`
- Status: skeleton — needs build out

## Purpose

Shared React component library for Arcane & Pillar apps. Currently consumed by `apps/website`.
BC embedded apps may adopt it as they mature, but BC apps use a tighter Tailwind/shadcn stack
and should only adopt this package when overlap is real and stable.

## Current Components

- `Button` — basic button component (`packages/ui/src/button.tsx`)

## Consumers

- `apps/website` — imports `@arcane/ui` (workspace: protocol)

## Intended Scope

Design-system primitives shared across the website and potentially future marketing pages:
- Typography, buttons, badges, cards
- Layout primitives (section, container)
- Navigation components
- Form inputs (if needed across apps)

BC embedded app-specific UI (plan gates, channel selectors, billing pages) stays in each BC app.
Only extract to `@arcane/ui` when two or more consumers need the same component.

## Build Notes

Currently pointing directly at source (`src/index.ts` as both `main` and `types`).
If a build step is needed (e.g., for Cloudflare Pages compatibility), add a `tsup` build.

## Current State

Only `Button` exists. `index.ts` re-exports it. Needs expansion to match website needs.
