# Current Task — Widget Creator — Complete

The app is fully built. The "scaffold" heading below is the original task title and is now stale.

## Product Direction

- Merchants create, edit, publish, place, and manage their own custom widgets.
- BigCommerce is the source of truth for current template content.
- The app stores metadata, BigCommerce UUIDs, billing/channel state, and plan-retained version
  snapshots.
- The same editor can later be extracted and shared with the Widgets admin app.

## Pricing Defaults

- Free: 1 published widget, 1 channel, no history, no import/export.
- Starter: 5 published widgets, all channels with 50% add-on pricing, last 3 versions.
- Pro: 25 published widgets, all channels with 50% add-on pricing, last 25 versions, import/export.
- Plus: 100 published widgets, all channels with 50% add-on pricing, last 100 versions, import/export.

## Current State

- Package scaffolded as `@arcane/widget-creator`.
- Hono/Vite runtime copied from Widgets and renamed to `widget-creator`.
- Admin-curated template routes are no longer registered in the Hono app.
- Merchant template creation is available on all plans, with server-side published-template limits.
- `MerchantWidgetVersion` added for plan-retained publish snapshots.
- Schema Builder add-field now opens the field editor dialog directly, with the Type selector inside
  the dialog. Widget Creator now consumes the shared `@arcane/template-builder` package for the
  schema builder, field editor dialog, code editor, template code panel, authoring helpers, and
  template version helpers.
- Starter, Pro, and Plus stores can now list retained merchant widget versions and roll back a
  retained snapshot. Rollback publishes the snapshot back to BigCommerce as a new current template
  version and records a new `MerchantWidgetVersion` with source `rollback`.
- Pro and Plus stores can now export the current BigCommerce template content as a versioned Widget
  Creator JSON file and import that JSON as a new merchant widget. Import/export is enforced
  server-side by the active plan.
- Copied admin/curated-template leftovers have been removed where unused, merchant-facing copy now
  refers to widgets where appropriate, and focused tests cover widget limits, retained snapshots,
  and billing catalog price alignment.
- Stale BigCommerce UUID handling now archives the local widget metadata row when fetch, update,
  rollback, export, or delete discovers that the upstream template was already removed.
- Widget Creator and Widgets now use deep `@arcane/template-builder` subpath shims instead of
  broad barrel re-exports. Client builds split CodeMirror runtime and language parsers into
  separate lazy chunks, reducing the Widget Creator editor form chunk from about 686 kB to about
  105 kB.
- Automated smoke is passing for the Hono shell/API shape. Widget Creator and Widgets Hono smoke
  both pass against built server output; embedded production preflight passes with billing env
  intentionally skipped for local verification.
- The shared `@arcane/bigcommerce-auth` package now uses the Node ESM-compatible `jsonwebtoken`
  default import. Widget Creator's rebuilt Hono `/api/load` path gets past signed-payload
  verification and app-session JWT creation instead of failing before session persistence.
- Removed `react` and `react/jsx-runtime` tsconfig path aliases that pointed at `@types/react`
  declaration files. `tsx` uses tsconfig paths at runtime, so those aliases caused BigCommerce
  load to execute `@types/react/index.d.ts` and throw `index_d_module is not defined`.
- Removed the same unsafe declaration-file runtime alias for `@arcane/ui`; package types now resolve
  through normal workspace package metadata instead of a `paths` entry to `dist/index.d.ts`.
- Hono route errors now log the error name and stack. Verified `build:hono`, `smoke:hono`, and
  `typecheck` pass, and the `tsx` dev runtime reaches the expected database write step instead of
  the `index_d_module` failure.
- Billing page scroll is now handled inside the route rather than relying on body/page scroll. The
  billing route fills the fixed BigCommerce iframe shell with `min-h-0 flex-1` and the long billing
  content uses an internal `overflow-y-auto` region. Verified `pnpm --filter @arcane/widget-creator
  typecheck` and `pnpm --filter @arcane/widget-creator build:hono` pass.
- The shared `@arcane/ui` `PlanSelector` now treats selecting the already-current Free card as a
  local no-op/reset, so previewing a paid tier and returning to Free does not call Widget Creator's
  cancellation flow while the store is already on Free.
- The billing page and `/api/billing/cancel` route also guard the already-free state directly. A
  stray cancellation request for a free store now returns a successful no-op instead of logging
  "This store does not have an active subscription to cancel."

## UI Polish Follow-Up (2026-05-24)

- Added `BillingStatusBanner` component at
  `src/client/components/app-shell/billing-status-banner.tsx`. Reads from `useBillingStatus()`;
  shows a dismissible amber or red banner for `trialing`, scheduled cancellation, or `past_due`
  billing states. Mounted in `features/layout.tsx`.
- Added Getting Started checklist to `FeatureHome`. Uses `useMerchantTemplates()` and
  `useAllPlacements()` to check if the merchant has created their first widget and placement.
  Disappears when both steps are done. Also mounts `BillingStatusBanner` in the home screen.
- Added search + usage quota to `MerchantTemplateSection`: inline search input filters by name/description;
  usage counter shows "X of Y widgets published" in red when at cap. Uses `getPlanFeatures(tier).maxPublishedTemplates`.
- Validated: `pnpm --filter @arcane/widget-creator typecheck` and `pnpm --filter @arcane/widget-creator lint` pass.

## Remaining Work

- Manual embedded BigCommerce smoke testing against a tunnel and real store.
