# Widget Templates App — API Surface

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-23`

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
| GET | `/api/widget-templates` | List admin templates with per-store enable/channel state |
| POST | `/api/channels/[channelId]/templates/[id]/enable` | Enable for channel (lazy BC provision; reuse existing UUID if present) |
| POST | `/api/channels/[channelId]/templates/[id]/disable` | Disable for channel (BC deprovision if last enabled channel) |

## Admin Routes (guarded by `ADMIN_STORE_HASH`)

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/admin/widget-templates` | List all admin templates |
| POST | `/api/admin/widget-templates` | Create template |
| GET | `/api/admin/widget-templates/[id]` | Get template |
| PATCH | `/api/admin/widget-templates/[id]` | Partial update — preserves omitted nullable fields |
| DELETE | `/api/admin/widget-templates/[id]` | Delete template |
| GET | `/api/admin/widget-templates/[id]/configs` | List configs for template |
| POST | `/api/admin/widget-templates/[id]/configs` | Create config |
| PATCH | `/api/admin/widget-templates/[id]/configs/[configId]` | Update config |
| DELETE | `/api/admin/widget-templates/[id]/configs/[configId]` | Delete config |

## Merchant Template Routes (Plus+ only)

| Method | Path | Responsibility |
|--------|------|----------------|
| GET | `/api/merchant/templates` | List merchant templates with placement counts |
| POST | `/api/merchant/templates` | Create custom template (assemble payload → provision to BC → store UUID) |
| GET | `/api/merchant/templates/[id]` | Fetch current BC template for editor |
| PUT | `/api/merchant/templates/[id]` | Update via BC `PUT` with `create_new_version: true` |
| DELETE | `/api/merchant/templates/[id]` | Best-effort BC delete + local cleanup |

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
