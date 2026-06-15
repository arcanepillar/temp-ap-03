# App Lifecycle Platform Rebuild Plan

- Scope: `workspace-shared`
- Status: `proposed`
- Last reviewed: `2026-06-14`
- Canonical sources: `src/server/app.ts`, `src/server/*-routes.ts`, `lib/events.ts`, `lib/platform-sync.ts`, `lib/logger.ts`, `lib/services/billing/**`, `src/db/schema.ts`, `drizzle/**`, `packages/logger`, `packages/error-reporter`, `packages/platform-client`, `packages/notifications`

## Purpose

This document defines the general app lifecycle foundation that Duplicator should prove before the
next embedded BigCommerce app is built. It combines the rebuild plan, the operational gaps found in
the current app, and additional engineering recommendations for logging, diagnostics,
notifications, event tracking, admin repair, background jobs, and contract tests.

For the production rollout layer that sits on top of these lifecycle capabilities, including
feature flags, migrations, incident runbooks, backup/restore, key rotation, webhook replay, browser
QA, privacy classification, and release gates, see
[production-readiness-and-rollout.md](./production-readiness-and-rollout.md).

The target is not only a better Duplicator app. The target is a reusable app platform where every
new BigCommerce app receives the same lifecycle behavior by default:

- traceable requests
- consistent auth and route protection
- server-side entitlement enforcement
- actionable logs and errors
- support-safe admin diagnostics
- retryable external sync
- auditable repair actions
- reliable long-running jobs
- repeatable tests and generated docs

## Build Order

Use this order unless production incidents force a narrower fix. The first three items should land
before new product features because they change how every route is operated and debugged.

| Order | Capability | Why it comes here |
| --- | --- | --- |
| 1 | Request ID middleware | Every later system needs traceability. |
| 2 | Structured request logging | Makes support cases and regressions visible immediately. |
| 3 | Sentry context enrichment | Turns errors into searchable operational signals. |
| 4 | App-local `protectedAction()` guard | Centralizes route enforcement before more features drift. |
| 5 | Cookieless-primary auth | Removes embedded cookie dependency with request tracing already in place. |
| 6 | Admin and repair diagnostics | Gives support tools for billing, install, session, and outbox problems. |
| 7 | PlatformSync dead-letter and dashboard | Prevents silent Platform API drift. |
| 8 | Billing pending-checkout UX and timeline | Removes invisible merchant-blocking billing states. |
| 9 | AppEvent expansion and actor fields | Completes support, analytics, and rollup data. |
| 10 | Notification lifecycle fixes | Fixes merchant communication gaps after state tracking is reliable. |
| 11 | Monitoring signals and log drain | Converts structured data into alerts and dashboards. |
| 12 | HTTP route contract tests | Pins external route behavior before larger rewrites. |
| 13 | Job system | Makes bulk workflows reliable after observability and guards exist. |
| 14 | App generator, validation, and generated docs | Scales the proven lifecycle system to future apps. |

## 1. Request ID Middleware

Current state:

- `AppEvent.requestId` exists in the Drizzle schema.
- `recordEvent()` accepts an optional `requestId`.
- No Hono middleware currently creates, stores, returns, or propagates a request ID.

Required behavior:

- Register Hono middleware at the top of `createApp()` before route groups.
- Read incoming `x-request-id` from Railway, BigCommerce, a browser fetch wrapper, or tests.
- Generate a new ID when absent.
- Store the request ID in Hono context variables so route handlers and guards can access it.
- Return the request ID in every response header.
- Attach it to logger context for request-scoped logs.
- Attach it to Sentry scope and breadcrumbs.
- Pass it into `recordEvent()` and admin/audit event writers.
- Forward it to Platform API calls.
- Forward it to BigCommerce REST and GraphQL calls where the transport supports custom headers.
- Preserve it through internal cron routes, admin repair routes, and background job execution.

Suggested context contract:

```ts
type RequestContext = {
  requestId: string
  startedAt: number
  storeHash?: string
  userId?: string
  operation?: string
}
```

Implementation notes:

- Prefer a compact sortable ID such as `cuid()` or `crypto.randomUUID()`.
- Never trust a client-provided request ID for authorization. It is only correlation metadata.
- If a request fans out to multiple BigCommerce calls, reuse the same request ID and add operation
  names per outbound call.
