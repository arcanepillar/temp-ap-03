# API Surface

All app APIs are Hono routes and require the embedded app session unless noted otherwise.
BigCommerce access tokens remain server-side.

## Merchant Widget Templates

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/merchant/templates` | List active merchant widget templates |
| `POST` | `/api/merchant/templates` | Create/publish a BigCommerce widget template and store metadata |
| `GET` | `/api/merchant/templates/:id` | Pull current template content from BigCommerce for editing |
| `POST` | `/api/merchant/templates/import` | Pro+ import of a Widget Creator JSON export as a new BigCommerce widget template |
| `GET` | `/api/merchant/templates/:id/export` | Pro+ export of current BigCommerce template content as versioned JSON |
| `GET` | `/api/merchant/templates/:id/versions` | Starter+ list of retained local version snapshots |
| `POST` | `/api/merchant/templates/:id/versions/:versionId/rollback` | Starter+ publish a retained snapshot back to BigCommerce |
| `PUT` | `/api/merchant/templates/:id` | Update the BigCommerce widget template and record retained history |
| `DELETE` | `/api/merchant/templates/:id` | Delete from BigCommerce best-effort and archive local metadata |

## Placements

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/placements?channel_id=...` | List placements for one channel, or all channels with `all` |
| `POST` | `/api/placements` | Create a placement for a merchant template |
| `PATCH` | `/api/placements/:id` | Update label, sort order, or future override metadata |
| `PATCH` | `/api/placements/reorder` | Batch reorder placements |
| `POST` | `/api/placements/:id/copy` | Copy a placement to another entitled channel |
| `DELETE` | `/api/placements/:id` | Delete the BigCommerce placement and local row |

## BigCommerce Helpers

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/bc/channels` | List BigCommerce channels |
| `GET` | `/api/bc/entities` | List page entities for placement targeting |
| `GET` | `/api/bc/regions` | Resolve template regions for a page template |

## Exclusions

Widget Creator does not include the copied Widgets catalog/admin API surface. The app owns
only merchant-created templates, placements, billing, auth, and BigCommerce helper routes.
