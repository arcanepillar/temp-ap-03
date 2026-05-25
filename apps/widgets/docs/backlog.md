# Widget Templates App — Backlog

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-05`
- Canonical sources: this file tracks actionable follow-up work for the app

Use this file for real open work. When an item is finished, move the durable result into the stable docs instead of leaving completion history here.

## Product Backlog

_(All product backlog items resolved as of 2026-05-04.)_

- ~~Expose `overrideJson` in the placement creation and edit forms.~~ Done: creation form (`new/page.tsx`) and edit dialog (`placement-card.tsx`) both have a JSON textarea that deep-merges per-placement config.
- ~~Show per-store deployed template version to merchants.~~ Done: `WidgetTemplateCard` shows "Latest v{x}" and "Store v{x}" badges, an Update button when `updateAvailable`, and version notes in the update dialog.
- ~~Add cross-channel placement management.~~ Done: `GET /api/placements?channel_id=all` fetches all channels via `listAllPlacements`; `useAllPlacements` hook; placements page shows "All channels" tab (visible when store has >1 channel) grouping by channel · pageTemplate · regionName.

## Engineering Backlog

- ~~Add automated coverage for drag-drop reorder behavior (dnd-kit multi-container integration).~~ Done 2026-05-04: `placements-drag-drop.test.tsx` covers RegionGroup optimistic reorder, rollback on API failure, no-op cases, and history toggle (6 tests).
- ~~Add automated coverage for the auth/install flow.~~ Done 2026-05-04: `auth-routes.test.ts` covers install, load, logout, uninstall, and removeUser routes (14 tests).
- ~~Add automated coverage for admin panel routes beyond partial-update preservation.~~ Done 2026-05-05: `admin-template-routes.test.ts` now covers GET list, POST create (with validation), GET single (incl. 404), PUT partial-update, DELETE for templates; and GET list, POST create, PUT, DELETE for configs (16 tests total).
- ~~Investigate and add test coverage for billing edge cases: resume from cancelled, mid-cycle plan changes, and replay-safe checkout return handling.~~ Done 2026-05-05: `billing-route-handlers.test.ts` extended with initial-purchase checkout (no subscriptionId), no-billable-change 409, downgrade-via-checkout 409, and stale non-pending return redirect.

## Documentation Backlog

- ~~Update billing lifecycle docs to reflect uninstall-safe plan retention and Unified Billing reconciliation behavior.~~ Done 2026-05-05: `knowledge/bigcommerce/billing-webhooks.md` updated with uninstall-safe retention rules, TRIALING/PAST_DUE/suspended semantics, and replay-safe return guidance.