- If a background job step is triggered from an earlier request, store the original request ID on
  the `Job` row and create a child/attempt request ID for the worker execution if useful.

Validation:

- API response includes `x-request-id`.
- Logs emitted inside one request include the same ID.
- AppEvent rows written by that request include the same ID.
- Platform sync payloads include the same ID when the source request has one.
- BigCommerce transport tests verify outbound headers include the ID.

## 2. Structured Request Logging

Current state:

- `@arcane/logger` wraps Pino.
- Duplicator exposes `lib/logger.ts`.
- Logging exists in some services, but request-in/request-out logging is not consistent.

Required behavior:

- Log request start with method, path, request ID, and known operation.
- Log request completion with status code and duration.
- Use `info` for successful responses.
- Use `warn` for 4xx responses.
- Use `error` for 5xx responses.
- Attach `storeHash` after session resolution.
- Attach `userId` after session resolution when safe.
- Add operation names for route handlers and BigCommerce API areas.
- Keep normal logs concise and add debug-level detail only for difficult workflows.

Recommended log fields:

| Field | Notes |
| --- | --- |
| `appSlug` | Always `duplicator` for this app. |
| `requestId` | Required after middleware lands. |
| `method` | HTTP method. |
| `path` | Route path without secrets. |
| `statusCode` | Response code. |
| `durationMs` | Whole request duration. |
| `storeHash` | Safe tenant identifier. |
| `userId` | BigCommerce user ID, not email. |
| `operation` | Example: `billing.checkout.classify`. |
| `bcApiArea` | Example: `pages`, `regions`, `widgets`, `billing`. |
| `channelId` | Include when relevant. |
| `planTier` | Include when relevant. |
| `billingStatus` | Include when relevant. |

Debug-level workflow logs:

- billing checkout classification: requested plan, current tier, target tier, kind, and reason
- webhook reconciliation: matched pending change, selected subscription, product-level mapping
- duplicate publish phases: source snapshot, validation, restore-point capture, publish, SEO copy
- Platform sync delivery: event type, attempt count, result, next attempt
- job execution: picked step, attempt number, terminal state, retry reason

Redaction rules:

- Never log BigCommerce access tokens.
- Never log session cookies or bearer session tokens.
- Never log `signed_payload_jwt`.
- Never log checkout nonces or hosted checkout URLs.
- Never log full widget payloads.
- Avoid email addresses in logs; prefer user ID and store hash.

## 3. Sentry Context Enrichment

Current state:

- Sentry is initialized when `SENTRY_DSN` is configured.
- `sendDefaultPii` is false.
- Some errors are captured with operation/app context.
- Route, plan, billing, and BigCommerce API tags are not consistently attached.

Required tags:

```txt
app_slug
route
operation
request_id
store_hash
user_id
plan_tier
billing_status
bc_api_area
job_id
job_step_id
```

Required behavior:

- Initialize Sentry once at server startup.
- Scope each request with route, operation, request ID, and store context as it becomes available.
- Add breadcrumbs for major phases of billing, duplication, Platform sync, and job execution.
- Scrub auth headers, cookies, bearer tokens, signed payloads, checkout nonces, emails, and request
  bodies for auth/billing/uninstall routes.
- Add release and environment tags from env vars.
- Upload client and server source maps if the deployment and Sentry project support it.

Why this matters:

- A generic duplication error is noisy.
- A duplication error tagged with `plan_tier=free`, `bc_api_area=regions`, and `request_id=...`
  becomes searchable and actionable.

## 4. `protectedAction()` Route Guard

Current state:

- Route files repeat session resolution, plan lookup, entitlement checks, response formatting, and
  event logging.
- Drift risk increases with each new feature route.

Short-term target:

- Build an app-local `protectedAction()` Hono wrapper in Duplicator.

Long-term target:

- Move the stable wrapper into `@arcane/bigcommerce-app-kit`.

Required responsibilities:

- Resolve session from bearer token. Allow direct BigCommerce signed launch fallback only on
  launch/bootstrap routes, not on protected product APIs.
