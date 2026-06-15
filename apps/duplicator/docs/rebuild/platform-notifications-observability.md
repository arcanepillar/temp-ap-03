# Platform API, Notifications, Logging, And Operations

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `lib/platform.ts`, `lib/platform-sync.ts`, `lib/events.ts`, `lib/logger.ts`, `src/server/internal-routes.ts`, `packages/platform-client`, `packages/notifications`, `packages/logger`, `packages/error-reporter`

## Summary

Duplicator has several operational systems around the core page-copy product:

- Platform API sync for cross-app store, install, channel, subscription, and usage context.
- CMS-backed app content filtered by Platform API eligibility.
- Transactional email through Resend.
- CRM lifecycle sync through Brevo.
- Structured logging through `@arcane/logger`.
- Error reporting through `@arcane/error-reporter/node`.
- Usage events and rollups through `AppEvent` and Platform API.
- Internal cron endpoints for outbox flushing, usage rollup, and trial reminders.

For the complete lifecycle platform plan, including request ID middleware, structured request
logging, Sentry tags, admin repair modules, dead-letter handling, job primitives, route contract
tests, and data retention, see [app-lifecycle-platform.md](./app-lifecycle-platform.md).

All of these systems are secondary to core app behavior. Install, load, duplication, and billing
must not fail just because Platform API, CMS, Resend, Brevo, Sentry, or log drains are unavailable.

## Platform API Role

Platform API is a shared internal service. It owns cross-app metadata:

- store identity
- install records
- subscription snapshots
- channel snapshots
- billing event summaries
- usage summaries
- cross-app eligibility keys

Duplicator owns app-local operational state and pushes summaries to Platform API through an outbox.

## Platform Sync Design

Current files:

- `lib/platform.ts`
- `lib/platform-sync.ts`
- Drizzle table `PlatformSyncEvent`
- `src/server/internal-routes.ts`

The sync model is:

```txt
local app event
  -> enqueue PlatformSyncEvent in app DB
  -> attempt best-effort flush
  -> Platform API call through @arcane/platform-client
  -> mark delivered or failed with backoff
```

Why an outbox exists:

- Platform API must not block BigCommerce lifecycle callbacks.
- Platform API outages should not lose install, uninstall, billing, or usage events.
- Retrying from app-local DB is simpler and safer than trying to replay logs.

## Platform Sync Event Types

| Event type | When enqueued | Destination client method |
| --- | --- | --- |
| `install` | `/api/auth` and `/api/load` after local session persistence | `upsertInstall()` |
| `uninstall` | `/api/uninstall` after local revoke | `markUninstalled()` |
| `subscription` | billing return/webhook reconciliation | `upsertSubscription()` |
| `channel_snapshot` | after fetching `/api/bc/channels` | `upsertChannelSnapshots()` |
| `billing_event` | reserved for billing lifecycle summaries | `createBillingEvent()` |
| `usage_summary` | internal rollup endpoint | `upsertUsageSummary()` |

## Install Sync

Source:

- `syncPlatformInstall(session, source)`

Called from:

- `GET /api/auth` with `source = install`
- `GET /api/load` with `source = load`

Payload fields:

- `appSlug`
- `appName`
- `storeHash`
- `status`
- `installedAt` for install
- `lastOpenedAt`
- `ownerEmail`
- `scopes`
- encrypted access token if available

Important behavior:

- Platform sync is skipped when `PLATFORM_API_URL` or `PLATFORM_API_TOKEN` is missing.
- Platform sync failures are logged as sanitized warnings.
- Install email/CRM only fires for `source = install`, not `load`.

## Uninstall Sync

Source:

- `syncPlatformUninstall(session)`

Called from:

- `GET /api/uninstall`

Behavior:

- Local uninstall clears access token and StoreUser rows first.
- Platform uninstall event is enqueued best-effort.
- Goodbye email and CRM churn update are best-effort.

## Subscription Snapshot Sync

Source:

- `lib/services/billing/reconcile.ts`

When local `Plan` changes from billing return or webhook, Duplicator enqueues a subscription
snapshot for Platform API.

Snapshot includes:

- `appName`
- `appSlug`
- `storeHash`
- `status`
- `planId`
- `planKey`
- `productLevel`
- `billingInterval`
- `priceCents`
- `currencyCode`
- `catalogVersion`
- `entitlements`
- `selectedChannelIds`
- `externalId`
- `currentPeriodEnd`
- `trialEndsAt`
- `reconciliationStatus`
- `source`

