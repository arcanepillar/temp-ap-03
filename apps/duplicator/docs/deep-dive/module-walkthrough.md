# Module Walkthrough

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `context/**`, `hooks/**`, `lib/**`, `src/client/components/**`, `src/server/routes/**`

## Session And Embed Modules

### `lib/auth.ts`

Purpose:
- one place for BC OAuth, signed payload verification, app JWT encoding/decoding, and server-side
  session resolution

Why it exists:
- every authenticated route needs the same store/user validation path
- install/load/webhook payload verification should not be reimplemented per route

Key exports:
- `getBCAuth()`
- `getBCVerify()`
- `setSession()`
- `getSession()`
- `encodePayload()`
- `decodePayload()`

### `lib/security.ts`

Purpose:
- cookie contract, embed heuristics, and trusted-origin checks

Why separate from `auth.ts`:
- cookie/origin/embed rules are related, but not the same thing as BC OAuth or session decoding

### the Hono HTML gate

Purpose:
- cheap HTML gate before React renders

Important limitation:
- it is not security for APIs; it is only entry-point UX protection

### `context/session.tsx`

Purpose:
- read `context` from URL
- initialize the BC SDK on the client
- expose `withContext()` so links keep the store context alive

Why it matters:
- without `context`, internal links can work locally and still fail when refreshed inside BC

## Shared App-State Modules

### `context/app-shell.tsx`

Purpose:
- cross-route `plan` and `channelId`

Why it exists:
- the header and nav live above feature pages, so they need common state

### `hooks/use-plan.ts`

Purpose:
- central SWR wrapper for plan entitlements

Important behavior:
- refreshes every 30 seconds to pick up webhook-driven billing changes and duplication count updates

### `hooks/use-billing-status.ts` and `hooks/use-billing-state.ts`

Purpose:
- fetch raw billing state
- derive UI-friendly channel/tier/pending-change state

Design note:
- `useBillingState()` is intentionally presentation-agnostic so both the billing page and billing
  drawer can share the same interpretation logic

## BigCommerce Content Modules

### `lib/services/bigcommerce-content.ts`

Purpose:
- thin wrappers over BC content, catalog, blog, and widget preview APIs

Why it exists:
- all BC API interaction stays server-side
- route handlers stay focused on auth, validation, and orchestration

Notable detail:
- blog posts still use BC v2 while most other entity APIs use v3

### `types/content.ts`

Purpose:
- app-wide content tree contract for snapshots and publish payloads

Why it matters:
- route handlers, services, hooks, and editor code all need the same shape for `Region`,
  `LayoutNode`, and `WidgetNode`

## Duplication Modules

### `lib/services/duplication.ts`

Purpose:
- normalize unstable BC payload shapes
- strip global regions
- assemble selective payloads
- merge existing and incoming region trees
- count widgets

Why it exists:
- BC payloads are not stable enough to trust raw everywhere
- merge logic belongs on the server, not in UI components

### `lib/services/destination-draft.ts`

Purpose:
- convert normalized BC content into editor draft items and back

Why it exists:
- the editor needs metadata that BC payloads do not have:
  - `draftId`
  - `stagingId`
  - `isNew`
  - per-dropzone ids
  - 12-column layout editing helpers

### `hooks/use-drag-drop.ts`

Purpose:
- isolate dnd-kit setup and drag event handling from the tab components

Important detail:
- it owns only gesture state, not the draft itself

### `hooks/use-duplicate.ts`

Purpose:
- thin mutation wrapper around `POST /api/bc/duplicate`

Why it exists:
- central place to revalidate plan and history after successful copy

## Billing Modules

### `lib/services/billing/billing-logic.ts`

Purpose:
- quote plan prices
- classify requested billing changes

### `lib/services/billing/bigcommerce.ts`

Purpose:
- GraphQL client for Unified Billing checkout, subscription listing, and cancellation

Why separate from route handlers:
- keeps GraphQL details and env dependencies out of route orchestration

### `lib/services/billing/reconcile.ts`

Purpose:
- convert live subscription state and webhook payloads into `Plan` updates

Why it matters:
- BC owns subscription truth, but the app owns channel allowlists and feature entitlements

## Persistence Modules

### `lib/db.ts`

Purpose:
- local persistence boundary for install state, plan state, billing changes, duplication logs, and
  restore points

Why this file is large:
- it acts as a local repository layer across several small models
- most app routes do not need raw Prisma calls

## UI Surface Modules

### `src/client/App.tsx` and `src/client/components/feature-home/feature-home.tsx`

Purpose:
- current entry point and top-level navigation surface

Important detail:
- this replaced the older single-screen shell as the main start route

### `src/client/features/layout.tsx`, `AppHeader`, `AppNav`

Purpose:
- persistent shell around feature routes

### Tab / page components under `src/client/components/page-duplicator/**`

Purpose:
- own per-feature local selection state and interaction flow

Examples:
- `duplicate-tab.tsx`: simple full-copy flow
- `widget-editor-tab.tsx`: selective draft editor
- `rearrange-tab.tsx`: in-place reorder flow
- `multi-page-tab.tsx`: one source to many destinations
- `billing-drawer.tsx`: compact billing surface

## Legacy / Transitional Pieces

### `src/client/components/page-duplicator/page-duplicator.tsx`

Status:
- no longer the active route entry

Why it still exists:
- it reflects the older single-screen app shell and still documents some local state ideas
- comments in other components still refer to it

Treat it as historical context, not the current route composition.