- Verify `StoreUser` membership.
- Load and decrypt the BigCommerce access token only on the server.
- Attach `storeHash`, `userId`, plan tier, and billing status to request context.
- Enforce feature entitlement.
- Enforce channel entitlement.
- Enforce quota and billing-action restrictions.
- Propagate request ID.
- Normalize JSON success and error responses.
- Write AppEvent/audit rows when configured.
- Add support-safe diagnostics for admin tools.
- Capture and tag Sentry errors.

Example shape:

```ts
app.post(
  "/api/layouts/import",
  protectedAction({
    feature: "layouts",
    channelParam: "destinationChannelId",
    event: "layout.imported",
    operation: "layout.import",
    handler: importLayoutHandler,
  }),
)
```

Guard result shape:

```ts
type ProtectedActionContext = {
  requestId: string
  storeHash: string
  userId: string
  accessToken: string
  plan: PlanSnapshot
  entitlements: EntitlementDecision[]
  logger: RequestLogger
}
```

Do not put product behavior inside the guard. The guard owns platform enforcement; handlers own the
feature workflow.

## 5. Cookieless-Only Auth

Current state:

- Current session flow is CHIPS-aware but cookie-first.
- `signed_payload_jwt` fallback exists.
- Browser cookie behavior can still fail silently in Safari and privacy-hardened browsers.

Required behavior:

- `/api/load` verifies BigCommerce signed payload server-side.
- Server issues short-lived app session JWT containing only store/user identity.
- Client stores the app session in memory or sessionStorage.
- Client fetch/SWR helpers send `Authorization: Bearer <app-session-jwt>`.
- Server verifies bearer token and `StoreUser` membership on every protected route.
- Do not implement production cookie fallback for the initial app.
- Logout clears the client-held bearer token.
- Metrics track no-cookie launch success and bearer-auth request counts.

Bootstrap options:

- URL fragment: easiest for SPA, but Hono cannot see the fragment. The HTML gate must serve the SPA
  without requiring a cookie first.
- Bootstrap HTML: avoids token in URL history but requires careful escaping and CSP handling.

Validation:

- Valid bearer token with no cookie succeeds.
- Expired bearer token fails.
- Valid token with removed `StoreUser` fails.
- Required flows work with no cookie present.
- Cookie-only requests to protected APIs fail.
- No-cookie browser launch succeeds.
- Logout clears client token and subsequent API calls fail.

## 6. Admin And Repair Panel

Current state:

- Internal cron routes exist under `/api/internal/*`.
- There are no support/admin diagnostic or repair routes.

Target:

- Add protected `/api/admin/*` diagnostic and repair routes.
- Later add an internal admin UI using the same route modules.

Protection options:

- `ADMIN_API_TOKEN`
- `CRON_SECRET` for server-to-server repair routes
- explicit store allowlist env var for local or emergency support
- future platform-admin service identity

Do not expose admin routes to merchant users. These routes are for Arcane support/operators only.

Base modules:

| Module | Route examples | Purpose |
| --- | --- | --- |
| Install diagnostics | `GET /api/admin/store/:hash` | Store, plan, install status, users, last load, uninstall state. |
| Session diagnostics | `GET /api/admin/store/:hash/session` | StoreUser rows, token presence, session version, recent auth failures. |
| Billing repair | `POST /api/admin/store/:hash/resync-subscription` | Fetch live BigCommerce subscription and reconcile local `Plan`. |
| Billing repair | `POST /api/admin/store/:hash/clear-pending-checkout` | Abandon stale `BillingChange` safely. |
| Billing diagnostics | `GET /api/admin/store/:hash/billing` | Current plan, pending change, subscription IDs, product levels. |
| Outbox inspector | `GET /api/admin/platform-sync/failed` | Failed/dead-letter counts and sanitized payload metadata. |
| Outbox repair | `POST /api/admin/platform-sync/replay` | Retry failed events within a batch limit. |
| AppEvent viewer | `GET /api/admin/store/:hash/events` | Recent events, paginated and redacted. |
| Notification retry | `POST /api/admin/store/:hash/notifications/:id/retry` | Retry safe failed notification types. |
| Job inspector | `GET /api/admin/jobs/:id` | Job, steps, attempts, failures, progress. |
| Store resync | `POST /api/admin/store/:hash/resync` | Refresh channels, plan, and platform snapshots. |

Repair action rules:

