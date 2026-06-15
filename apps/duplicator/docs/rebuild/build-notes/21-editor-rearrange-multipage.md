# 21. Editor, Rearrange, And Multi-Page Copy

## Goal

Build the advanced Pro/Plus workflows that sit on top of the content APIs, draft model, duplicate
route, and job runtime.

## Why This Exists

These features differentiate paid tiers. They are not separate security models: they reuse the
same server-owned duplicate pipeline while adding draft editing, rearranging, and job-backed bulk
execution.

## Feature Gates

```txt
Widget Editor: Pro+
Rearrange: Pro+
Multi-Page Copy: Plus+
```

## Widget Editor

Purpose:

- Stage individual widgets/layouts before publish.
- Drag source items into destination regions.
- Save final regions through duplicate route.

State model:

```txt
source snapshot: server data
destination snapshot: server data
draft regions: local UI state
drag state: local UI state
published result: server write through /api/bc/duplicate
```

Build steps:

1. Fetch source and destination snapshots.
2. Convert normalized snapshot regions into editable draft regions.
3. Implement draft operations:
   - add widget
   - add layout
   - remove item
   - move within region
   - move across region
   - reorder widgets/layouts
4. Render source panel and destination draft panel.
5. Validate unsupported regions/templates before save.
6. Submit `finalRegions` to `/api/bc/duplicate`.
7. Emit `editor.saved` AppEvent on successful save.

## Rearrange

Purpose:

- Reorder one page in place without selecting a separate source.

Build steps:

1. Select one template/entity/channel.
2. Fetch current snapshot.
3. Seed draft from the same page.
4. Reuse editor draft operations.
5. Submit `finalRegions` to duplicate route with identical source/destination identifiers.
6. Capture restore point before publish.
7. Emit `rearrange.saved` AppEvent.

## Multi-Page Copy

Purpose:

- Copy one source layout to multiple destination entities.

Required change from old app:

- Do not execute as a browser-owned loop.
- Create a server-side job and job steps.

Job model:

```txt
Job kind: multipage.copy
JobStep kind: multipage.copy.destination
```

Build steps:

1. Build source selector.
2. Build destination template selector.
3. Build destination multi-select.
4. Create a job through `POST /api/jobs` with `kind: "multipage.copy"` and one step per
   destination.
5. Worker executes steps through the same duplicate service.
6. UI polls job status.
7. UI shows per-destination success/failure.
8. Add cancel and retry failed step actions.
9. Emit `multipage.started`, `multipage.completed`, and `multipage.failed`.

## Acceptance Criteria

- Advanced feature gates are enforced in UI and server.
- Editor/rearrange final regions are normalized server-side.
- Rearrange captures restore point before publishing.
- Multi-page copy survives browser close.
- Multi-page progress and failures are inspectable in admin.
- BigCommerce write concurrency respects per-store limiter.

## Tests

- editor draft operations
- editor save with final regions
- rearrange save captures restore point
- Pro gate blocks free/starter
- multi-page job creates steps
- multi-page job partial failure
- cancel/retry behavior
- BigCommerce rate-limit delay state

## Verification

```bash
pnpm --filter duplicator test -- drag-drop
pnpm --filter duplicator test -- destination-draft
pnpm --filter duplicator test -- jobs
pnpm --filter duplicator test:e2e -- multipage
```

## Codex Review Questions

- What data shape is editable draft state and what shape is BigCommerce source data?
- Why does the server normalize `finalRegions` again?
- What happens if one multi-page destination fails?
- How does job cancellation avoid leaving unknown BigCommerce state?
