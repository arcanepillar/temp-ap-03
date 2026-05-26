# Package: @arcane/ui

- Package name: `@arcane/ui`
- Location: `packages/ui/`
- Entry: `packages/ui/src/index.ts`
- Status: active shared primitives

## Purpose

Shared React component library for Arcane & Pillar apps. Website-specific components and common
BigCommerce embedded-app primitives live here when overlap is real and stable.

## Current Components

- Website primitives: `Button`, `Badge`, `Card`, `Footer`, `Nav`
- Embedded app primitives: button, badge, checkbox, command, dialog, input, input group, label,
  popover, radio group, scroll area, select, separator, sheet, skeleton, sonner, textarea
- Billing composed UI: `PlanSelector` for shared paid-plan and channel selection.

## Consumers

- `apps/website` — imports `@arcane/ui` (workspace: protocol)
- `apps/duplicator` — common `components/ui/*` files re-export `@arcane/ui`
- `apps/widgets` — common `components/ui/*` files re-export `@arcane/ui`
- `apps/widget-creator` — imports shared primitives and `PlanSelector`

## Intended Scope

Design-system primitives shared across the website and potentially future marketing pages:
- Typography, buttons, badges, cards
- Layout primitives (section, container)
- Navigation components
- Form inputs (if needed across apps)

BC embedded app-specific UI (plan gates, channel selectors, billing pages, admin-only controls)
stays in each BC app. Only extract to `@arcane/ui` when two or more consumers need the same
component.

`PlanSelector` owns only client-side plan/card selection state. When the free plan is already the
current tier, selecting the Free card must not call the app billing mutation callback; it should only
clear any open paid-plan preview. Paid-to-free cancellation remains owned by the consuming app.

## Build Notes

Currently pointing directly at source (`src/index.ts` as both `main` and `types`).
If a build step is needed (e.g., for Cloudflare Pages compatibility), add a `tsup` build.

## Current State

Common duplicated primitives have been extracted for Widgets and Duplicator. Widgets-only
`switch` and `dropdown-menu` remain app-local until another app needs them.