- Always require internal auth.
- Always write an audit event with actor, action, request ID, target, result, and redacted metadata.
- Return before/after state when safe.
- Never return raw access tokens.
- Never return signed payloads, bearer tokens, cookies, or checkout nonces.
- Make destructive or irreversible repairs explicit and narrow.

## 7. Audit Events

Current state:

- `AppEvent` exists for usage events.
- There is no separate app-local repair audit model.

Recommended approach:

- Use `AppEvent` for product and lifecycle analytics.
- Add `AuditEvent` for admin/support actions if the existing app DB does not already have one.
- If a separate model is deferred, use `AppEvent` event types prefixed with `admin.*` and a strict
  metadata schema.

Required audit fields:

```txt
actorType
actorId
storeHash
requestId
action
targetType
targetId
status
reason
beforeSummary
afterSummary
metadata
createdAt
```

Actor types:

- `merchant`
- `admin`
- `system`
- `cron`
- `job`

Audit events must be immutable. If a repair is corrected later, write a new audit event.

## 8. PlatformSync Dead-Letter And Dashboard

Current state:

- `PlatformSyncEvent` has attempts and exponential backoff.
- There is no max-attempt terminal state.
- There is no admin dashboard for stuck events.

Required model behavior:

- Add `dead_lettered` as a terminal status.
- Move an event to `dead_lettered` after a bounded attempt count, such as 10 attempts.
- Make max attempts configurable only if there is a clear operational need.
- Keep the last sanitized error.
- Record `deadLetteredAt` if a schema change is acceptable.
- Exclude dead-lettered events from normal retry batches.
- Allow explicit admin replay.

Diagnostics should expose:

- pending count
- failed count
- processing stale count
- delivered count for recent window
- dead-lettered count
- oldest pending age
- oldest failed age
- event types with the most failures
- sanitized last error samples

Important boundary:

- Do not make `/api/health` fail because Platform sync is delayed.
- Put outbox lag in admin diagnostics, alerts, or readiness details.

## 9. Expanded AppEvent Tracking

Current state:

- Existing event types: `page.loaded`, `duplication.started`, `duplication.completed`,
  `duplication.failed`, and `billing.checkout`.
- `requestId` exists.
- `userId` does not exist as a first-class event field.

Recommended event additions:

| Event | Suggested metadata |
| --- | --- |
| `layout.exported` | `templateFile`, `widgetCount`, `channelId` |
| `layout.imported` | `templateFile`, `widgetCount`, `channelId`, `mappedTemplates` |
| `restore.applied` | `restorePointId`, `templateFile`, `channelId`, `widgetCount` |
| `editor.saved` | `templateFile`, `channelId`, `regionsUpdated` |
| `rearrange.saved` | `templateFile`, `channelId`, `regionsUpdated` |
| `multipage.started` | `pageCount`, `channelId`, `jobId` |
| `multipage.completed` | `pageCount`, `successCount`, `failCount`, `channelId`, `jobId` |
| `billing.cancelled` | `fromTier`, `billingStatus`, `effectiveAt` |
| `billing.scheduled_change` | `fromTier`, `targetTier`, `effectiveAt`, `changeKind` |
| `billing.pending_checkout_cleared` | `changeId`, `ageSeconds`, `actorType` |
| `admin.repair` | `action`, `target`, `actor`, `outcome` |
| `notification.sent` | `notificationType`, `provider`, `storeHash` |
| `notification.failed` | `notificationType`, `provider`, `reasonCode` |
| `job.started` | `jobId`, `jobKind`, `totalSteps` |
| `job.completed` | `jobId`, `jobKind`, `successCount`, `failCount` |
| `job.failed` | `jobId`, `jobKind`, `reasonCode` |

Schema recommendations:

- Add `userId` to `AppEvent` if the app needs actor-level support and analytics.
- Keep email out of event rows.
- Keep metadata under a strict max byte limit.
- Validate metadata with Zod per event type.
- Version event metadata with `eventVersion` when shapes change.

## 10. Billing Lifecycle Timeline

Current state:

- `BillingChange` records intent and state.
- Merchant-facing billing timeline is not first-class.

Target:

- Make billing state explainable to merchants and support.
- Timeline entries can be derived from `BillingChange`, `Plan`, `AppEvent`, and billing webhooks at
  first. Add a dedicated `BillingTimelineEvent` later if derived state becomes too complex.

