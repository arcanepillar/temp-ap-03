# Widget Templates App — Domain Rules

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-24`

## Plan Enforcement

- `canPerformAction(tier, action)` is the single server-side entitlement check.
  - `placementHistory` — requires `starter` or above.
  - `premiumTemplates` — requires `pro` or above; gates templates with `minTier = "pro"`.
  - `pageTemplates` — requires `pro` or above; gates the page template install flow.
- `getMaxEnabledTemplates(tier)` returns the per-tier enabled-template cap: 2 / 10 / 30 / `null`.
- Plan enforcement is always server-side; client gating (`PlanGate`) is UI-only.

## Widget Template Invariants

- BC template UUIDs are store-scoped; `StoreWidgetTemplate` holds the per-store UUID.
- Multiple channels within one store share the same BC UUID — do not re-provision per channel.
- `WidgetTemplate.version` increments only when BC-facing fields change: name, HTML/CSS/JS,
  storefront API query, schema. Metadata-only edits (active toggle, config JSON) do not bump.
- `StoreWidgetTemplate.version` records the last source version pushed to that store's BC UUID.
  If `StoreWidgetTemplate.version < WidgetTemplate.version`, surface an Update action.
- `buildBcTemplatePayload` assembles the BC payload at provision time; the assembled payload is
  never written to the app DB.
- Disabling the last enabled channel for a template deprovisions the BC widget template.
- Disabling a non-last channel keeps the BC template active.
- BC 404 on template delete clears the local UUID mapping (stale UUID cleanup); other BC errors
  keep local state enabled so the merchant can retry.

## Enable Limit and Premium Gate

- `enableTemplate()` enforces two plan gates before provisioning:
  1. **Premium gate** — templates with `minTier = "pro"` throw 403 for Free/Starter stores.
  2. **Enable limit** — counted store-wide across all channels (not per-channel); exceeding the
     cap throws 403 with a message directing the merchant to disable a template or upgrade.
- The count is store-wide to prevent bypass by enabling the same template on multiple channels.

## Page Template Invariants

- A `PageTemplateGroup` is a named admin-curated bundle of (`WidgetConfig`, `regionName`) pairs.
- Install requires `pageTemplates` entitlement (Pro+); 403 returned otherwise.
- Install auto-enables each group item's `WidgetTemplate` for the target channel before creating
  the placement. Non-fatal BC provisioning errors during auto-enable are swallowed; 403 plan
  gate errors are re-thrown.
- `PageTemplateGroupItem.sortOrder` determines the order placements are created on the BC page.
- `PageTemplateGroup.minTier` is informational for the merchant UI lock badge; the server-side
  install gate is the `pageTemplates` entitlement, not `minTier`.

## Placement Invariants

- `createPlacement` must provision a BC placement and store `bcPlacementUuid`.
- Placement delete is best-effort: BC 404 does not block local cleanup.
- `copyPlacementToChannel` provisions a new BC placement — UUIDs are not shared between channels.
- Reorder uses a single Prisma transaction to set `sortOrder` 0, 1, 2… for the ordered id list.

## Channel / Store Invariants

- `assertPlanCoversChannel(accessToken, storeHash, channelId)` — `accessToken` is the first arg.
- Channel add-ons are enforced before enabling templates or creating placements on non-default channels.

## Uninstall Cleanup

- Uninstall deletes store-scoped widget rows: `WidgetPlacement`, `ChannelTemplate`,
  `StoreWidgetTemplate`.
- `MerchantWidgetTemplate` rows are retained (data preserved; the feature was removed in
  2026-05-24 but historical data is not purged).
- `Plan` and `BillingChange` are retained for billing continuity and reinstall reconciliation.
- `Store` row is retained (access fields nulled, `uninstalledAt` stamped).

## `withContext` Rule

- `withContext` returns `{ pathname, query }` for SPA route navigation only.
- Never use `withContext` in SWR keys or `fetch()` calls.
- Convert to a plain string via `URLSearchParams` when `router.push()` requires a string argument.

## Admin Partial Update Rule

- Admin `PATCH` routes must preserve omitted nullable fields (schema, HTML/CSS/JS, config JSON,
  style JSON). Strip `undefined` keys before passing to Prisma; use `Prisma.DbNull` for explicit
  null on nullable `Json` columns.

## Related Docs

- [overview.md](./overview.md)
- [api-surface.md](./api-surface.md)
- `../../../knowledge/bigcommerce/widgets-api.md`
- `../../../knowledge/bigcommerce/billing-webhooks.md`
