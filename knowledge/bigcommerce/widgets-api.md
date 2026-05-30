# BigCommerce Widgets API

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-23`

## Summary

The BigCommerce Widgets API lets apps create, manage, and place widget templates in Page Builder
regions on storefront pages. Apps provision widget templates per store, then manage placements
that link a template instance to a specific page and region.

## Rules And Invariants

- Widget template UUIDs are store-scoped. Track the per-store UUID locally; do not share UUIDs
  across stores.
- Multiple channels within one store may share the same BC widget template UUID.
- Disabling the last channel for a template should deprovision the BC widget template from that
  store. Disabling a non-last channel keeps the BC template active.
- BC 404 on template delete should clear the local UUID mapping rather than blocking cleanup.
- Merchant template updates should use `create_new_version: true` so existing placed widgets keep
  their saved template version.
- Assembled BC-facing payloads (HTML/CSS/JS/query/schema) should not be stored in the app DB;
  only UUIDs and display metadata need local persistence.

## Widget Template Lifecycle

1. Admin creates a template with split content fields (HTML/CSS/JS, storefront API query, schema).
2. Merchant enables the template per channel — BC provisioning is lazy (first enable provisions).
3. BC returns a widget template UUID stored per store.
4. Enabling a second channel reuses the same BC UUID for that store.
5. Merchant can update their store's widget template via BC `PUT` with `create_new_version: true`.
6. Disabling the last channel triggers BC template delete; clear local UUID after BC confirms or 404.
7. Track a source version and a deployed-store version to surface Update actions when behind.

## Placement Lifecycle

1. Merchant creates a placement linking a widget template to a page/region.
2. Provision a BC placement via the Placements API and store the returned BC UUID locally.
3. Placement delete is best-effort on BC — a BC 404 should not block local cleanup.
4. Copying a placement to another channel provisions a new BC placement (no UUID sharing).
5. Reordering placements within a region should be a single atomic operation (transaction).

## Key BC API Endpoints

- `POST /v3/content/widget-templates` — provision a widget template for a store
- `PUT /v3/content/widget-templates/{uuid}` — update; use `create_new_version: true` for edits
- `DELETE /v3/content/widget-templates/{uuid}` — remove from Page Builder
- `GET /v3/content/widget-templates?channel_id:in=1,2` — filter templates by channel; returns only custom templates provisioned for those channels. Default/built-in templates are NOT included in the filtered response (they only appear in the unfiltered list). To get the full set for a channel: fetch `channel_id:in=<channelId>` for custom templates + unfiltered list with `kind: custom` stripped for built-ins, then merge by UUID.
- `GET /v3/content/placements` — list placements for a store/channel
- `POST /v3/content/placements` — create a placement; always include `status: 'active'` — omitting it defaults to inactive and the widget won't appear in Page Builder. Valid values: `'active'` | `'inactive'` (not `'PUBLISHED'`)
- `PUT /v3/content/placements/{uuid}` — update a placement
- `DELETE /v3/content/placements/{uuid}` — remove a placement

## Risks

- Stale UUIDs accumulate if BC-side deletes are not confirmed and local state is not cleared.
- Using `create_new_version: false` on template updates breaks placed widgets that depend on
  the original template version.
- Template disable logic must check remaining enabled channels before deprovisioning from BC.
- BC template/placement operations are not transactional with local DB writes; design for
  partial failure (BC succeeds, DB fails, or vice versa).

## Related Docs

- [content-api-patterns.md](./content-api-patterns.md)
- [auth-session.md](./auth-session.md)
- [widget-ui-inputs.md](./widget-ui-inputs.md)