Timeline entries:

- checkout started
- checkout continued
- checkout abandoned
- checkout cleared
- checkout returned
- webhook received
- plan changed
- scheduled downgrade created
- scheduled channel reduction created
- scheduled change cancelled
- scheduled change applied
- subscription cancelled
- payment failed
- subscription resynced by admin
- stale pending checkout repaired

UX requirements:

- Billing page shows pending checkout age.
- Billing page offers continue checkout when a checkout URL is still valid.
- Billing page offers clear checkout for stale/abandoned checkouts.
- Billing page explains why new billing changes are blocked.
- Admin diagnostics show raw state transitions and sanitized webhook metadata.

## 11. Notification Lifecycle

Current state:

- Welcome email on install.
- Goodbye email on uninstall.
- Billing lifecycle notifications for some transitions.
- Trial reminder cron exists.
- Reinstall detection is known to be imprecise.

Required fixes:

- Detect reinstall before overwriting local install state.
- Send a welcome-back variant when `Store.uninstalledAt` was previously set.
- Do not treat every reinstall as a first install in CRM.
- Update Brevo contact/list state to active on reinstall.
- Keep all notification sends best-effort.

Additional notifications:

- scheduled downgrade created
- scheduled change cancelled
- downgrade completed
- quota reached for free plan
- checkout abandoned after threshold
- payment failed
- trial ending reminder
- cancellation scheduled
- cancellation completed
- job failed where merchant action is needed

Notification audit:

- Record provider, notification type, target store, status, request ID, and reason code.
- Do not log or expose full email addresses in diagnostics unless there is an explicit support need.
- Add retry support only for idempotent notification types.

## 12. Monitoring Signals And Log Drain

Current state:

- Pino JSON logs go to stdout.
- Sentry captures errors.
- AppEvent rollups exist.
- Alert signals are not yet formalized.

Recommended signals:

| Signal | Source | Alert condition |
| --- | --- | --- |
| Duplication failure rate | AppEvent success/failure counts | Greater than 5% over 1 hour. |
| Billing checkout abandonment | `BillingChange.status = abandoned` | More than 3 in 1 hour. |
| Platform sync dead letters | `PlatformSyncEvent.status = dead_lettered` | Greater than 0 in production. |
| `/api/ready` failures | readiness monitor | Any repeated failure in production. |
| Duplicate route 5xx rate | request logs | Greater than 1% over 15 minutes. |
| Auth/load 5xx rate | request logs | Any spike after deploy. |
| Trial reminder cron freshness | internal cron log | No run in 25 hours. |
| Platform sync freshness | outbox diagnostics | Oldest pending age exceeds threshold. |
| Job failure rate | job rows and events | Any high-value job failed without retry success. |
| Notification failure rate | notification audit/events | Provider failure spike. |

Tooling options:

- Railway log drain to Axiom, Papertrail, Datadog, or another log backend.
- Sentry alerts for tagged error groups.
- Platform API rollups for cross-app reporting.
- Slack or email alerts for dead letters and billing failure spikes.

The specific vendor is less important than stable structured fields and clear alert thresholds.

## 13. Job System

Current state:

- Multi-page copy loops in the browser and calls duplicate sequentially.
- Closing the browser loses progress.
- Partial failures have limited server visibility.

Target:

- Add app-local `Job` and `JobStep` primitives.
- Use them for multi-page copy first.
- Reuse them for bulk restore, large layout imports, scheduled duplication, and future batch
  workflows.

Suggested models:

```txt
Job
  id
  storeHash
  userId
  kind
  status
  progressJson
  totalSteps
  completedSteps
  failedSteps
  idempotencyKey
  requestId
  createdAt
  updatedAt
  completedAt
  cancelledAt

JobStep
  id
  jobId
  stepIndex
  inputJson
  status
  attempts
  lastError
  startedAt
  completedAt
  updatedAt
```

Job statuses:

- `pending`
- `running`
- `completed`
- `failed`
- `cancelled`

Step statuses:

- `pending`
- `running`
- `completed`
- `failed`
- `skipped`
- `cancelled`

Routes:

