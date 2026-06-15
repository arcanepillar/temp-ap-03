# 12. Feature Pages

## Goal

Build the React feature pages on top of completed server APIs and typed client hooks.

## Why This Exists

The UI should be ergonomic, but it must not invent product rules. Server contracts, feature
registry, plan gates, channel gates, and API hooks should already exist before feature pages are
finished.

## Learn Before Coding

- How feature registry drives nav and locked states.
- How SWR hooks map to API contracts.
- Why feature pages own only workflow-local draft state.
- Why no React code should call BigCommerce directly.

## Pages

```txt
/
/duplicate
/editor
/rearrange
/multipage
/layouts
/history
/restore
/billing
/launch-required
```

## Implementation Order

1. Home/dashboard.
2. Duplicate page.
3. Billing page.
4. History page.
5. Restore page.
6. Layouts.
7. Editor/rearrange.
8. Multi-page copy with job progress.

Build each page as a complete merchant workflow, not as a placeholder around an API call.

## Shared UI Foundation

Create these before building individual pages:

- `FeaturesLayout` with iframe-friendly scrolling, header, nav, plan badge, active channel control,
  billing banner, and request/session error boundaries.
- Feature registry with route, icon, required tier, short label, required API hooks, event names,
  and upgrade prompt metadata.
- Shared controls for template selection, entity selection, channel selection, plan lock messages,
  mutation buttons, empty states, and error alerts.
- SWR/query hooks backed by typed contracts and bearer-session fetcher.
- Route preservation for BigCommerce `context` and `channel` parameters through internal links.

## Page Deliverables

### Home

- Route-card dashboard for Duplicate, Editor, Rearrange, Multi-Page, Layouts, History, Restore, and
  Billing.
- Getting-started checklist until the first duplication exists.
- Recent activity from `DuplicationLog`.
- Free quota and selected-channel summary.
- Pending checkout or scheduled-change card when billing needs attention.
- Billing redirect toasts for success, abandoned checkout, and legacy upgrade states.

### Duplicate

- Source channel/template/entity selectors.
- Destination template/entity selector and create-new-page flow.
- Full overwrite, merge, smart merge, selective widget mode, and SEO copy option.
- Preview summary showing source widget count, destination target, affected regions, warnings, and
  plan locks.
- Submit through `POST /api/bc/duplicate`.
- Success state with destination link, Page Builder link when available, SEO warning, and request ID.
- Failure state that preserves the form and shows support-safe request ID.

### Widget Editor

- Source snapshot panel.
- Destination draft panel.
- Drag/reorder controls for widgets and layouts.
- Add, remove, move within region, move across region, reset draft, and validate before save.
- Unsupported region/template warnings.
- Save through duplicate route using `finalRegions`.
- Optional undo/redo can be deferred, but the data model should not prevent it.

### Rearrange

- Single page selector.
- Draft seeded from live page.
- Reorder widgets/layouts in place.
- Conflict warning if the live page changed after the snapshot was loaded.
- Save through duplicate route with identical source/destination identifiers.
- Restore point messaging before publish.

### Multi-Page Copy

- Source selector and destination multi-select.
- Job creation through `POST /api/jobs` with `kind: "multipage.copy"`.
- Polling view with per-destination status, progress counters, retry failed step, cancel, and final
  report.
- Browser close/resume behavior by reopening `GET /api/jobs/:id`.
- Partial failure UX that does not imply rollback.

### Layouts

- Export flow with channel/template/entity selector and schema-versioned file download or saved
  artifact.
- Import flow with upload/choose artifact, client-side schema validation, widget-template mapping,
  region reconciliation, warning preview, and publish action.
- Cross-store and cross-template states must be visible to the merchant before import.
- Server errors should keep mapping choices intact for correction.

### History

- Paginated duplication and restore audit table.
- Filters for channel, status, date range, and operation type.
- Rows show source/destination labels, mode, widget count, result, warnings, timestamp, and request
  ID.
- Starter+ lock state for lower tiers.
- Optional CSV export can be deferred if not in the launch scope.

### Restore

- Restore point list grouped by destination page/template/channel.
- Details panel showing created time, source operation, widget count, payload size, retention state,
  and warnings.
- Apply flow with confirmation, channel entitlement check, publish progress, and result state.
- Manual restore point button if `POST /api/restore/create` is included in launch.
- Missing/expired R2 artifact state with support-safe explanation.

### Billing

- Current plan, billing status, covered channels, free quota, free locked channel, and feature matrix.
- Plan/channel selector with server-quoted checkout action.
- Pending checkout panel with age, continue CTA, clear CTA, and blocking explanation.
- Scheduled downgrade/channel reduction panel with effective date and cancel CTA.
- Cancel subscription flow and billing timeline.
- Upgrade prompts from locked feature pages must deep-link into the correct billing state.

## Accessibility Deliverables

Accessibility is part of the launch implementation, not a cleanup pass.

Required across feature pages:

- All controls reachable and usable by keyboard.
- Drag/reorder workflows have non-drag alternatives, such as move up/down and move-to-region
  controls.
- Focus moves intentionally after route changes, modal/dialog open, successful submits, and failed
  submits.
- Error alerts are announced and include support-safe request IDs on failed writes.
- Form controls have labels and validation messages associated with the relevant field.
- Color contrast meets WCAG AA for text, controls, disabled states, and lock/plan messaging.
- Text remains readable at browser zoom and in narrow embedded iframe widths.
- Loading, empty, locked, submitting, success, and failure states do not cause layout overlap.

### Launch Required

- Shown for missing/expired bearer session or direct browser access without a valid BigCommerce
  launch.
- No product API calls.
- Clear relaunch action that sends the merchant back through BigCommerce app launch.

## Acceptance Criteria

- Every page route is registered in feature registry.
- Locked pages match server entitlement results.
- Forms validate before submit but server remains authoritative.
- 401 routes to launch-required.
- Job-backed workflows show progress and failure details.
- Every route has loading, empty, locked, ready, submitting, success, and failure states where that
  state applies.
- No page calls BigCommerce directly from React.
- Request IDs are visible on failed writes and hidden from normal successful noise.
- Keyboard, focus, contrast, zoom, and narrow-iframe accessibility checks pass for the launch
  routes.
- Billing, duplicate, editor, layouts, restore, and multi-page E2E tests cover the primary workflow.

## Verification

```bash
pnpm --filter duplicator test -- components
pnpm --filter duplicator test -- hooks
pnpm --filter duplicator test:e2e -- app-navigation
pnpm --filter duplicator test:e2e -- accessibility
```

## Codex Review Questions

- Which fields are local UI state versus server state?
- How does the page know a feature is locked?
- Which API hook does each page depend on?
- What should a merchant see when an action fails?
