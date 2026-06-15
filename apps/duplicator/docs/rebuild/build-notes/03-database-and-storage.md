# 03. Database And Storage

## Goal

Define the app-local Postgres schema and R2 artifact model.

## Why This Exists

The app needs durable state for installs, access tokens, billing, jobs, audit, restore points,
events, and outbox delivery. R2 keeps large payloads out of Postgres while preserving metadata and
ownership in relational tables.

## Learn Before Coding

- Why app-specific data stays out of the Platform DB.
- Why access tokens are encrypted before storage.
- Why AppEvent and AuditEvent are separate concepts.
- Why snapshots may need R2 pointers instead of inline JSON.
- Why RTO/RPO, restore drills, and provider access rules need to be documented before launch.

## Models

Core:

```txt
User
OAuthState
Store
StoreUser
Plan
BillingChange
DuplicationLog
RestorePoint
AppEvent
PlatformSyncEvent
AuditEvent
Job
JobStep
NotificationAttempt
Artifact
WebhookRegistration
WebhookDelivery
WebhookReplay
IdempotencyKey
```

Minimum fields to design before migration:

| Model | Required purpose and fields |
| --- | --- |
| `User` | BigCommerce user identity, email/name when available, created/updated timestamps. |
| `OAuthState` | Install CSRF/replay protection, hashed nonce/state, store/user hint when known, expiry, consumed timestamp, request ID. |
| `Store` | `storeHash`, BigCommerce store metadata, install state, encrypted access token reference or token fields, uninstall timestamp, last load timestamp. |
| `StoreUser` | Store/user membership, BigCommerce user ID, role/owner flag when available, removed timestamp, session version. |
| `Plan` | Current tier, billing status, BigCommerce subscription IDs, product level, covered channel IDs, free locked channel ID, free duplicate count, current period dates. |
| `BillingChange` | Pending checkout, scheduled downgrade, channel change, cancellation, checkout URL/nonce metadata, status, target tier/channel count, effective date, attempts. |
| `DuplicationLog` | Source/destination template/entity labels, channel ID, mode, widget counts, status, warnings, error code/message, request ID, actor, restore point reference. |
| `RestorePoint` | Store/channel/template/entity identity, destination labels, inline regions JSON or `artifactId`, payload byte size, retention key, created by duplication/import/manual action. |
| `AppEvent` | Product analytics/support events with event name, store/user/channel, request ID, job ID, feature key, sanitized metadata, created timestamp. |
| `PlatformSyncEvent` | Outbox event type, payload metadata, status, attempts, next attempt, dead-letter reason, request ID. |
| `AuditEvent` | Admin/support/internal mutations with actor, target, action, outcome, request ID, sanitized metadata. |
| `Job` | Kind, status, store/channel, request ID, actor, idempotency key, progress counters, lease fields, cancellation fields. |
| `JobStep` | Job ID, step kind, destination identifiers, status, attempts, lease fields, idempotency key, result/error metadata. |
| `NotificationAttempt` | Notification type, provider, target store, status, attempts, request ID, reason code, redacted provider response. |
| `Artifact` | R2 object key, owner store, content type, byte size, checksum, purpose, retention/expiry, created by request ID. |
| `WebhookRegistration` | Manifest-declared BigCommerce webhook registration by store/scope/destination, provider webhook ID, status, last verification, last error. |
| `WebhookDelivery` | Verified webhook delivery ledger, scope, event/resource IDs, payload hash, status, attempts, request ID, processed timestamp, support-safe metadata. |
| `WebhookReplay` | Audited admin replay request for a delivery, actor, reason, request ID, status, created timestamp. |
| `IdempotencyKey` | Recommended for duplicate/import/job writes; stores request hash, response snapshot, status, expiry. |

## Tenant Isolation Rules

Every tenant-owned table must be scoped by `storeHash` or a store foreign key. Route handlers should
not pass raw IDs directly into tenant-owned repository methods.

Required repository contract:

```ts
type TenantScope = {
  appSlug: string
  storeHash: string
  actorUserId?: string
  requestId: string
}
```

Rules:

- Every tenant-owned repository method accepts `TenantScope`.
- No bare `findById(id)` for tenant-owned rows. Use `findById(scope, id)` or a more specific
  scoped method.
- Composite unique indexes include tenant scope where duplicate IDs can exist across stores.
- Cross-store admin diagnostics must use explicit internal auth and write audit events.
- R2 object keys include app slug and store hash, for example
  `duplicator/store/<storeHash>/restore/<restorePointId>.json`.
- `validate:app` should flag tenant-owned tables or repositories that lack scoping tests.

## Retention Defaults