- `POST /api/jobs`: create job and steps using `kind`, for example `multipage.copy`.
- `GET /api/jobs/:id`: poll status and progress.
- `POST /api/jobs/:id/cancel`: request cancellation.
- `POST /api/internal/jobs/run`: process pending steps with `CRON_SECRET`.
- `GET /api/admin/jobs/:id`: inspect job and step metadata.
- `POST /api/admin/jobs/:id/retry`: retry failed steps when safe.

Do not add workflow-specific job creation routes for the initial build. Product workflows should
register job handlers by `kind` so the shared runtime, validation, admin tools, and client fetchers
stay reusable across apps.

Execution rules:

- Steps should be idempotent where possible.
- Completed steps are no-ops on replay.
- Worker route should use bounded batches.
- Worker route should respect BigCommerce rate limits.
- Job and step failures should write AppEvent/audit records.
- UI should show persisted progress and allow refresh without losing state.

## 14. BigCommerce Action Layer

Current state:

- Some BigCommerce behavior is implemented in app-local services and route files.
- Shared packages exist for auth and billing, but the client/content/action layering is still
  incomplete.

Target packages:

- `@arcane/bigcommerce-client`
- `@arcane/bigcommerce-content`
- `@arcane/bigcommerce-actions`
- `@arcane/bigcommerce-test-kit`

Required capabilities:

- authenticated REST/GraphQL transport
- request ID propagation
- timeout policy
- retries and rate-limit handling
- typed redacted errors
- channel normalization
- entity/page/widget/template normalization
- safe mutation helpers
- restore-point capture helpers
- billing action helpers
- lifecycle repair/resync actions

All BigCommerce access tokens remain server-side and encrypted at rest.

## 15. Entitlement Engine

Current state:

- Plan and channel checks exist in app-local services.
- Decision shapes are not yet standardized across server, UI, logs, and support diagnostics.

Target:

- Add shared entitlement decision helpers with app-specific catalog injection.

Decision shape:

```ts
type EntitlementDecision = {
  allowed: boolean
  reason:
    | "allowed"
    | "requires_plan"
    | "channel_not_allowed"
    | "quota_exceeded"
    | "billing_status_blocked"
    | "pending_checkout"
    | "unknown_product_level"
  requiredPlan?: "starter" | "pro" | "plus"
  upgradeAction?: "checkout" | "contact_support" | "none"
  messageKey: string
}
```

Use the same decision in:

- server route guards
- UI disabled states
- upgrade prompts
- billing checkout prompts
- structured logs
- AppEvent metadata
- admin diagnostics
- support explanations

Fail closed for unknown product levels, invalid billing status, or unmapped entitlements.

## 16. Feature Registry

Current state:

- Feature route, nav, entitlement, event, doc, and test metadata is distributed across files.

Target:

- Each feature registers an operational contract.

Feature fields:

- `key`
- `route`
- `label`
- `navGroup`
- `requiredPlan`
- `requiresChannel`
- `requiredEntitlements`
- `apiRoutes`
- `events`
- `docs`
- `adminDiagnostics`
- `tests`

Use the registry to generate:

- navigation
- route gates
- entitlement tests
- route docs
- event coverage checks
- support diagnostics
- app validation rules

## 17. Typed Env Contracts

Current state:

- Env docs, `.env.example`, runtime checks, Cloudflare Worker variables/bindings, Hyperdrive/R2
  setup, migration database URLs, and redaction lists can drift.

Target:

- Add `@arcane/env` or equivalent app-kit env helpers.

Generated outputs:

- `.env.example`
- runtime validation
- docs table
- Cloudflare Worker variable and binding checklist
- Hyperdrive and R2 binding checklist
- Railway/Neon direct migration database URL checklist
- preflight check output
- redaction metadata for logger and Sentry

Required env groups:

- BigCommerce OAuth
- session and token encryption
- database
- billing
- embed/security
- Platform API
- CMS content
- notifications
- observability
- internal admin/cron

## 18. Health, Readiness, And Diagnostics Split

Current state:

- `/api/health` and `/api/ready` exist.

Rules:

- `/api/health`: process alive only. No DB, Platform API, CMS, notification, or outbox dependency.
- `/api/ready`: deploy readiness. DB check is required; additional required dependency checks can
  be added carefully.
- Admin diagnostics: optional dependency status, outbox lag, notification failures, billing drift,
  job failures, and repair tools.

