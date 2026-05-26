# Page Duplicator Data Model

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-04`
- Canonical sources: `prisma/schema.prisma`, `types/plan.ts`, `types/duplication.ts`, `types/content.ts`, `types/billing.ts`, `lib/db.ts`

## Persistence Models

- `Store`: store tenancy, encrypted access token, installed scope, admin reference,
  `merchantAccountUuid`, and `uninstalledAt`
- `User`: BigCommerce user identity
- `StoreUser`: user membership for a store plus admin flag
- `Plan`: tier, duplicate count, channel count, free-plan channel lock, paid-plan activated
  channel allowlist, billing status, subscription id, billing dates, and timestamps
- `BillingChange`: durable record of pending or completed hosted checkout/scheduled-change intents
- `DuplicationLog`: source, destination, channel, mode, widget count, status, and error metadata
- `RestorePoint`: serialized pre-copy destination snapshot for rollback
- `AppEvent`: short-retention app-local usage events for daily Platform API rollups
- `PlatformSyncEvent`: app-local outbox for optional Platform API sync of install, uninstall,
  subscription/trial, billing, and usage summary events

## Data Ownership Notes

- `Plan` is the server-side source of truth for tier and channel access.
- `BillingChange` is the server-side source of truth for in-flight billing intent state.
- The Duplicator database is the runtime source of truth for app operation. Platform API is an
  optional control plane and must not be required for auth, BigCommerce writes, billing enforcement,
  or duplication workflows.
- Platform API writes are queued in `PlatformSyncEvent` after local state changes and retried by
  `/api/internal/platform-sync`.
- CMS banner/promotion content is fetched by the app backend through `@arcane/content-client` when
  optional `CMS_URL` or `NEXT_PUBLIC_CMS_URL` is configured. `campaignKey` entries are rendered only
  after Platform API eligibility is known; public entries do not require Platform API.
- `Store.accessToken` is nullable so uninstall can revoke BC access without deleting the store row.
- `Plan` and `BillingChange` are retained after uninstall for billing continuity and reinstall
  reconciliation. All widget/content rows are cleaned up; billing history is kept.
- UI gating reads plan and billing state but does not replace server checks.
- `DuplicationLog` is an audit trail for user-visible history and operational debugging.
- `RestorePoint` is immutable once written; pruning happens only when newer points are added.
- Selective staging is primarily client state until publish time.
- `activatedChannelIds` is meaningful only for paid plans; free-plan enforcement uses
  `lockedChannelId` instead.

## Key Domain Types

- `PlanTier`: app-local compatibility alias for manifest plan keys; the current Duplicator catalog
  defines `free`, `starter`, `pro`, and `plus`
- `PlanInfo`: plan state returned to the UI
- `PlanFeatures`: limits and feature availability for a tier
- `BillingStatus`: `active | cancelled | past_due | trialing | suspended`
  - `trialing` counts as paid access for plan enforcement purposes.
  - `past_due` is treated as restricted access (same as expired).
  - `suspended` is treated as restricted access.
- `DuplicateRequest`: server contract for full copy, selective copy, cross-template copy,
  merge strategy, and optional SEO copy
- `CreateDuplicationLog`: normalized shape for duplication history writes
- `ItemSelection`: legacy selective-copy input for widgets or layouts
- `Region`, `WidgetNode`, `LayoutNode`: BigCommerce content tree structures used for snapshots and publishing
- `DraftRegion`, `DraftLayout`, `DraftWidget`: editor-only state used by the Pro draft workflows
