# Observability — Arcane & Pillar

All logging, error tracking, analytics, and usage telemetry is routed through internal abstractions.
No vendor SDK appears in app code directly. Vendors connect via config (drain URLs, env vars, dashboard settings).

---

## Tool Map

| Concern | Tool | Where configured |
|---|---|---|
| Structured logs | Pino via `@arcane/logger` | Railway log drain → Axiom |
| Error tracking | Sentry via `@arcane/error-reporter` | `SENTRY_DSN` env var per service |
| Website analytics | Cloudflare Web Analytics | `NEXT_PUBLIC_CF_BEACON_TOKEN` env var |
| App usage events | Own Postgres (`AppEvent` table) | App-specific DB |
| Usage summaries | Platform DB (`UsageSummary`) | Via Platform API `/internal/usage-summary` |
| Business metrics | Platform API `/internal/metrics` | Reads Platform DB |
| Uptime monitoring | BetterStack Uptime | Health endpoint URLs registered in BetterStack |
| Status page | BetterStack Status | Dashboard config + footer link |
| Alerting | Axiom monitors | Configured in Axiom after logs flow |

---

## Swapping Any Vendor

| Concern | Swap cost |
|---|---|
| Log transport (Axiom) | Change Railway log drain URL — zero code changes |
| Error tracking (Sentry) | Rewrite one entrypoint in `packages/error-reporter` |
| Website analytics | Swap one `<Script>` tag in `apps/website/app/layout.tsx` |
| App usage events | Data is yours — point any BI tool at the same Postgres table |
| Uptime monitoring | Change health check URLs in BetterStack (or any replacement tool) |
| Status page | Change one footer link |

---

## Packages

### `@arcane/logger`

Location: `packages/logger/`

Wraps Pino. Exports a `Logger` interface — callers never import Pino directly.

```ts
createLogger(service: string): Logger
shutdown(): Promise<void>   // call on SIGTERM
```

`Logger` methods: `debug(ctx, msg)`, `info(ctx, msg)`, `warn(ctx, msg)`, `error(ctx, msg)`, `child(ctx)`

`LOG_LEVEL` env var: `warn` in production, `info` in staging, `debug` locally.

Writes JSON to stdout. Railway captures stdout and forwards to the configured log drain.

### `@arcane/error-reporter`

Location: `packages/error-reporter/`

Wraps Sentry. Runtime-specific entrypoints prevent Node-only code reaching Cloudflare Worker bundles.

```
@arcane/error-reporter/node         → @sentry/node         (platform-api)
@arcane/error-reporter/next-server  → @sentry/nextjs       (duplicator, widgets, cms — server)
@arcane/error-reporter/next-client  → @sentry/nextjs       (duplicator, widgets — browser)
@arcane/error-reporter/cloudflare   → @sentry/cloudflare   (website Workers)
```

Each entrypoint exposes the same interface:
```ts
initErrorReporter(config: ErrorReporterConfig): void
captureError(err: unknown, ctx?: ErrorContext): void
captureMessage(msg: string, ctx?: ErrorContext): void
withErrorScope(ctx: ErrorContext, fn: () => void): void
shutdown(): Promise<void>
```

`AppError(code, message, context?)` — typed error class. Sets `error_code` Sentry tag.
Fingerprint override (groups issues by code) is applied only to a known `OPERATIONAL_CODES` set, not all errors.

---

## Correlation Fields

Every request carries a `requestId` (nanoid 12-char) that flows through:

| Where | How |
|---|---|
| HTTP header | `x-request-id` — read from incoming, forward to Platform API calls |
| Logger | `logger.child({ requestId, storeHash, appSlug })` |
| Sentry | `captureError(err, { requestId, storeHash, appSlug })` |
| AppEvent row | `requestId` field |

Add to logger context when available:
- `sentryTraceId` — links log lines to Sentry traces
- `sentryEventId` — direct lookup handle for a specific Sentry error event

**For Next.js apps:** use `withRequestContext(handler)` wrapper in `lib/request-context.ts`.
**For platform-api (Hono):** use `request-id` Hono middleware.

---

## Redaction Rules

The following fields are redacted at the `@arcane/logger` package level. Never log these in any context:

```
authorization, cookie, accessToken, accessTokenEncrypted, clientSecret,
jwt, DATABASE_URL, TOKEN_ENCRYPTION_KEY, password, secret, signature, bcSignedPayload
```

Sentry `beforeSend` additionally scrubs:
```
owner_email, store_url, auth/cookie/JWT headers, BC signed payloads,
checkout URLs/nonces, request body on /api/auth and /api/billing/* routes
```

Set `sendDefaultPii: false` in all Sentry configs.

---

## AuditEvent vs AppEvent

Do not log the same event to both tables.

| Table | DB | Owns |
|---|---|---|
| `AuditEvent` | Platform DB (via Platform API) | Platform lifecycle: install, uninstall, reinstall, billing change, token rotation |
| `AppEvent` | App-specific Postgres | Feature usage: page loads, duplication lifecycle, template actions, placement saves, billing checkout |

---

## AppEvent Schema

Added to both `apps/duplicator` and `apps/widgets` Prisma schemas.

