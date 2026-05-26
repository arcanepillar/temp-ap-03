# ADR 0004 — Platform API

- Status: `accepted — initial scaffold implemented`
- Date: 2026-05-04
- Deciders: Harsimran

## Context

Arcane & Pillar now has multiple BigCommerce apps (`duplicator`, `widgets`) with repeated needs:
store identity, install lifecycle, subscription state, entitlement context, and future cross-app
promotion eligibility. Today each app stores its own isolated install and billing records. That is
fine for app-local behavior, but it leaves no durable platform-level view of a store across apps.

Use the Platform API name for both the implementation and public concept:

- App folder: `apps/platform-api`
- Package name: `@arcane/platform-api`
- Public concept name: Platform API

## Decision

Build a standalone Railway service using Hono, TypeScript, Prisma, Zod, and Railway Postgres.

The Platform API is the only approved gateway to the shared Platform DB. Embedded apps, the
website, scripts, and internal tools must not connect directly to the Platform DB.

## Ownership Boundaries

Platform DB owns cross-app metadata:

- Store identity: platform, store hash, canonical store URL/name, owner email when available
- App catalogue: Arcane app slug, BigCommerce app ID, status
- Install records: one row per store/app pair
- Encrypted BigCommerce app access tokens for install lifecycle recovery
- Shared subscription snapshots and billing event summaries
- Trial, waitlist, promotion, banner, and eligibility metadata that depends on store/app/subscription context
- Audit events for install, uninstall, billing sync, and internal mutations

App operational DBs continue to own app-specific data:

- Duplicator duplication jobs, restore data, page/widget copy history
- Widgets templates, placements, schemas, admin configuration
- App-specific logs and analytics
- App-specific feature settings that are not needed across apps

Runtime app behavior must not depend on Platform DB availability. Each embedded app stores the
complete operational state it needs locally and treats Platform API as an optional, eventually
consistent sync target. Apps must use an app-local outbox for retryable Platform API writes when
`PLATFORM_API_URL` and `PLATFORM_API_TOKEN` are configured.

## Schema Shape

Initial Platform DB tables:

- `platform_apps`
- `stores`
- `store_app_installs`
- `app_channels`
- `subscription_snapshots`
- `billing_events`
- `trial_records`
- `promotion_rules`
- `banner_rules`
- `usage_summaries`
- `audit_events`

Minimum uniqueness:

- `stores`: unique `(platform, store_hash)`
- `platform_apps`: unique `(slug)`, unique nullable `(bigcommerce_app_id)`
- `store_app_installs`: unique `(store_id, app_id)`
- `app_channels`: unique `(store_id, app_id, channel_id)`
- `subscription_snapshots`: unique `(store_id, app_id)`

Use `platform + store_hash + app_id + channel_id` as the default scoping model where channel data
exists.

## Auth Model

Use service tokens for app-to-Platform API calls first:

- Each BigCommerce app gets a `PLATFORM_API_TOKEN`.
- Platform API stores only a hash of allowed tokens.
- Requests include `Authorization: Bearer <PLATFORM_API_TOKEN>`.
- Requests also include app identity, either as `X-Arcane-App: duplicator` / `widgets` or encoded in the token subject.

Do not rely on browser cookies or client-side tokens for Platform API authorization. Embedded app
frontends should call their own app backend, and the app backend should call Platform API.

Future hardening can add signed request timestamps or internal JWTs. mTLS is not needed for the
first Railway deployment.

## Transport And Route Groups

Use REST with JSON, not GraphQL. The callers are internal apps with narrow workflows, and REST keeps
the first service easier to validate, test, and debug.

Initial route groups:

```txt
/healthz
/internal/*
/apps/*
/stores/*
/installs/*
/subscriptions/*
```

Minimum first endpoints:

```txt
GET  /healthz
GET  /stores/:storeHash
GET  /stores/:storeHash/subscription?app=duplicator
PUT  /installs/:appSlug/:storeHash
POST /installs/:appSlug/:storeHash/uninstall
PUT  /subscriptions/:appSlug/:storeHash
POST /billing-events
```

Public website-safe routes can be added later. Do not expose unauthenticated store or subscription
data.

## Registration Flow

BigCommerce apps should register with Platform API during install and update the record on app load.

Install behavior:

