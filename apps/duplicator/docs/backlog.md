# Page Duplicator Backlog

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-05`
- Canonical sources: this file tracks actionable follow-up work for the app

Use this file for real open work. When an item is finished, move the durable result into the stable docs instead of leaving completion history here.

## Product Backlog

- ~~"Move to region" dropdown on destination cards.~~ Done 2026-05-04: `SortableWidgetCard` now shows a `MoveRight` icon button that opens a Select listing all other regions. Selecting a region calls `moveItemToRegion` (new helper in `destination-draft.ts`) which removes the item from its current region and appends it to the target. Handler wired through `DestinationPanel` → `DroppableRegion` → `SortableWidgetCard`. Button only appears when the destination panel has more than one region.

## Engineering Backlog

- ~~Add automated coverage for drag-drop behavior (dnd-kit multi-container integration).~~ Done 2026-05-04; extended 2026-05-05: `drag-drop.test.ts` now also covers cross-region drop on a widget in the target region (both from source panel and within destination), and cross-region `handleDragOver` via widget target (13 tests).
- ~~Add automated coverage for auth/session flow.~~ Done 2026-05-04: `auth-routes.test.ts` covers install, load, logout, uninstall, and removeUser routes across success and error paths.

## Documentation Backlog

_(All documentation items resolved as of 2026-05-04: billing lifecycle docs updated in
`data-model.md` and `security.md`; workflow docs already reflect same-channel-only and all
merge strategies; onboarding guide covered by `knowledge/bootstrap/new-bigcommerce-app.md`.)_
