# Manual Rebuild

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: entire repo, with focus on `app/**`, `context/**`, `lib/**`, `hooks/**`

## Goal

This is the order to rebuild the current app manually while keeping the same architecture and
avoiding dead ends.

## Stage 1: Embedded Shell And Providers

Build:

- `src/client/main.tsx`
- `context/session.tsx`
- `context/app-shell.tsx`
- the Hono HTML gate

Why first:

- everything else depends on embedded context, provider state, and route entry behavior

Acceptance check:

- internal links preserve `context`
- non-embedded HTML requests can be redirected to `/launch-required`

## Stage 2: Install / Load / Session Persistence

Build:

- `lib/auth.ts`
- `lib/security.ts`
- `lib/db.ts` install helpers
- `/api/auth`
- `/api/load`
- `/api/logout`
- `/api/uninstall`
- `/api/removeUser`

Acceptance check:

- install creates store/user rows
- load refreshes session
- logout invalidates future API access
- uninstall revokes access without deleting durable plan state

## Stage 3: Core Content Service Layer

Build:

- `types/content.ts`
- `lib/services/bigcommerce-content.ts`
- `src/server/routes/bc/channels`
- `src/server/routes/bc/entities`
- `src/server/routes/bc/regions`
- `src/server/routes/bc/page-snapshot`
- `src/server/routes/bc/pages`

Why now:

- the duplication product is impossible until snapshots, entities, regions, and page creation exist

Historical note:

- an older preview spike also added `src/server/routes/bc/widget-preview`, but that feature is removed from
  the current product and should be treated as optional future work, not a rebuild prerequisite

## Stage 4: Full-Copy Product Slice

Build:

- `types/duplication.ts`
- `lib/services/duplication.ts`
- `src/server/routes/bc/duplicate`
- `hooks/use-duplicate.ts`
- `DuplicateTab`

Keep scope narrow:

- one source
- one destination
- overwrite first

Only after that add:

- merge strategies
- cross-template
- cross-channel as an explicit future extension if the product needs it again
- SEO copy

## Stage 5: Entitlements, History, Restore

Build:

- `Plan` helpers
- `/api/plan`
- `usePlan()`
- `DuplicationLog`
- `/api/history`
- `RestorePoint`
- `/api/restore`
- `/api/restore/[id]/apply`

Why before advanced editor:

- basic monetization and rollback are platform responsibilities
- they stabilize the main workflow before adding richer UI complexity

## Stage 6: Route-Based Feature Shell

Build:

- feature-home entry at `/`
- `src/client/features/layout.tsx`
- `AppHeader`
- `AppNav`

Why:

- once multiple workflows exist, route separation is cleaner than growing one giant page component

## Stage 7: Draft Editor Model

Build:

- draft types
- `destination-draft.ts`
- `usePageSnapshot()`
- `useDragDrop()`
- `WidgetEditorTab`

Important rule:

- keep the draft model separate from the raw BC content model

## Stage 8: Secondary Editing Features

Build:

- `RearrangeTab`
- `MultiPageTab`
- `ComparePage`
- `LayoutsPage`, export/import routes

Why after draft editor:

- they all reuse the same normalization, snapshot, or duplicate-route infrastructure

## Stage 9: Billing

Build:

- `types/billing.ts`
- billing pricing/classification helpers
- BC Unified Billing GraphQL client
- `BillingChange`
- billing routes
- `useBillingStatus()`
- `useBillingState()`
- billing page

Why later:

- it touches persistence, UI, external billing APIs, and lifecycle edge cases
- better to have the product core already working before monetization complexity

## Stage 10: Hardening

Add:

- docs
- tests
- debug logging
- live billing checklist
- stale-doc audits

## Rebuild Principles

- keep BC tokens server-side only
- keep route handlers thin
- normalize BC payloads once
- publish full destination payloads, not partial patches
- let the client compose draft state but never own enforcement
- keep durable billing intent in the database, not just in local component state

## If Rebuilding For A New App

Reuse directly:

- session/auth model
- provider shape
- content service pattern
- route-handler structure
- billing state machine

Do not blindly copy:

- page-builder-specific draft model
- compare diff rules
- restore-point assumptions
- SEO copy rules
