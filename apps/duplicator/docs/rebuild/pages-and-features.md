# Pages And Feature Rebuild Guide

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/client/App.tsx`, `src/client/components/**`, `hooks/**`, `src/server/*-routes.ts`, `lib/services/**`

## Route Map

The Duplicator client is a React SPA. `src/client/App.tsx` normalizes the browser path and selects
the page component. Hono serves the same Vite `index.html` for non-API paths, so the route map is
client-owned after the initial document request.

| Route | Component | Tier | Main API dependencies |
| --- | --- | --- | --- |
| `/` | `FeatureHome` | Free | `/api/history`, `/api/platform/context` indirectly through shell surfaces |
| `/duplicate` | `DuplicateTab` | Free | `/api/bc/channels`, `/api/bc/entities`, `/api/bc/page-snapshot`, `/api/bc/duplicate`, `/api/bc/pages` |
| `/editor` | `WidgetEditorTab` | Pro | same content APIs as duplicate, plus draft editor utilities |
| `/rearrange` | `RearrangeTab` | Pro | `/api/bc/page-snapshot`, `/api/bc/duplicate` |
| `/multipage` | `MultiPageTab` | Plus | `/api/bc/entities`, `/api/bc/page-snapshot`, `/api/bc/duplicate` |
| `/layouts` | `LayoutsPage` | Pro | `/api/layouts/export`, `/api/layouts/import`, widget-template and region APIs |
| `/history` | `HistoryPage` | Starter | `/api/history` |
| `/restore` | `RestorePage` | Starter | `/api/restore`, `/api/restore/:id/apply` |
| `/billing` | `BillingPage` | Free | `/api/billing/status`, `/api/billing/*`, `/api/plan`, `/api/bc/channels` |
| `/launch-required` | `LaunchRequiredPage` | N/A | none |

Older docs mention `/compare`. The current route switch does not register that route. Treat Compare
as a recommended future feature unless it is restored in `src/client/App.tsx`.

## Shared Shell

All feature pages except `/launch-required` render inside `FeaturesLayout`.

Shared shell responsibilities:

- `AppHeader`: app title, plan badge, channel selector, shortcut links.
- `AppNav`: route navigation and locked-feature behavior.
- `BillingStatusBanner`: shows pending checkout, scheduled cancellation, past-due, or other billing status.
- `main`: fixed-height iframe-friendly region with feature-specific scroll areas.

Provider responsibilities:

| Provider | Owns | Rebuild notes |
| --- | --- | --- |
| `SessionProvider` | BigCommerce SDK init, `context`, `withContext()` | Must preserve `context` and `channel` across internal links. |
| `AppShellProvider` | plan, active channel, channel readiness | Hooks should avoid fetching channel-scoped data until `channelReady` is true. |

## Common Data Hooks

| Hook | Purpose |
| --- | --- |
| `usePlan()` | current tier, free quota, billing status, channel count, locked/activated channel IDs |
| `useChannels()` | BigCommerce storefront channels plus eligible billable channel IDs |
| `useEntities()` | normalized pages/products/categories/brands/blog posts for selector controls |
| `usePageSnapshot()` | BigCommerce Page Builder regions/widgets for one template/entity/channel |
| `useTemplateRegions()` | region names for a template file |
| `useWidgetTemplates()` | destination store widget templates for cross-store import mapping |
| `useDuplicate()` | mutation wrapper for `/api/bc/duplicate` |
| `useDuplicationHistory()` | history list |
| `useRestorePoints()` | restore point list |
| `useBillingStatus()` | plan billing snapshot and pricing |
| `useBillingState()` | derived billing UI state from billing, plan, and channels |
| `useBillingActions()` | checkout, schedule, cancel, channel, and pending-checkout mutations |
| `usePlatformContext()` | CMS/Platform banners, promotions, installed apps, companion app state |

Rebuild rule: hooks may make UI ergonomic, but they are not authorization. The server must enforce
session, plan, and channel access for every protected route.

## Page: Home

Current component:

- `src/client/components/feature-home/feature-home.tsx`
- `src/client/components/feature-home/feature-card.tsx`

Purpose:

- Gives merchants a route-card home screen instead of dropping them directly into one workflow.
- Shows available and locked features.
- Shows a getting-started checklist until the first duplication is recorded.
- Handles `?billing=success`, `?billing=abandoned`, and `?billing=legacy-upgrade` toast messages after billing redirects.

Data dependencies:

- `useDuplicationHistory(true, channelId)` to decide whether to show the getting-started checklist.
- `useAppShell()` for active channel and plan.
- `useSession().withContext()` to preserve BigCommerce context during navigation.

Rebuild steps:

1. Define the feature manifest with title, description, icon, route, and required tier.
2. Render feature cards in a compact grid.
3. Use the same plan-gate semantics as the nav. Locked cards should lead to billing or show upgrade affordance.
4. Add billing redirect toast cleanup on mount.
5. Add checklist actions that navigate through `withContext()`.

Important constraints:

- Do not make this a marketing landing page. It is an operational dashboard inside BigCommerce admin.
- Avoid long explanatory text. Merchants are here to perform tasks.

Recommended improvements:

- Add "recent destinations" or "resume last workflow" from `DuplicationLog`.
- Add quick status for free quota remaining and selected channel.
- Add a compact "pending checkout" card if a checkout is incomplete.

## Page: Duplicate

Current component:

- `src/client/components/page-duplicator/duplicate-tab.tsx`

Primary server route:

- `POST /api/bc/duplicate`

Purpose:

- Copy widgets/layouts from one source template/entity to one destination template/entity in the selected channel.
- Support existing destination pages and newly created destination pages.
- Support overwrite, merge, and smart merge.
- Optionally copy SEO fields for `pages/page`.

Core inputs:

- `channelId`
- `sourceTemplate`
- `sourceEntityId`
- `destTemplate`
- `destEntityId`
- `newPageData`
- `mode`: `full` or `selective`
- `selectedWidgets` for older selective flow
- `finalRegions` for authoritative editor/draft flow
- `mergeStrategy`
- `copySeo`

Server workflow:

1. Authenticate session.
2. Require access token.
3. Parse and validate request body.
4. Reject cross-channel duplication.
5. Load plan.
6. Enforce channel coverage.
7. Enforce free duplicate limit.
8. Enforce selective-copy tier requirements.
9. Create destination page if `newPageData` is present.
10. Fetch source snapshot.
11. Filter global regions.
12. Build destination regions:
    - full copy uses source regions
    - `finalRegions` is trusted as final shape after normalization
    - `selectedWidgets` builds a selective payload
13. If merge is requested and no `finalRegions` are supplied, fetch destination and merge.
14. Capture restore point for existing destination when payload size is under the cap.
15. Publish final regions to BigCommerce.
16. Best-effort copy SEO if applicable.
17. Resolve source/destination labels.
18. Log duplication success.
19. Update free quota/channel lock or seed paid allowlist.
20. Record usage event.
21. Return success, destination entity ID, SEO warning flag, and optional destination page URL.

Rebuild steps:

1. Build selectors first: source template, source entity, destination template, destination entity.
2. Add channel selector through the shared shell, not local page state.
3. Implement full overwrite only.
4. Add destination page creation.
5. Add merge and smart merge.
6. Add restore point capture.
7. Add SEO copy.
8. Add deep-link to Page Builder after success.

Important constraints:

- Publish full destination region payloads, not partial patches.
- Filter global regions before copy or merge.
- Do not trust client tier or channel claims.
- Cross-channel copy is explicitly rejected today.
- SEO copy is best-effort and must not roll back a successful widget publish.

Recommended improvements:

- Add a dry-run preview endpoint that returns widget count, regions affected, and potential missing widget templates.
- Add async job support for very large pages or many widgets.
- Add duplicate templates detection before publish.
- Add a "copy content only, keep destination widget settings" strategy.

## Page: Widget Editor

Current component:

- `src/client/components/page-duplicator/widget-editor-tab.tsx`

Supporting service:

- `lib/services/destination-draft.ts`

Purpose:

- Pro workflow for staging individual widgets/layouts before publish.
- Lets users drag source items into destination regions and reorder draft content.
- Saves the draft by posting `finalRegions` to the same duplicate route.

State ownership:

- Source snapshot: fetched from BigCommerce.
- Destination snapshot: fetched from BigCommerce.
- Destination draft: local component state.
- In-flight drag state: `useDragDrop()`.

Rebuild steps:

1. Rebuild the raw snapshot UI first.
2. Build conversion from snapshot regions to draft regions.
3. Build draft mutations:
   - add widget
   - add layout
   - remove item
   - move item within region
   - move item across region
   - reorder layouts/widgets
4. Build source panel staging controls.
5. Build destination panel draft renderer.
6. Save `finalRegions` through `/api/bc/duplicate`.

Important constraints:

- Keep raw BigCommerce content shape separate from editable draft shape.
- The server still normalizes `finalRegions`.
- Widget template UUIDs are store-scoped. Cross-store imports need mapping.

Recommended improvements:

- Add keyboard reorder controls for accessibility.
- Add undo/redo for draft mutations.
- Add named draft save/restore before publishing.
- Add validation for missing regions or unsupported widget templates before Save.

## Page: Rearrange

Current component:

- `src/client/components/page-duplicator/rearrange-tab.tsx`

Purpose:

- Pro workflow for rearranging a single page in place without copying from a separate source.

Workflow:

1. User selects one template/entity.
2. App fetches current snapshot.
3. Draft is seeded from that same page.
4. User reorders widgets/layouts.
5. Save posts to `/api/bc/duplicate` with identical source and destination identifiers and `mode: selective`.

Rebuild steps:

1. Reuse destination draft model from Widget Editor.
2. Hide source panel concepts that do not apply.
3. Save via duplicate route with `finalRegions`.

Important constraints:

- Must still capture a restore point before publishing.
- Must still enforce Pro tier and channel coverage server-side.

Recommended improvements:

- Add "reset to current live page" without leaving route.
- Add conflict detection if the page changed after the snapshot was loaded.

## Page: Multi-Page Copy

Current component:

- `src/client/components/page-duplicator/multi-page-tab.tsx`

Purpose:

- Plus workflow for copying one source layout to multiple destination pages.

Workflow:

1. User selects source.
2. User selects destination template.
3. User selects multiple destination entities.
4. Client creates a server-side job through `POST /api/jobs` with `kind: "multipage.copy"`.
5. Server creates one `JobStep` per destination and executes each step through the duplicate
   service.
6. Client polls `GET /api/jobs/:id` for persisted progress and per-destination results.
7. Per-destination progress, retryable failures, cancellation, and final report are shown in the
   UI.

Rebuild steps:

1. Build the source selector.
2. Build destination multi-select.
3. Create the `multipage.copy` job using the generic jobs API.
4. Render persisted progress from the job response.
5. Add cancel and retry failed step actions.
6. Respect the per-store BigCommerce limiter and job worker concurrency limits.

Important constraints:

- Partial failure is normal. Do not make all-or-nothing promises unless a job system supports rollback.
- Restore points are captured per destination.
- Plus gate must exist in UI and server behavior.
- Browser close must not lose progress.
- Do not fall back to a browser-owned loop for launch scope.

Recommended improvements:

- Add cancel/retry for failed destinations.
- Add a downloadable report after completion.

## Page: Layouts

Current components:

- `src/client/components/layouts/layouts-page.tsx`
- `export-panel.tsx`
- `import-panel.tsx`
- `widget-mapping-step.tsx`
- `region-reconciliation-step.tsx`

Routes:

- `GET /api/layouts/export`
- `POST /api/layouts/import`
- `GET /api/bc/widget-templates`
- `GET /api/bc/regions`

Purpose:

- Export a page layout as JSON.
- Import a layout JSON payload to a selected destination page or store.
- Handle store-specific widget template UUID mapping.
- Reconcile region names when importing across template types.

Export payload includes:

- `exportedAt`
- `templateFile`
- `entityId`
- `channelId`
- `storeHash`
- `regions`

Import workflow:

1. User uploads JSON.
2. Client validates file shape.
3. If `storeHash` differs, client asks for widget template mapping.
4. Client reconciles source regions to destination template regions.
5. Server authenticates, enforces Pro+, normalizes regions, publishes, and logs.

Important constraints:

- Empty `regions` is valid. It means clear all widgets from the destination page.
- Cross-template imports are allowed after client-side region reconciliation.
- Server must normalize uploaded regions before publish.
- Uploaded JSON is untrusted input.

Recommended improvements:

- Add schema version to export payload.
- Add import preview with widget/template warnings.
- Add export encryption or signing if layouts become shareable assets.
- Add library of saved layouts inside the app instead of only local downloads.

## Page: History

Current component:

- `src/client/components/history/history-page.tsx`

Route:

- `GET /api/history`

Purpose:

- Starter+ audit trail for copy and restore attempts.

Data source:

- `DuplicationLog`

Filters:

- `channelId`
- `limit`
- optional `status`
- optional `days`

Important fields:

- source template/entity/label
- destination template/entity/label
- widget count
- mode
- status
- error message
- timestamp

Rebuild steps:

1. Implement log write on duplicate success.
2. Implement best-effort log write on duplicate failure.
3. Implement list route with channel scoping.
4. Add filters and clear empty states.

Recommended improvements:

- Add CSV export.
- Add direct "restore before this run" action.
- Add "retry failed duplication" when enough request context was logged safely.
- Add actor/user ID to logs for multi-user stores.

## Page: Restore

Current components:

- `src/client/components/restore/restore-page.tsx`
- `restore-point-card.tsx`

Routes:

- `GET /api/restore`
- `POST /api/restore/:id/apply`

Purpose:

- Starter+ rollback to snapshots captured before copies.

Restore point behavior:

- Captured before copying to an existing destination.
- Not captured for a newly created destination because no prior content existed.
- Stored only if serialized regions are under `RESTORE_POINT_MAX_BYTES`.
- Latest entries per page key are retained; older rows are pruned.

Apply workflow:

1. Authenticate.
2. Require Starter+.
3. Load restore point.
4. Verify `point.storeHash === session.storeHash`.
5. Enforce channel coverage.
6. Parse and normalize `regionsJson`.
7. Publish regions back to original page.
8. Log restore as a success/failure in duplication log.

Recommended improvements:

- Add manual "create restore point now" button.
- Add diff against current live page before applying.
- Add named restore points.
- Add restore point retention settings per plan.

## Page: Billing

Current component:

- `src/client/components/page-duplicator/billing-page.tsx`

Supporting hooks:

- `useBillingStatus()`
- `useBillingState()`
- `useBillingActions()`
- `useChannels()`
- `usePlan()`

Purpose:

- Show current plan and subscription status.
- Let merchants choose plan tier and channel coverage.
- Start hosted checkout for purchase, upgrade, or added channels.
- Schedule downgrades and channel reductions.
- Cancel scheduled changes.
- Cancel subscription.
- Resume or clear pending checkout.
- Activate free channel before first duplication.

Important UI state:

- current tier
- proposed tier
- selected channels
- current channel count
- proposed monthly total
- pending checkout URL
- pending effective date
- scheduled change due state
- active mutation button via `pendingAction`

Important constraints:

- UI may estimate price, but server quote is authoritative.
- Channel additions require checkout.
- Channel reductions are scheduled at period end.
- Free plan channel lock is permanent after first successful duplication unless a future admin correction flow is added.
- Billing status must be refreshed after every mutation.

Recommended improvements:

- Add annual billing option if BigCommerce product setup supports it.
- Show exact next invoice date and prorated messaging if BC exposes it.
- Add a billing event timeline.
- Add admin-only override/repair panel hidden from normal merchants.

## Page: Launch Required

Current component:

- `LaunchRequiredPage` in `src/client/App.tsx`

Purpose:

- Shows a direct-access-blocked message when the app is opened outside BigCommerce admin or without a valid embedded session.

Rebuild notes:

- This page should not expose internal diagnostics.
- It may include a BigCommerce login link when `LOGIN_URL` is configured.
- If moving to cookieless auth, make sure valid BigCommerce signed launches do not land here just because cookies are missing.

## Server APIs Used Across Pages

### Content APIs

- `GET /api/bc/channels`
- `PATCH /api/bc/channels/activate`
- `GET /api/bc/entities`
- `GET /api/bc/page-snapshot`
- `GET /api/bc/pages`
- `POST /api/bc/pages`
- `GET /api/bc/regions`
- `GET /api/bc/widget-templates`

### Workflow APIs

- `POST /api/bc/duplicate`
- `GET /api/history`
- `GET /api/restore`
- `POST /api/restore/:id/apply`
- `GET /api/layouts/export`
- `POST /api/layouts/import`

### Billing APIs

- `GET /api/billing/status`
- `POST /api/billing/checkout`
- `POST /api/billing/schedule-change`
- `POST /api/billing/apply-scheduled-change`
- `POST /api/billing/cancel-scheduled-change`
- `POST /api/billing/cancel`
- `POST /api/billing/free-channel`
- `POST /api/billing/clear-pending-checkout`
- `GET /api/billing/return`
- `POST /api/billing/webhook`