1. App verifies BigCommerce install/load payload server-side.
2. App stores local operational state as it does today.
3. App enqueues a local `PlatformSyncEvent` with store identity, encrypted token context, app
   status, scopes, and install timestamps.
4. The app-local sync worker calls `PUT /installs/:appSlug/:storeHash` through Platform API.
5. If Platform API is unavailable, app install still succeeds locally and the outbox retries later.

Load behavior:

- App updates `last_opened_at` and store metadata opportunistically.
- Failure to sync `last_opened_at` must not block app load.

Uninstall behavior:

- App marks its local store uninstalled as today.
- App enqueues a local uninstall sync event.
- The sync worker calls Platform API to mark `store_app_installs.status = uninstalled` and clear
  token availability as appropriate.

Subscription/trial behavior:

- App-local `Plan` remains the source of truth for entitlement.
- Billing return and webhook reconciliation enqueue subscription snapshots after local plan updates.
- Platform API snapshots are used for cross-app context, reporting, marketing, and promotion
  eligibility only.

Campaign/banner behavior:

- CMS owns the public banner and promotion copy exposed through `/app-content/:appSlug`.
- Platform API returns eligibility keys such as `cross_sell:widgets` from
  `GET /stores/:storeHash/context?currentApp=<appSlug>`.
- App backends combine CMS content with Platform API eligibility before returning renderable content
  to browser code.
- CMS entries without `campaignKey` are public app content and can render without Platform API.
- CMS entries with `campaignKey` must be hidden unless Platform eligibility is known and the key is
  present in `eligibleCampaignKeys`.

## Backfill

Add one script per existing app:

- `apps/duplicator/scripts/backfill-platform.ts`
- `apps/widgets/scripts/backfill-platform.ts`

Each script reads app-local install and billing records and upserts Platform API records through
authenticated HTTP calls. Do not connect scripts directly to Platform DB.

## Required Setup

Local:

- Create `apps/platform-api`.
- Create `packages/platform-db`.
- Add root scripts:
  - `dev:platform-api`
  - `build:platform-api`
  - `typecheck:platform-api` if per-app script naming is useful
- Add `.env.example` with all required env vars.
- Add focused tests for auth, install upsert, subscription upsert, and store lookup.

Infrastructure:

- Railway service for `apps/platform-api`.
- Railway Postgres database for shared Platform DB.
- `DATABASE_URL`
- `PLATFORM_API_TOKEN_HASHES` or equivalent token store
- `TOKEN_ENCRYPTION_KEY`
- `CORS_ALLOWED_ORIGINS`
- App-side `PLATFORM_API_URL`
- App-side `PLATFORM_API_TOKEN`

## Consequences

- Cross-app store and subscription context becomes queryable from one service.
- App installs no longer depend solely on app-local databases for platform-level recovery.
- BigCommerce apps keep working if Platform API is temporarily down, but install/load sync becomes
  eventually consistent.
- Platform API becomes a sensitive internal service because it can read shared install and billing
  state. Route authorization and audit logging are mandatory from day one.
- `@arcane/platform-client` should be created after the first service routes stabilize so apps do
  not hand-roll HTTP calls.

## Implementation Checklist

- [x] Create `apps/platform-api` Hono service skeleton.
- [x] Create `packages/platform-db` Prisma package.
- [x] Add Platform DB schema and generated client.
- [x] Add Platform API auth middleware.
- [x] Add install registration endpoints.
- [x] Add store lookup and subscription snapshot endpoints.
- [x] Add app-side Platform API client package.
- [x] Wire `duplicator` install/load/uninstall to Platform API.
- [x] Wire `widgets` install/load/uninstall to Platform API.
- [x] Add app-local Platform API outboxes for `duplicator` and `widgets`.
- [x] Add safe store context endpoint for cross-app eligibility keys.
- [x] Combine CMS app-content with Platform eligibility in app backends.
- [x] Add backfill scripts for existing app records.
- [ ] Deploy Railway service and database.
- [x] Update `knowledge/bootstrap/new-bigcommerce-app.md` with Platform API registration steps.

## Related

- `knowledge/packages/planned.md` — `@arcane/platform-db` and `@arcane/platform-client`
- `apps/duplicator/docs/monorepo-integration.md` — Priority 3 Platform API integration
- `apps/widgets/docs/monorepo-integration.md` — Priority 3 Platform API integration
- `knowledge/architecture.md` — Platform DB and Platform API sections
