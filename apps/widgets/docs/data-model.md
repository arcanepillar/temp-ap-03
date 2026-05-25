# Widget Templates App — Data Model

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-24`
- Canonical sources: `prisma/schema.prisma`, `types/plan.ts`, `lib/services/plan-enforcer.ts`

## Persistence Models

### Shared (platform-pattern)

- `User` — BigCommerce user identity (`userId`, `email`, `username`). Global across stores.
- `Store` — Install state keyed by `storeHash`. Holds encrypted `accessToken`, `scope`,
  `adminId`, `merchantAccountUuid`, and `uninstalledAt`. Nulled access fields survive uninstall
  for reinstall continuity.
- `StoreUser` — Join table: user membership per store plus `isAdmin` flag.
- `Plan` — Billing and entitlement state; one-to-one with a `Store`. Survives uninstall/reinstall.
  Fields: `tier`, `channelCount`, `lockedChannelId` (free-plan lock), `activatedChannelIds`
  (paid-plan allowlist), `billingStatus`, `subscriptionId`, `trialEndsAt`, `currentPeriodEnd`,
  `cancelScheduledAt`.
- `BillingChange` — Durable record of pending or completed billing intent. Fields: `kind`,
  `status`, `targetTier`, `targetChannelIds`, `quotedAmount`, `currencyCode`, `billingInterval`,
  `checkoutId`, `checkoutUrl`, `redirectNonce` (unique per intent), `effectiveAt`, `completedAt`,
  `failureReason`.
- `AppEvent` — Short-retention app-local usage events for daily Platform API rollups.
- `PlatformSyncEvent` — App-local outbox for optional Platform API sync of install, uninstall,
  subscription/trial, billing, and usage summary events.

### Widget-Specific

- `WidgetTemplate` — Admin-curated template definition. Stores editable content fields:
  `templateHtml`, `templateCss`, `templateJs`, `storefrontApiQuery`, `schema` (BC schema JSON).
  Version tracking: `version` (Float, bumps by 0.01 on BC-facing edits), `versionNotes`,
  `compatibilityLevel` (`safe | review | breaking`). Access control: `minTier`, `isActive`.

- `WidgetConfig` — Style/config variant for an admin template. Fields: `configJson` (default
  settings), `styleJson` (optional style overrides), `previewImageUrl`. Multiple configs per
  template; each config can be the source for a placement.

- `StoreWidgetTemplate` — Per-store BC widget template UUID created on first channel enable.
  Fields: `bcTemplateUuid`, `version` (last source version pushed to this store), `lastUpdateAttemptAt`,
  `lastUpdateError`. Unique on `(storeHash, widgetTemplateId)`. Multiple channels within one store
  share this single row and UUID.

- `ChannelTemplate` — Per-channel enable state for an admin template. Fields: `enabled`.
  Unique on `(storeHash, channelId, widgetTemplateId)`.

- `MerchantWidgetTemplate` — Legacy model retained for historical data; the merchant template
  authoring feature was removed in the 2026-05-24 pricing redesign. New rows are never created.
  See the Widget Creator app for the active merchant template authoring product.

- `PageTemplateGroup` — Admin-curated page template bundle. Fields: `name`, `slug`, `description`,
  `thumbnailUrl`, `minTier` (`"pro"` or `"plus"`), `isActive`. Pro+ merchants can install a group
  onto a BC page in one click, creating a placement per item.

- `PageTemplateGroupItem` — One widget config + region pair within a group. Fields:
  `widgetConfigId`, `regionName`, `sortOrder`. Cascade-deleted with the parent group.

- `WidgetPlacement` — Live placement in a BC page region. Fields: `channelId`, `pageTemplate`
  (e.g. `pages/home`), `entityId` (nullable; required for product/category/etc. templates),
  `regionName`, `sortOrder`, `label`, `overrideJson`, `bcPlacementUuid`.
  `widgetConfigId` is set for admin-template placements. `merchantWidgetTemplateId` is set for
  legacy merchant-template placements only (no new ones are created).

## Key Domain Types

- `PlanTier`: `free | starter | pro | plus` — normalized tier names stored in `Plan.tier`
- `PlanFeatures`: `{ maxChannels, maxEnabledTemplates, premiumTemplates, pageTemplates, placementHistory }` — derived from the app billing catalog (`lib/billing/catalog.ts`)
- `BillingStatus`: `active | cancelled | past_due | trialing | suspended`

## Data Ownership Notes

- `Plan` is the server-side source of truth for tier and channel access.
- `BillingChange` is the server-side source of truth for in-flight billing intent state.
- The Widgets database is the runtime source of truth for app operation. Platform API is an optional
  control plane and must not be required for auth, BigCommerce writes, billing enforcement, template
  management, or placement workflows.
- Platform API writes are queued in `PlatformSyncEvent` after local state changes and retried by
  `/api/internal/platform-sync`.
- CMS banner/promotion content is fetched by the app backend through `@arcane/content-client` when
  optional `CMS_URL` or `NEXT_PUBLIC_CMS_URL` is configured. `campaignKey` entries are rendered only
  after Platform API eligibility is known; public entries do not require Platform API.
- `WidgetTemplate` content fields are the source; the assembled BC payload is built at provision
  time by `buildBcTemplatePayload` and never stored in the app DB.
- `StoreWidgetTemplate.version` tracks what was last pushed to BC per store; comparison against
  `WidgetTemplate.version` drives the Update action in the admin panel.
- `activatedChannelIds` is meaningful only for paid plans; free-plan enforcement uses
  `lockedChannelId` (set on first successful channel use).
- Uninstall deletes `WidgetPlacement`, `ChannelTemplate`, and `StoreWidgetTemplate` rows.
  `MerchantWidgetTemplate`, `Plan`, `BillingChange`, and `Store` rows are retained.