Platform snapshots power cross-app context and reporting. They are not used for Duplicator's
server-side entitlement checks.

## Channel Snapshot Sync

Source:

- `enqueueChannelSnapshot()` in `bigcommerce-content-routes.ts`

When the app fetches BigCommerce channels, it maps channels into Platform API channel snapshots:

- `channelId`
- `channelName`
- `channelPlatform`
- `platformChannelType`
- `status`
- `isListableFromUi`
- `lastSeenAt`
- `rawPayload`

Channel snapshots support cross-app intelligence, billing analysis, and future product prompts.

## Platform Context In The UI

Source:

- `getPlatformContext(storeHash)` in `lib/platform.ts`
- `GET /api/platform/context`

Returns:

- `platformAvailable`
- `cmsAvailable`
- store record
- installed apps
- missing apps
- companion app subscription
- eligibility keys
- banners
- promotions

Current companion app:

- `widgets`

Behavior:

- If Platform API is unavailable, unkeyed CMS content may still render.
- CMS entries with `campaignKey` are hidden unless Platform eligibility is known and the key is allowed.
- The browser never calls Platform API directly. It calls Duplicator backend.

## CMS App Content

Source:

- `lib/app-content.ts`
- `@arcane/content-client`

Environment:

- `CMS_URL`
- `NEXT_PUBLIC_CMS_URL` fallback

Behavior:

- Best-effort 2-second timeout.
- Returns empty content if CMS is not configured or request fails.
- Normalizes banners and promotions into renderable shapes.
- Filters promotion date windows.
- Filters campaign-keyed content using Platform eligibility.

Rebuild requirements:

- Keep CMS content optional.
- Do not block core app routes on CMS.
- Do not render campaign-targeted content without eligibility.

## Notifications

Package:

- `@arcane/notifications`

Providers:

- Resend for transactional email.
- Brevo for CRM contact/list lifecycle.

Environment:

- `RESEND_API_KEY`
- `NOTIFICATIONS_FROM_EMAIL`
- `BREVO_API_KEY`
- `BREVO_LIST_ID_ACTIVE`
- `BREVO_LIST_ID_TRIALING`
- `BREVO_LIST_ID_CHURNED`

Notification client behavior:

- If env vars are absent, callers skip work.
- Email and CRM calls have short timeouts.
- Failures are logged by operation name only.
- Email addresses and API keys must never be logged.

## Install Notifications

On first install:

- welcome email through Resend
- active install upsert through Brevo

Current V1 limitation:

- Reinstall detection treats all installs as first install for CRM purposes. A more accurate model
  would compare pre-install local state before `setSession()`.

## Uninstall Notifications

On uninstall:

- goodbye email through Resend
- churned contact update through Brevo

Behavior:

- Fire-and-forget.
- Does not block the BigCommerce uninstall response.

## Billing Lifecycle Notifications

Source:

- `lib/services/billing/notifications.ts`

Transition logic:

- Skip duplicate webhook deliveries when status/tier did not meaningfully change.
- Send trial-started when status enters `trialing`.
- Send plan-upgraded when active tier rank increases.
- Send payment-failed when status enters `past_due`.
- Send subscription-cancelled when status enters `cancelled`.
- Sync CRM trialing, plan tier, or churned state where applicable.

Owner email lookup:

1. Local DB: `Store.adminId -> User.email`
2. Platform API fallback: `getStore(storeHash).ownerEmail`

## Trial Reminder Cron

Route:

- `POST /api/internal/trial-reminders`

Auth:

