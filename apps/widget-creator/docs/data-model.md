# Data Model

Widget Creator keeps BigCommerce as the source of truth for the current published widget
template content. Local rows exist to connect app ownership, billing, history, and
placements to BigCommerce UUIDs.

## Core Tables

| Model | Purpose |
| --- | --- |
| `Store` | Store install/session token record; access token is encrypted |
| `Plan` | Current billing tier and paid channel entitlement |
| `BillingChange` | Pending and completed billing change audit trail |
| `MerchantWidgetTemplate` | Store-owned template metadata and BigCommerce template UUID |
| `MerchantWidgetVersion` | Plan-retained snapshots captured on publish/update |
| `WidgetPlacement` | BigCommerce placement UUID and placement targeting metadata |
| `AppEvent` | Local usage events for platform rollups |
| `PlatformSyncEvent` | Delivery queue for platform sync |

## Template Content

- `MerchantWidgetTemplate` stores UUID/name/description/sync metadata, not the canonical
  current HTML/CSS/JS/schema body.
- `GET /api/merchant/templates/:id` pulls current content from BigCommerce by UUID.
- `MerchantWidgetVersion` stores snapshots only when the active plan has history retention.
- History rows are pruned to the plan limit after each publish/update.

## Placement Links

`WidgetPlacement.merchantWidgetTemplateId` is required. Placements reference only
merchant-owned templates.
