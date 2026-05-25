# Widget Templates App — Overview

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-23`

## What This App Does

Widget Templates is a BigCommerce embedded app that lets merchants browse and enable
admin-curated widget templates, manage placements in page regions via Page Builder,
and (Plus+) create custom widget templates.

## Feature Areas

### Admin Panel (`/admin`)

Protected by `ADMIN_STORE_HASH`. Developer/operator use only.

- CRUD widget templates with split content fields (HTML/CSS/JS, storefront API query, schema)
- Manage widget configs per template
- Track template versions — BC-facing field edits bump `WidgetTemplate.version`
- View per-store deployment state; push updates to stores that are behind

### Widget Templates (`/widgets`)

Merchant-facing template browser.

- Browse all admin-curated templates with tier badges (`TemplateTierBadge`)
- Enable/disable templates per channel (lazy BC provisioning on first enable)
- Schema Builder for custom template schema editing
- (Plus+) Custom merchant templates section: create, edit, delete, view placement counts

### Placements (`/placements`)

Merchant-facing placement manager.

- Placements grouped by `pageTemplate · regionName`
- Create placements linking a widget template (or merchant template) to a page/region
- Drag-drop reorder within a region (optimistic, rolls back on failure)
- Copy placement to another channel
- Delete placement (best-effort BC cleanup)
- Active/History toggle (Starter+ only)
- Free plan upsell card shown when placements exist

### Billing (`/billing`)

- Current plan info and tier features
- Upgrade, downgrade, add channels via BigCommerce Unified Billing
- Scheduled change flows for period-end downgrades

## Plan Tiers

| Tier    | Features                                              |
|---------|-------------------------------------------------------|
| Free    | Browse and enable templates, basic placements         |
| Starter | Placement history (Active/History toggle)             |
| Pro     | (reserved for future expansion)                       |
| Plus    | Custom merchant templates (create/edit/delete)        |

## Auth Model

- Session cookie: `bc_app_session`
- All API routes: `getSessionFromRequest(request)` required
- Admin routes: additionally enforce `ADMIN_STORE_HASH` via `getAdminSessionFromRequest(request)`
- Embed gating: the Hono HTML gate guards HTML entry points; `ENFORCE_EMBED_CHECK=true` makes it strict

## Key Source Files

| File | Responsibility |
|------|----------------|
| `lib/services/admin-templates.ts` | Admin template CRUD + version tracking |
| `lib/services/channel-templates.ts` | Enable/disable with lazy BC provisioning |
| `lib/services/placements.ts` | Placement lifecycle: create, delete, copy, reorder |
| `lib/services/merchant-templates.ts` | Plus+ custom template lifecycle |
| `lib/services/plan-enforcer.ts` | `PLAN_LIMITS` + `canPerformAction` |
| `lib/admin-auth.ts` | `getAdminSession` — enforces `ADMIN_STORE_HASH` |
| `hooks/use-widget-templates.ts` | SWR list/enable/disable |
| `hooks/use-placements.ts` | SWR list + create/update/delete/reorder mutations |
| `hooks/use-admin-templates.ts` | SWR admin CRUD |
| `hooks/use-merchant-templates.ts` | SWR merchant template list/detail/mutations |

## Prisma Models (widgets-specific)

Beyond the standard `User`, `Store`, `StoreUser`, `Plan`, `BillingChange`:

- `WidgetTemplate` — admin-owned template definition with split content fields
- `WidgetConfig` — per-template config variant
- `StoreWidgetTemplate` — per-store BC UUID + deployed version tracking
- `ChannelTemplate` — per-channel enable state
- `MerchantWidgetTemplate` — Plus+ custom template (UUID + metadata only; content lives in BC)
- `WidgetPlacement` — placement with `bcPlacementUuid`, `sortOrder`, page/region metadata

## Related Docs

- [domain-rules.md](./domain-rules.md)
- [api-surface.md](./api-surface.md)
- `../../../knowledge/bigcommerce/widgets-api.md`
- `../../ai/progress/current-task.md`
