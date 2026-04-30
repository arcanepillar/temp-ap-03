# Widget Templates App — Domain Rules

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-23`

## Plan Enforcement

- `canPerformAction(tier, action)` is the single server-side entitlement check.
- `merchantTemplates` action requires `plus` tier; returns 403 for free/starter/pro.
- `placementHistory` requires `starter` or above.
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

## Merchant Template Invariants

- Merchant template DB rows store only `bcTemplateUuid` + display metadata.
- HTML/CSS/JS, storefront API query, and schema are sent to BC and never written to the app DB.
- Merchant edits fetch the current BC template for the editor, then update via BC `PUT` with
  `create_new_version: true`, preserving existing placed widgets on the original version.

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
  `StoreWidgetTemplate`, `MerchantWidgetTemplate`.
- `Plan` and `BillingChange` are retained for billing continuity and reinstall reconciliation.
- `Store` row is retained (access fields nulled, `uninstalledAt` stamped).

## `withContext` Rule

- `withContext` returns `{ pathname, query }` for Next.js `router.push()` navigation only.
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
