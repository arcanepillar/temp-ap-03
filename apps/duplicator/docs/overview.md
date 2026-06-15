# Page Duplicator Overview

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/client/App.tsx`, `src/client/features/**`, `src/client/components/**`, `src/server/**`, `lib/services/**`

## Summary

This app is an embedded BigCommerce admin tool centered on page-widget duplication, but it now
ships as a small feature suite rather than a single screen. `/` renders a feature-home grid, and
each workflow lives on its own route in the Hono-served React SPA.

## Product Shape

- Feature home: route cards for duplicate, editor, rearrange, multi-page, layouts,
  history, restore, and billing
- Shared shell: `AppHeader` + `AppNav`, backed by `SessionProvider` and `AppShellProvider`
- Core copy workflows:
  - `Duplicate`: one source to one destination, including cross-template copy within the selected channel
  - `Widget Editor`: Pro draft editor with selective staging and drag/drop
  - `Rearrange`: reorder one page in place and save it back to the same page
  - `Multi-Page`: Plus workflow for one source to many destination pages
- Secondary workflows:
  - `Layouts`: export/import page layouts as JSON
  - `History`: audit trail from `DuplicationLog`
  - `Restore`: rollback using `RestorePoint`
  - `Billing`: routed plan-management page backed by Unified Billing state

## Backend Shape

- `src/server/native-api-routes.ts`: health, readiness, auth/load/logout lifecycle, session info,
  plan state, and Platform API context
- `src/server/bigcommerce-content-routes.ts`: BigCommerce content, page, channel, region, entity,
  and widget-template proxies
- `src/server/duplicator-workflow-routes.ts`: duplicate, history, restore, export/import workflows
- `src/server/billing-routes.ts`: hosted checkout creation, scheduled changes, cancellation, return
  redirect, webhook reconciliation, and pending-change recovery
- `src/server/internal-routes.ts`: Platform sync, usage rollup, and trial-reminder cron endpoints
- `lib/services/bigcommerce-content.ts`: server-side wrappers over BC content/catalog APIs
- `lib/services/duplication.ts`: snapshot normalization, global-region filtering, payload assembly,
  merge behavior, and widget counting
- `lib/services/destination-draft.ts`: draft-editor conversion and mutation helpers
- `lib/services/billing/*`: pricing, change classification, shared GraphQL billing wrapper, and plan reconciliation

## Canonical App Docs

- Features: [features.md](./features.md)
- Workflows: [workflows.md](./workflows.md)
- Security: [security.md](./security.md)
- Data model: [data-model.md](./data-model.md)
- API surface: [api-surface.md](./api-surface.md)
- Deep dive: [deep-dive/index.md](./deep-dive/index.md)
- Rebuild guide: [rebuild/index.md](./rebuild/index.md)
- Backlog: [backlog.md](./backlog.md)
- Known gaps: [known-gaps.md](./known-gaps.md)