- `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured.

Behavior:

- Skips if Resend is not configured.
- Finds plans where:
  - `billingStatus = trialing`
  - `trialEndsAt` is within the next 3 days
  - `lastTrialReminderSentAt` is null
- Sends trial reminder.
- Stamps `lastTrialReminderSentAt`.

Rebuild requirements:

- Keep route idempotent.
- Keep email send failure from blocking the whole run.
- Add Railway cron or equivalent scheduled job.

## Structured Logging

Package:

- `@arcane/logger`

App logger:

- `lib/logger.ts`

Behavior:

- Pino JSON logs to stdout.
- Service name included as logger base.
- `LOG_LEVEL` controls verbosity.
- Sensitive fields are redacted centrally.

Redacted fields include:

- `authorization`
- `cookie`
- `accessToken`
- `accessTokenEncrypted`
- `clientSecret`
- `jwt`
- `DATABASE_URL`
- `TOKEN_ENCRYPTION_KEY`
- `password`
- `secret`
- `signature`
- `bcSignedPayload`

Rebuild requirements:

- Do not import Pino directly in app code.
- Use logger context fields for `storeHash`, `appSlug`, `requestId`, and operation names.
- Never log BigCommerce tokens, signed payloads, checkout nonces, cookies, or email addresses.

## Error Reporting

Package:

- `@arcane/error-reporter/node`

Startup:

- `src/server/index.ts` initializes Sentry when `SENTRY_DSN` is present.

Environment:

- `SENTRY_DSN`
- `SENTRY_ENVIRONMENT`
- `SENTRY_RELEASE`

Behavior:

- `sendDefaultPii: false`
- event scrubber removes sensitive values
- captures errors in event recording, Platform sync, rollups, and internal routes

Rebuild requirements:

- Initialize once at server startup.
- Capture errors with `operation`, `appSlug`, `storeHash`, and `requestId` where available.
- Flush Sentry on SIGTERM if adding graceful shutdown.

## App Events

Source:

- `lib/events.ts`
- Drizzle table `AppEvent`

Current event types:

- `page.loaded`
- `duplication.started`
- `duplication.completed`
- `duplication.failed`
- `billing.checkout`

Rules:

- Metadata is validated by Zod.
- Metadata max size is 2 KB.
- Event insert is fire-and-forget.
- Errors are captured but do not block request flow.

Rebuild improvements:

- Add actor/user ID where safe.
- Add request ID propagation.
- Add event version migration docs.
- Add event types for layout import/export, restore apply, editor save, rearrange save, multipage completed.

## Usage Rollup

Route:

- `POST /api/internal/rollup`

Auth:

- `Authorization: Bearer <CRON_SECRET>` when configured.

Behavior:

1. Select target UTC day. Default is previous complete UTC day.
2. Group `AppEvent` rows by `eventType`.
3. Enqueue `usage_summary` Platform sync event.
4. Prune raw app events older than 90 days.
5. Log rollup completion.

Rebuild requirements:

- Keep rollup idempotent.
- Keep raw event retention policy explicit.
- Do not connect directly to Platform DB.

## Platform Sync Cron

Route:

- `POST /api/internal/platform-sync`

Auth:

- `Authorization: Bearer <CRON_SECRET>` when configured.

Behavior:

- Processes pending, failed-due, or stale processing outbox events.
- Marks delivered on success.
- Marks failed with exponential backoff on failure.
- Supports `?limit=N`.

Rebuild requirements:

- Run on a schedule if Platform API reliability matters.
- Also keep opportunistic flushes after enqueue.
- Monitor failed event count.
- Add a dead-letter state after a bounded number of failed attempts.
- Expose failed count, oldest pending age, and dead-letter count through admin diagnostics or a
  support endpoint.

## Health And Readiness

Routes:

- `GET /api/health`: process alive, no DB dependency.
- `GET /api/ready`: DB `SELECT 1`, returns 503 if unavailable.

Recommended monitors:

- External uptime: `/api/health`.
- Cloudflare Worker deploy/runtime readiness: `/api/ready`.
- Alert on repeated `/api/ready` failures.
- Alert on 5xx spikes for `/api/auth`, `/api/load`, billing routes, duplicate route, and internal cron routes.

Keep `/api/health` process-only and free of optional dependency checks. Platform API lag, CMS
timeouts, notification failures, and outbox backlog should appear in readiness details, admin
diagnostics, or alerts, not in the external uptime health response.

## Operational Improvements To Add In Rebuild

- Add request ID middleware to Hono and forward it to BigCommerce and Platform API.
- Add request ID to response headers, logger context, Sentry scope, AppEvent rows, audit rows, and
  protected action diagnostics.
- Add structured route-level logging for auth/load/billing failures.
- Add outbox failure dashboard or admin endpoint.
- Add dead-letter state for PlatformSyncEvent after max attempts.
- Add admin-only diagnostics page for billing reconciliation.
- Make admin diagnostics modular: install diagnostics, auth/session repair, billing repair,
  Platform outbox replay, BigCommerce store resync, AppEvent viewer, notification retry, and job
  inspector.
- Generate route/env/feature/billing/event/cron/repair reference docs from app contracts where
  possible.
- Add `pnpm validate:app <name>` checks for Platform sync routes, cron guards, env docs, repair
  module protection, and generated doc drift.
- Use BigCommerce test-kit fixtures for Platform sync and notification flows that depend on
  channels, billing subscriptions, webhooks, and API failures.
- Add Sentry release source maps for client and server bundles.
- Add Axiom or log drain dashboards for duplication failure rate and billing checkout abandonment.
