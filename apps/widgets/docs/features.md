# Widget Templates App — Features

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-24`
- Canonical sources: `lib/services/plan-enforcer.ts`, `src/client/features/**`, `src/client/components/**`, `types/plan.ts`

## Plan-Based Features

### Free

- Browse all admin-curated widget templates (standard tier only; premium templates locked)
- Enable up to **2 templates** on one channel (locked to first channel used)
- Create placements in page regions via the BC Widgets API
- Basic placement list (active placements only)

### Starter — $19/month

- Free features
- Enable up to **10 templates** across channels
- Multi-channel support via channel add-ons ($9.50/month per additional channel)
- Placement history toggle (Active / History view with timestamps)
- Paid channel access enforced via `activatedChannelIds`

### Pro — $49/month

- Starter features
- Enable up to **30 templates** across channels
- Multi-channel support via channel add-ons ($24.50/month per additional channel)
- **Premium template library** — access to templates with `minTier = "pro"`
- **One-click page template installs** — install a curated bundle of widget configs onto a new or
  existing BC page in a single action

### Plus — $79/month

- Pro features
- **Unlimited enabled templates**
- Multi-channel support via channel add-ons ($39.50/month per additional channel)
- All premium templates

> Note: merchant-authored custom templates were removed in the 2026-05-24 pricing redesign.
> Merchant template creation is available in the separate Widget Creator app.

## Feature Detail By Area

### Template Browser (`/widgets`)

- Admin-curated templates listed as cards with thumbnail, description, and `TemplateTierBadge`
- Templates with `minTier = "pro"` are locked for Free and Starter stores; lock badge shown in card
- Per-channel enable/disable toggle; first enable lazily provisions a BC widget template UUID
  (subsequent channel enables reuse the same store-scoped UUID)
- Enable limit enforced server-side: 2 (Free), 10 (Starter), 30 (Pro), unlimited (Plus)
- Enabled/disabled state shown per channel selector
- Admin template source version and store deployed version tracked; Update action shown when behind

### Page Templates (`/page-templates`) — Pro+

- Grid of admin-curated page template groups; non-Pro+ stores see locked cards
- One-click install modal:
  - Choose **new page** (provide name + URL slug) or **existing page** (select from BC pages list)
  - For existing pages: select a non-global region from the BC regions API
  - Creates the BC page if new, then creates a `WidgetPlacement` for each item in the group

### Placements Manager (`/placements`)

- Placements grouped by `pageTemplate · regionName`
- Drag-drop reorder within a region (optimistic; rolls back on API failure)
- Copy placement to another channel (provisions a new BC placement — UUIDs are not shared)
- Delete placement (best-effort BC cleanup — BC 404 does not block local cleanup)
- Placement card shows Page Builder deep link using `storeHash` from plan
- Active / History toggle for Starter+ users; History view sorted newest-first
- Free plan upsell card shown below the active list when placements exist

### Admin Panel (`/admin`)

- Developer/operator panel protected by `ADMIN_STORE_HASH` env var
- Full CRUD for widget templates (name, slug, description, thumbnail, tier, HTML/CSS/JS, schema,
  storefront API query, version notes, compatibility level)
- Per-template widget config variants (name, description, preview image, config JSON, style JSON)
- Template version tracking: BC-facing field edits bump `WidgetTemplate.version`
- Per-store deployment status: shows current vs store version; supports bulk Update push
- **Page template group CRUD** — create named bundles of `WidgetConfig + regionName` pairs;
  set `minTier` (pro or plus), thumbnail, active state, and item sort order

### Billing (`/billing`)

- Current plan tier and features overview
- Upgrade, downgrade, and add-channel via BC Unified Billing hosted checkout
- Scheduled change flows for period-end downgrades (no mid-cycle charge changes)
- Cancel subscription and cancel pending scheduled changes
- Plan copy, feature entitlements, prices, BigCommerce product levels, and channel add-on pricing
  are defined in `lib/billing/catalog.ts`

## Entitlement Rules

| Action                     | Free | Starter | Pro    | Plus     |
|----------------------------|------|---------|--------|----------|
| Browse standard templates  | ✓    | ✓       | ✓      | ✓        |
| Max enabled templates      | 2    | 10      | 30     | Unlimited|
| Create placements          | ✓    | ✓       | ✓      | ✓        |
| Placement history          |      | ✓       | ✓      | ✓        |
| Multi-channel              |      | add-on  | add-on | add-on   |
| Premium templates          |      |         | ✓      | ✓        |
| Page template installs     |      |         | ✓      | ✓        |

- `canPerformAction(tier, 'placementHistory')` — server-side guard for history access.
- `canPerformAction(tier, 'premiumTemplates')` — server-side guard for Pro+ premium template access.
- `canPerformAction(tier, 'pageTemplates')` — server-side guard for Pro+ page template install.
- `getMaxEnabledTemplates(tier)` — returns the numeric cap (or `null` for unlimited).
- Plan enforcement is always server-side; client `PlanGate` is display-only.
- Billing routes accept legacy `tier` input and canonical `planKey` input during the migration.
- Paid channel access uses explicit selected channel IDs, with deterministic eligible-channel
  fallback only for legacy records.
