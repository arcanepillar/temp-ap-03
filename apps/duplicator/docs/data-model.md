# Page Duplicator Data Model

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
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

## Key Domain Types

- `PlanTier`: `free | starter | pro | plus`
- `PlanInfo`: plan state returned to the UI
- `PlanFeatures`: limits and feature availability for a tier
- `BillingStatus`: `active | cancelled | past_due | trialing | suspended`
- `DuplicateRequest`: server contract for full copy, selective copy, cross-template copy,
  merge strategy, and optional SEO copy
- `CreateDuplicationLog`: normalized shape for duplication history writes
- `ItemSelection`: legacy selective-copy input for widgets or layouts
- `Region`, `WidgetNode`, `LayoutNode`: BigCommerce content tree structures used for snapshots and publishing
- `DraftRegion`, `DraftLayout`, `DraftWidget`: editor-only state used by the Pro draft workflows

## Data Ownership Notes

- `Plan` is the server-side source of truth for tier and channel access.
- `BillingChange` is the server-side source of truth for in-flight billing intent state.
- `Store.accessToken` is nullable so uninstall can revoke BC access without deleting the store row.
- UI gating reads plan and billing state but does not replace server checks.
- `DuplicationLog` is an audit trail for user-visible history and operational debugging.
- `RestorePoint` is immutable once written; pruning happens only when newer points are added.
- Selective staging is primarily client state until publish time.
- `activatedChannelIds` is meaningful only for paid plans; free-plan enforcement uses
  `lockedChannelId` instead.
