# Workflows

## Create Template

1. Merchant opens `/widgets/new-template`.
2. SPA validates authoring fields locally and submits `POST /api/merchant/templates`.
3. Hono validates the active plan's published widget limit.
4. Hono posts the widget template to BigCommerce.
5. The app stores `MerchantWidgetTemplate` metadata with the BigCommerce UUID.
6. If the plan retains history, the app writes a `MerchantWidgetVersion` snapshot.

## Edit Template

1. SPA requests `GET /api/merchant/templates/:id`.
2. Hono loads the local metadata row and pulls current content from BigCommerce by UUID.
3. Merchant saves through `PUT /api/merchant/templates/:id`.
4. Hono updates BigCommerce and records/prunes plan-retained history.
5. If BigCommerce returns 404 for the stored UUID, the local metadata row is archived and the
   request returns a clean 404.

## Delete Template

1. SPA calls `DELETE /api/merchant/templates/:id`.
2. Hono attempts to delete the BigCommerce template.
3. Local metadata is archived with `archivedAt` and excluded from active lists. A BigCommerce 404
   is treated as an already-deleted stale UUID; other BigCommerce errors abort the archive.

## Export Template

1. Pro/Plus merchant clicks Export from the widget list.
2. SPA calls `GET /api/merchant/templates/:id/export`.
3. Hono checks the active plan's import/export entitlement.
4. Hono fetches current template content from BigCommerce by UUID.
5. SPA downloads a versioned Widget Creator JSON export file.
6. If BigCommerce returns 404 for the stored UUID, the local metadata row is archived and the
   request returns a clean 404.

## Import Template

1. Pro/Plus merchant selects a Widget Creator JSON export file.
2. SPA posts the parsed export to `POST /api/merchant/templates/import`.
3. Hono checks the active plan's import/export entitlement and published widget limit.
4. Hono validates the authoring payload, posts a new widget template to BigCommerce, and stores
   local metadata for the new BigCommerce UUID.
5. If the plan retains history, the app writes an initial `MerchantWidgetVersion` snapshot.

## Roll Back Template

1. Starter+ merchant opens a widget edit page.
2. SPA lists retained versions from `GET /api/merchant/templates/:id/versions`.
3. Merchant clicks Roll back for a retained version.
4. Hono publishes that snapshot back to BigCommerce with `create_new_version: true`.
5. The app records a new retained version with source `rollback`.
6. If BigCommerce returns 404 for the stored UUID, the local metadata row is archived and the
   request returns a clean 404.

## Create Placement

1. Merchant chooses a widget and opens `/placements/new?merchantTemplateId=...`.
2. SPA resolves BigCommerce regions for the selected template file.
3. Hono checks channel entitlement.
4. Hono creates the BigCommerce placement using the merchant template UUID.
5. The app stores the BigCommerce placement UUID in `WidgetPlacement`.