Set explicit defaults before launch. Adjust them later with product and legal review, but do not
leave retention undefined.

| Data | Initial retention |
| --- | --- |
| `OAuthState` | 15 minutes after creation, delete consumed/expired rows within 24 hours. |
| App bearer sessions | Short TTL, normally 15-30 minutes, refreshed through valid load/session flow. |
| `IdempotencyKey` | 24 hours for user writes, 7 days for job/import writes. |
| `DuplicationLog` | 400 days unless merchant export/delete policy requires otherwise. |
| `RestorePoint` metadata | 90 days default, plan-specific extension allowed. |
| R2 restore artifacts | Match restore-point retention plus a short cleanup grace period. |
| Layout export artifacts | 30 days unless explicitly saved to a merchant library. |
| Job artifacts/debug bundles | 30 days. |
| `Job`/`JobStep` rows | 180 days for completed jobs, 400 days for failed/dead-lettered jobs. |
| `AppEvent` | 400 days, metadata redacted and schema-limited. |
| `AuditEvent` | 2 years for admin/support actions. |
| `PlatformSyncEvent` | 90 days after success, 400 days for dead-lettered rows. |
| `NotificationAttempt` | 90 days with redacted provider response. |
| `WebhookDelivery` | 90 days after success, 400 days for failed/dead-lettered deliveries. |
| `WebhookReplay` | 2 years as support/admin audit history. |

## Backup And Provider Requirements

- Define launch RTO and RPO before production.
- Enable Railway Postgres backups for initial launch.
- Document Neon PITR/branching expectations before any app migrates to Neon.
- Test Drizzle migrations against a restored backup before launch.
- Verify encrypted BigCommerce tokens can decrypt after restore.
- Document how R2 artifacts are reconciled when Postgres is restored to an earlier point in time.
- Keep runtime DB access through Hyperdrive; direct Railway/Neon URLs are for migrations, backup,
  restore, and admin scripts only.
- Provider dashboards, database roles, R2 buckets, Hyperdrive bindings, and backup access follow
  least privilege.
- Database and provider access logs are reviewed during security/readiness review where available.

## Files To Create

```txt
apps/duplicator/src/db/schema.ts
apps/duplicator/drizzle/
apps/duplicator/lib/db-runtime.ts
apps/duplicator/lib/repositories/
apps/duplicator/lib/storage.ts
apps/duplicator/lib/encryption.ts
```

## Implementation Steps

1. Port current schema as a reference, not a blind copy.
2. Add `OAuthState` before OAuth install routes are implemented.
3. Add request ID fields to event/audit/job/outbox/webhook rows.
4. Add dead-letter fields to outbox and webhook deliveries.
5. Add job leases and attempt counters.
6. Add artifact metadata table for R2 objects.
7. Add webhook registration, delivery, and replay tables if any webhook is declared in the app
   manifest.
8. Add indexes by `storeHash`, `requestId`, `jobId`, `status`, event scope, and timestamps.
9. Add encryption helper for BigCommerce access tokens.
10. Add repository functions that hide raw DB client details from handlers and require
   `TenantScope` for tenant-owned rows.
11. Add model-level retention rules for restore points, artifacts, idempotency keys, events,
   webhooks, jobs, OAuth state, and notification attempts.
12. Add seed/dev fixtures for Free, Starter, Pro, Plus, pending checkout, scheduled downgrade,
   failed outbox, and multi-page job states.

## Acceptance Criteria

- Drizzle schema and generated SQL migrations validate.
- Migration applies to Railway Postgres.
- Runtime query layer can read/write through Worker-compatible DB adapter.
- R2 artifact ownership checks are enforced through Postgres metadata.
- Tenant-owned repositories cannot read or mutate rows without `TenantScope`.
- OAuth state rows are single-use, expire quickly, and are tested for replay.
- Webhook tables support idempotency, retry, dead-letter, and audited replay when webhooks are
  declared.
- All product workflows can be represented without adding emergency columns during feature work.
- Support/admin screens can query by store hash, request ID, job ID, billing status, and event type.
- Backup/restore evidence is linked from `docs/readiness/disaster-recovery.md`.
- RTO/RPO, Railway-to-Neon migration, and R2 reconciliation are documented before launch.

## Verification

```bash
pnpm --filter duplicator drizzle-kit check
DATABASE_URL=<railway-url> pnpm --filter duplicator drizzle-kit migrate
pnpm --filter duplicator test -- db
pnpm --filter duplicator test -- tenant-isolation
```

## Codex Review Questions

- Which tables are operational state versus product state?
- Which fields must be indexed for support/debugging?
- What happens if R2 has an object but Postgres metadata was restored to an earlier point?
- Why should route handlers not write raw SQL directly?