Do not make health fail because an optional downstream system is unavailable. Health is for uptime;
diagnostics is for degraded behavior.

## 19. HTTP Route Contract Tests

Current state:

- Service-layer tests exist.
- Route response shapes are not pinned thoroughly.

Minimum contract tests:

| Route | Contract to pin |
| --- | --- |
| `GET /api/plan` | tier, billing status, quota, channels, entitlement snapshot. |
| `GET /api/billing/status` | plan, pending change, pricing snapshot. |
| `POST /api/bc/duplicate` | success shape and typed 4xx error shape. |
| `POST /api/layouts/import` | validation errors return structured 4xx, not 500. |
| `GET /api/history` | paginated duplication log rows. |
| `POST /api/billing/webhook` | valid JWT succeeds, invalid signature fails. |
| `GET /api/session-info` | store hash shape and auth failure shape. |
| `POST /api/logout` | trusted origin required and session cleared. |
| `POST /api/internal/platform-sync` | `CRON_SECRET` required when configured. |
| `GET /api/admin/store/:hash` | admin auth required and redacted response. |

Use Hono app tests directly where possible. Avoid live network calls for contract tests.

## 20. BigCommerce Test Kit

Target:

- Reusable fixtures and fake BigCommerce APIs for app tests.

Fixture areas:

- channels
- pages
- products
- categories
- brands
- blog posts
- widgets
- regions
- widget templates
- Page Builder links
- deleted entities
- missing entities
- rate limits
- failed API responses
- billing subscriptions
- webhook payloads
- checkout return flows

Use the test kit for unit, integration, and browser tests so common BigCommerce edge cases are
repeatable without relying on a live sandbox store for every scenario.

## 21. Generated Docs And App Validation

Target:

- Humans write behavior and decisions.
- Contracts generate repetitive reference material.

Generate:

- route inventory
- env var table
- feature registry table
- feature gates
- billing plans
- BigCommerce callback URLs
- BigCommerce scopes
- AppEvent names
- audit event names
- cron routes
- admin repair modules
- Platform sync event types
- job kinds and statuses
- test coverage checklist

`pnpm validate:app duplicator` should fail on:

- missing manifest
- missing env docs
- undocumented callback URL
- missing lifecycle routes
- route group not registered
- feature registry missing docs/tests
- entitlement keys not in billing catalog
- billing product-level mappings missing
- unprotected admin/repair route
- raw BigCommerce calls outside approved adapters
- generated docs drift
- missing request ID middleware

## 22. Security Hardening

Add or verify:

- strict CSP for embedded app HTML
- `frame-ancestors` limited to BigCommerce origins
- trusted origin checks for sensitive embedded-app mutations
- bearer token redaction in logger and Sentry
- signed payload redaction
- checkout nonce redaction
- no raw widget payloads in logs
- no BigCommerce tokens in browser code
- access tokens encrypted at rest
- admin routes protected by internal auth
- repair actions audited
- no direct Platform DB access from apps

## 23. Data Retention

Define retention policies for:

- AppEvent rows
- audit events
- PlatformSyncEvent delivered rows
- PlatformSyncEvent dead-letter rows
- notification attempt rows
- job rows
- job step rows
- request logs in the log drain
- Sentry events
- billing timeline records

Recommended defaults:

- AppEvent raw rows: 90 days after rollup.
- Audit events: longer retention, at least 1 year.
- Delivered PlatformSyncEvent rows: prune after confirmed safe window.
- Dead-letter rows: keep until manually resolved, then retain summary.
- Job steps: keep recent operational detail, then summarize.

Retention is a product and support decision. Make it explicit before data volume grows.

## 24. In-App Status And Support Surface

Add merchant-visible support context where it helps without exposing internals:

- app version
- support link
- current request ID for latest failed action
- current plan and billing status
- pending checkout state
- scheduled billing change
- recent job progress
- last successful duplicate link
- no-cookie relaunch state

Avoid showing raw technical errors to merchants. Show a short support-safe message and include a
request ID they can provide to support.

## 25. Release And Changelog Surface

Optional but useful:

- CMS-backed in-app changelog
- maintenance notices
- known issue banners
- release version display
- new feature announcements

Rules:

- CMS content is optional.
- CMS failure must not block app load.
- Campaign-targeted content must only render when Platform eligibility is known.