```prisma
model AppEvent {
  id           String   @id @default(cuid())
  storeHash    String
  appSlug      String
  eventType    String
  eventVersion Int      @default(1)
  planTier     String?
  requestId    String?
  metadata     Json?
  occurredAt   DateTime @default(now())
  createdAt    DateTime @default(now())

  @@index([storeHash, occurredAt])
  @@index([eventType, occurredAt])
  @@index([requestId])
}
```

**Retention:** 90-day raw retention. Rollup job deletes rows older than 90 days. Rolled-up `UsageSummary` records are kept permanently.

**metadata rules:** validated per event type via Zod schema, max 2KB, must never contain tokens, JWTs, emails, raw HTML, or full API responses.

### Event Types

**duplicator:**
| Event | When recorded | metadata |
|---|---|---|
| `page.loaded` | Server-side in `GET /api/load` after successful auth | `{ planTier }` |
| `duplication.started` | Start of duplicate handler | `{ sourceEntity, destEntity, mode }` |
| `duplication.completed` | Successful duplication | `{ widgetsCopied, mode }` |
| `duplication.failed` | Error in duplicate handler | `{ errorCode }` |
| `billing.checkout` | Checkout URL generated | `{ targetTier, billingInterval }` |

**widgets:**
| Event | When recorded | metadata |
|---|---|---|
| `page.loaded` | Server-side in `GET /api/load` | `{ planTier }` |
| `template.enabled` | Template enabled for a channel | `{ templateSlug, channelId }` |
| `template.disabled` | Template disabled | `{ templateSlug, channelId }` |
| `placement.saved` | Widget placement saved | `{ pageTemplate, regionName }` |
| `billing.checkout` | Checkout URL generated | `{ targetTier, billingInterval }` |

---

## Usage Rollup

**Flow:**
```
AppEvent rows (app DB)
  → POST /api/internal/rollup   (cron, daily, protected by CRON_SECRET)
  → POST /internal/usage-summary on Platform API
  → Upsert UsageSummary in Platform DB
  → GET /internal/metrics reads UsageSummary
```

Apps never write to Platform DB directly — always via Platform API endpoint.

Rollup endpoint behaviour:
- Default: processes previous complete UTC day
- Accepts `?date=YYYY-MM-DD` for backfills
- Idempotent (safe to re-run)
- Deletes AppEvent rows older than 90 days as part of each run

---

## Environment Variables Per Service

### platform-api
```
LOG_LEVEL               # warn | info | debug
SENTRY_DSN
SENTRY_ENVIRONMENT
SENTRY_RELEASE          # inject git SHA at Railway deploy
SENTRY_AUTH_TOKEN       # source map upload
```

### duplicator / widgets
```
LOG_LEVEL
SENTRY_DSN
SENTRY_ENVIRONMENT
SENTRY_RELEASE
SENTRY_AUTH_TOKEN
CRON_SECRET             # protects /api/internal/rollup
PLATFORM_API_URL        # for usage-summary calls
PLATFORM_API_TOKEN
```

### website
```
NEXT_PUBLIC_CF_BEACON_TOKEN   # Cloudflare Web Analytics
SENTRY_DSN
SENTRY_ENVIRONMENT
SENTRY_RELEASE
SENTRY_AUTH_TOKEN
```

### cms
```
SENTRY_DSN
SENTRY_ENVIRONMENT
SENTRY_RELEASE
SENTRY_AUTH_TOKEN
```

---

## Health Endpoints

| Service | Lightweight (uptime monitors) | DB readiness (Railway) |
|---|---|---|
| platform-api | `GET /healthz` → `{ ok: true }` | — |
| duplicator | `GET /api/health` → `{ status: 'ok' }` | `GET /api/ready` → `{ status, db }` |
| widgets | `GET /api/health` → `{ status: 'ok' }` | `GET /api/ready` → `{ status, db }` |

`/api/health` — no DB, 200 always, used by BetterStack.
`/api/ready` — DB ping via Prisma, returns 503 if unreachable, used by Railway health checks.

---

## Alert Definitions

Configure in Axiom after logs are flowing.

| Alert | Signal | Window |
|---|---|---|
| 5xx spike | >2% error rate per service | 5 min |
| Auth/load callback failures | non-200 on `/api/auth`, `/api/load` | 5 min |
| Uninstall/webhook failures | non-200 on `/api/uninstall`, billing routes | 5 min |
| Billing checkout abandon | `billing.checkout` with no completion in 15 min | rolling |
| BC 401/403 spike | BigCommerce API returning 401/403 | 10 min |
| Duplication failure rate | `duplication.failed` > 5% of `duplication.started` | 15 min |
| Widget placement save failures | elevated 500s on placement routes | 5 min |
| Platform API service-auth failures | 401s on `/internal/*` | 5 min |
| DB readiness failure | `/api/ready` returning `db: error` | immediate |

---

## Railway SIGTERM

Both `packages/logger` and `packages/error-reporter` export a `shutdown()` function.
Call both on `SIGTERM` before `process.exit(0)`.

Set Railway drain timeout (Settings → Deploy → Drain Timeout) to give the process time to flush.
Start commands should invoke `node` directly so SIGTERM reaches the Node process (not wrapped via `pnpm start`).

---

## Metabase (deferred)

When business metrics need a visual dashboard, add Metabase as a Railway service connected to a Platform DB read replica.
This is an explicit approved exception to the "Platform API is the only gateway to Platform DB" rule — Metabase access is read-only reporting only.
Document the exception in `knowledge/decisions/` when implemented.
