# Widget Templates App — API Surface

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-24`
- Canonical sources: `src/server/routes/**`

## Auth Routes

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/auth` | OAuth install callback — upsert User/Store/StoreUser, set session |
| GET | `/api/load` | Signed payload load — refresh session, ensure plan row |
| GET | `/api/logout` | Invalidate user-store session |
| POST | `/api/uninstall` | Revoke store access, delete widget rows, retain Plan/BillingChange |
| POST | `/api/removeUser` | Remove user-store membership without uninstalling |

## Plan / Billing Routes

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/plan` | Current plan: `tier`, `features`, `storeHash` (used for Page Builder deep links) |
| GET | `/api/billing/status` | Plan info, billing dates, pending changes, pricing breakdown |
| POST | `/api/billing/checkout` | Start immediate Unified Billing checkout (purchase/upgrade/add channel) |
| POST | `/api/billing/clear-pending-checkout` | Abandon stalled hosted checkout |
| POST | `/api/billing/schedule-change` | Store period-end downgrade or channel-removal intent |
| POST | `/api/billing/apply-scheduled-change` | Start lower-price checkout when scheduled change is due |
| POST | `/api/billing/cancel` | Cancel current subscription |
| POST | `/api/billing/cancel-scheduled-change` | Abandon pending period-end change |
| GET | `/api/billing/return` | Reconcile checkout return into Plan |
| POST | `/api/billing/webhook` | Verify BC billing event, normalize, reconcile Plan |

## BigCommerce Proxy Routes

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/bc/channels` | Store channel list |
| GET | `/api/bc/entities` | Entity list for template/region selectors |
| GET | `/api/bc/pages` | Page lookup by channel/entity |

## Widget Template Routes (merchant)

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/widget-templates` | List admin templates with per-store enable/channel state and `minTier` |
| POST | `/api/channels/[channelId]/templates/[id]/enable` | Enable for channel — enforces premium gate and enable-count limit |
| POST | `/api/channels/[channelId]/templates/[id]/disable` | Disable for channel (BC deprovision if last enabled channel) |
| POST | `/api/channels/[channelId]/templates/[id]/update` | Push latest template version to BC for this store |

## Page Template Routes (merchant, Pro+)

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/page-templates` | List active page template groups with `locked` flag per store tier |
| POST | `/api/page-templates/[id]/install` | Install group onto a new or existing BC page; auto-enables templates; returns placement IDs |

## Admin Routes (guarded by `ADMIN_STORE_HASH`)

### Widget Templates

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/admin/widget-templates` | List all admin templates |
| POST | `/api/admin/widget-templates` | Create template |
| GET | `/api/admin/widget-templates/[id]` | Get template |
| PUT | `/api/admin/widget-templates/[id]` | Full update — validates authoring fields if changed |
| DELETE | `/api/admin/widget-templates/[id]` | Delete template |
| GET | `/api/admin/widget-templates/[id]/configs` | List configs for template |
| POST | `/api/admin/widget-templates/[id]/configs` | Create config |
| PUT | `/api/admin/widget-templates/[id]/configs/[configId]` | Update config |
| DELETE | `/api/admin/widget-templates/[id]/configs/[configId]` | Delete config |

### Page Template Groups

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/admin/page-templates` | List all page template groups with items |
| POST | `/api/admin/page-templates` | Create group (name, slug, description, thumbnail, minTier, isActive) |
| GET | `/api/admin/page-templates/[id]` | Get group with items |
| PATCH | `/api/admin/page-templates/[id]` | Partial update of group metadata |
| DELETE | `/api/admin/page-templates/[id]` | Delete group (cascades items) |
| POST | `/api/admin/page-templates/[id]/items` | Add item (widgetConfigId, regionName, sortOrder) |
| DELETE | `/api/admin/page-templates/[id]/items/[itemId]` | Remove item |

## Deprecated / Removed Routes

| Method | Path | Status |
|--------|------|--------|
| GET | `/api/merchant/templates` | **410 Gone** — merchant template authoring removed 2026-05-24 |
| POST | `/api/merchant/templates` | **410 Gone** |
| GET | `/api/merchant/templates/[id]` | **410 Gone** |
| PUT | `/api/merchant/templates/[id]` | **410 Gone** |
| DELETE | `/api/merchant/templates/[id]` | **410 Gone** |

## Placement Routes

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/placements` | List placements for store |
| POST | `/api/placements` | Create placement (provision BC placement, store `bcPlacementUuid`) |
| PATCH | `/api/placements/[id]` | Update placement metadata |
| DELETE | `/api/placements/[id]` | Delete placement (best-effort BC cleanup) |
| POST | `/api/placements/[id]/copy` | Copy to another channel (new BC placement) |
| PATCH | `/api/placements/reorder` | Batch reorder — Prisma transaction sets `sortOrder` 0,1,2… |

## Health

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/health` | `{ status: 'ok' }` with `SELECT 1` DB liveness check; 503 on failure |

## Related Docs

- [overview.md](./overview.md)
- [domain-rules.md](./domain-rules.md)
