# BigCommerce Standards Checklist

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `rebuild-checklist.md`, `day-one-readiness.md`, `plug-and-play-app-platform.md`, `production-readiness-and-rollout.md`, `app-lifecycle-platform.md`, `knowledge/bigcommerce/*`

## Purpose

This checklist defines the technical requirements every Arcane & Pillar BigCommerce Marketplace app
must satisfy before launch. It adapts the generic Marketplace app requirements to this monorepo's
chosen architecture: Cloudflare Workers, Hono, Vite React, cookieless bearer sessions, Drizzle,
Hyperdrive, Railway Postgres initially, later Neon Postgres, and R2.

This file covers BigCommerce technical readiness. The broader launch contract lives in
`day-one-readiness.md` and includes legal/privacy, support operations, release management,
Marketplace assets, reviewer package, observability dashboards, enterprise hooks, and app-specific
evidence. Both files must be complete before launch or Marketplace submission.

Use this checklist for every app, not just Duplicator. App-specific docs may mark an item
`not applicable`, but only with a short reason. Unknown or unimplemented requirements should block
Marketplace submission and production launch.

## How To Use

- Add this checklist to the app's generated docs.
- Add app-specific evidence links for each completed item.
- Make `pnpm validate:app <name>` fail on missing required evidence.
- Complete the matching day-one readiness evidence before treating the app as launch-ready.
- Review it before Marketplace submission, production release, and major billing/auth/runtime
  changes.
- Update this file whenever the rebuild plan changes runtime, database, billing, auth, deployment,
  or validation defaults.

## Applicability

Requirement levels:

| Level | Meaning |
| --- | --- |
| `required` | Every BigCommerce app must satisfy it. |
| `conditional` | Required when the app uses the related capability, such as webhooks, billing, jobs, widgets, or storefront channels. |
| `evidence` | The app must link to tests, docs, config, generated reference output, or runbooks proving the item. |

## 1. Application Architecture

### Multi-Tenant Architecture

- [ ] `required` Application supports multiple merchants.
- [ ] `required` Every app-owned row is scoped by `storeHash` or an equivalent store tenant key.
- [ ] `required` Store data is isolated in repositories and service queries.
- [ ] `required` No cross-tenant access is possible through API routes, admin tools, jobs, or R2
      artifacts.
- [ ] `required` Tenant identification is resolved server-side from BigCommerce launch/session data,
      never trusted from client-only claims.
- [ ] `evidence` Tenant isolation tests cover route access, repository filters, admin diagnostics,
      job lookup, and artifact access.

### Multi-Store Support

- [ ] `required` Multiple BigCommerce stores are supported.
- [ ] `required` The same merchant/user can connect multiple stores.
- [ ] `required` Store-specific configuration is supported.
- [ ] `required` Store-specific billing and plan state are supported.
- [ ] `evidence` Tests cover two stores owned by the same user without leaking config, billing,
      jobs, or history.

### Multi-User Support

- [ ] `required` Multiple store administrators are supported through `StoreUser` or equivalent
      membership rows.
- [ ] `required` Staff users are supported when BigCommerce provides user identity.
- [ ] `required` User permissions are respected for billing, destructive writes, and admin-like
      actions where role data is reliable.
- [ ] `required` Removed users lose access without uninstalling the store.
- [ ] `evidence` Session isolation tests cover two users in one store and one user across two
      stores.

## 2. OAuth Requirements

### Installation Flow

- [ ] `required` OAuth auth callback is configured in the BigCommerce Developer Portal.
- [ ] `required` OAuth `state` parameter is generated and validated.
- [ ] `required` Store hash, user identity, and install context are persisted.
- [ ] `required` BigCommerce access token is stored server-side only and encrypted before database
      storage.
- [ ] `required` Install flow upserts `Store`, `User`, `StoreUser`, and initial plan/session state
      idempotently.
- [ ] `evidence` Install tests cover valid state, invalid state, repeated callback, token storage,
      and Platform sync failure.

### Reinstallation

- [ ] `required` Existing installation is detected by store hash.
- [ ] `required` Previous store record is reactivated or updated instead of duplicated.
- [ ] `required` Duplicate store records are prevented with unique constraints.
- [ ] `required` Reinstall notification path differs from first-install welcome path.
- [ ] `evidence` Reinstall tests prove token rotation, membership repair, billing preservation, and
      no duplicate `Store` rows.

### Uninstallation

- [ ] `required` Uninstall callback is configured in BigCommerce.
- [ ] `required` Uninstall signature/JWT is verified before writes.
- [ ] `required` Store is deactivated and access token is cleared or made unusable.
- [ ] `required` Store users are removed or marked inactive.
- [ ] `conditional` Billing is cancelled or reconciled according to Unified Billing behavior.
- [ ] `conditional` App-created webhooks are removed or marked for cleanup.
- [ ] `conditional` Scheduled jobs are cancelled or blocked from running after uninstall.
- [ ] `evidence` Uninstall tests cover idempotency, token removal, active job cancellation, and
      post-uninstall API rejection.

## 3. Embedded App Requirements

### Embedded Experience

- [ ] `required` App loads inside the BigCommerce iframe.
- [ ] `required` App does not break out of frame or use frame-busting headers.
- [ ] `required` `frame-ancestors`/embed checks allow BigCommerce admin origins and reject unsafe
      origins when enforcement is enabled.
- [ ] `required` Responsive layout works inside BigCommerce admin iframe widths and heights.
- [ ] `required` Dynamic iframe resizing or iframe-friendly scroll layout is implemented.
- [ ] `evidence` Browser tests cover embedded launch, desktop iframe, narrow viewport, route
      navigation, and refresh.

### Cookieless Authentication

- [ ] `required` `/api/load` verifies BigCommerce signed launch payload server-side.
- [ ] `required` App issues short-lived bearer session JWTs.
- [ ] `required` No production flow depends on third-party or partitioned cookies.
- [ ] `required` Client fetchers send `Authorization: Bearer <token>`.
- [ ] `required` Token expiration and refresh/relaunch behavior are handled.
- [ ] `required` Protected API requests with only cookies and no bearer token return 401.
- [ ] `evidence` No-cookie install/load/API/billing/product smoke tests are launch-blocking.

### Navigation

- [ ] `required` Deep links are supported.
- [ ] `required` Browser refresh keeps or restores valid app context.
- [ ] `required` Browser back/forward behavior works inside the SPA.
- [ ] `required` BigCommerce `context` and selected `channel` are preserved across internal links.
- [ ] `evidence` Navigation tests cover direct route load, refresh, back button, and expired
      session route.

## 4. API Requirements

### REST APIs

- [ ] `required` BigCommerce V3 APIs are used where available.
- [ ] `required` Deprecated BigCommerce APIs are avoided unless a documented exception exists.
- [ ] `required` BigCommerce access tokens never reach React, browser storage, logs, or generated
      docs.
- [ ] `evidence` API client tests prove auth headers are server-only and errors are redacted.

### GraphQL

- [ ] `conditional` BigCommerce GraphQL or Unified Billing GraphQL is used where beneficial.
- [ ] `conditional` Pagination is implemented for GraphQL lists.
- [ ] `conditional` GraphQL errors are normalized into typed redacted app errors.
- [ ] `evidence` Billing or GraphQL route tests cover success, pagination, and error responses.

### Rate Limits

- [ ] `required` 429 handling is implemented for BigCommerce calls.
- [ ] `required` Retry strategy respects `Retry-After` when provided.
- [ ] `required` Exponential backoff or equivalent bounded retry policy is implemented.
- [ ] `required` Per-store concurrency limits exist for BigCommerce writes.
- [ ] `evidence` Scenario tests cover rate-limit responses, retry delay, and visible delayed job
      state.

### Data Sync

- [ ] `conditional` Cursor or page pagination is implemented for large BigCommerce lists.
- [ ] `conditional` Incremental sync is supported for background sync workflows.
- [ ] `conditional` Large catalog/storefront scenarios are tested for apps that sync catalogs,
      channels, widgets, products, customers, or orders.
- [ ] `evidence` Sync tests cover empty pages, deleted resources, pagination completion, and retry.

## 5. Webhook Requirements

### Registration

- [ ] `conditional` Required app webhooks are automatically registered on install/load.
- [ ] `conditional` Duplicate webhook registrations are prevented.
- [ ] `conditional` Webhook registration failures are logged and visible in admin diagnostics.
- [ ] `evidence` Tests cover idempotent registration and repair/resync.

### Processing

- [ ] `conditional` Webhook signatures/JWTs are validated.
- [ ] `conditional` Processing is queued or persisted before side effects when reliability matters.
- [ ] `conditional` Idempotency is implemented using webhook ID, event ID, resource ID, or a stable
      derived key.
- [ ] `evidence` Tests cover invalid signature, duplicate delivery, out-of-order delivery, and
      deleted resources.

### Reliability

- [ ] `conditional` Retry handling is implemented.
- [ ] `conditional` Dead-letter state is implemented after max attempts.
- [ ] `conditional` Replay/repair path exists for safe webhook types.
- [ ] `evidence` Admin diagnostics expose failed webhook/outbox counts without leaking payloads.

## 6. Security Requirements

### Transport Security

- [ ] `required` HTTPS only.
- [ ] `required` TLS 1.2+ is enforced by hosting/CDN provider.
- [ ] `required` HSTS is enabled where compatible with the deployment domain.
- [ ] `evidence` Production readiness checklist includes SSL/HSTS validation.

### Secrets

- [ ] `required` Secrets live in environment variables or provider secret stores.
- [ ] `required` Secrets are never committed.
- [ ] `required` Secret rotation process is documented.
- [ ] `required` Logs and errors scrub secrets, signed payloads, checkout nonces, bearer tokens, and
      BigCommerce access tokens.
- [ ] `evidence` Secret scan and redaction tests are part of CI or release checks.

### Token Storage

- [ ] `required` BigCommerce access tokens are encrypted at rest.
- [ ] `conditional` Refresh tokens are encrypted if a provider flow introduces them.
- [ ] `required` Encryption key is protected and rotation is documented.
- [ ] `required` Decryption only happens server-side in protected route/action contexts.
- [ ] `evidence` Token storage tests cover encryption, missing key, rotation path, and log redaction.

### Input Validation

- [ ] `required` Request params are validated.
- [ ] `required` Query strings are validated.
- [ ] `required` JSON bodies and uploaded payloads are validated.
- [ ] `required` Typed API contracts define success and error shapes.
- [ ] `evidence` Contract tests cover validation errors and structured error envelopes.

### Protection

- [ ] `required` XSS protections exist through React escaping, safe HTML policy, CSP where
      practical, and no unsafe render paths.
- [ ] `required` CSRF risk is addressed by bearer auth and no cookie-authenticated protected writes.
- [ ] `required` SQL injection is prevented through Drizzle/query parameterization and no raw
      interpolated SQL.
- [ ] `required` SSRF protection exists for any route that fetches external URLs.
- [ ] `evidence` Security tests cover malicious input, unauthorized writes, and unsafe URL rejection
      where applicable.

## 7. Billing Requirements

### Unified Billing

- [ ] `conditional` Unified Billing is integrated for paid apps.
- [ ] `conditional` Plans are configured in BigCommerce and mapped in the app billing catalog.
- [ ] `conditional` Trial support is implemented if the product offers trials.
- [ ] `evidence` Billing catalog validation fails on unmapped product levels or missing plan IDs.

### Subscription Lifecycle

- [ ] `conditional` New subscription flow is implemented.
- [ ] `conditional` Upgrade flow is implemented.
- [ ] `conditional` Downgrade or scheduled downgrade flow is implemented.
- [ ] `conditional` Cancellation flow is implemented.
- [ ] `conditional` Re-subscription/reinstall flow is implemented.
- [ ] `evidence` Billing tests cover checkout, return, webhook reconciliation, pending checkout,
      scheduled change, cancellation, and reinstall.

### Failure Handling

- [ ] `conditional` Failed billing state is handled.
- [ ] `conditional` Missing subscription is handled.
- [ ] `conditional` Pending checkout is visible and recoverable.
- [ ] `conditional` Billing drift can be diagnosed and repaired by internal admin tools.
- [ ] `evidence` Admin diagnostics include billing status, pending change, subscription IDs, and
      support-safe repair actions.

## 8. Background Jobs

### Queue System

- [ ] `conditional` Queue/job infrastructure is implemented for long-running or retryable work.
- [ ] `conditional` Retry policy is defined.
- [ ] `conditional` Dead-letter state is implemented.
- [ ] `conditional` Jobs are store-scoped and request-ID linked.
- [ ] `evidence` Job tests cover lease, retry, idempotency, cancellation, dead-letter, and admin
      retry.

### Scheduled Jobs

- [ ] `conditional` Cron/internal jobs are monitored.
- [ ] `conditional` Failures are logged with request/job IDs.
- [ ] `conditional` Internal routes are protected by `CRON_SECRET` or stronger internal auth.
- [ ] `evidence` Cron tests cover missing/invalid secret and failure logging.

### Long-Running Jobs

- [ ] `conditional` Progress tracking is implemented.
- [ ] `conditional` Job cancellation is implemented where safe.
- [ ] `conditional` Timeout handling is implemented.
- [ ] `conditional` Browser close/resume is supported for merchant-visible jobs.
- [ ] `evidence` Browser or route tests cover partial failure, retry, cancel, and resume.

## 9. Data Storage

### Database

- [ ] `required` Database backups are configured.
- [ ] `required` Backup restoration is tested before launch.
- [ ] `required` Foreign keys or explicit relational integrity constraints are enforced.
- [ ] `required` Indexes are defined for store, request ID, job ID, status, timestamps, and common
      support queries.
- [ ] `required` Runtime database access uses Hyperdrive; migrations use direct Railway/Neon
      Postgres URLs.
- [ ] `evidence` Drizzle migration checks and restored-backup migration tests pass.

### Encryption

- [ ] `required` Encryption at rest is provided by database/object storage provider and app-level
      encryption for tokens.
- [ ] `required` Encryption in transit is enforced for DB, BigCommerce, Platform API, and provider
      calls.
- [ ] `evidence` Provider setup docs list encryption assumptions and app-level encrypted fields.

### Retention

- [ ] `required` Data retention policy is documented.
- [ ] `required` Data deletion process is documented.
- [ ] `required` R2 artifact retention and metadata ownership rules are documented.
- [ ] `evidence` Retention tests cover expired restore points/artifacts and tenant ownership checks.

## 10. Logging

### Application Logs

- [ ] `required` Structured logging is implemented.
- [ ] `required` Error logging is implemented.
- [ ] `required` Audit logging is implemented for admin/support/internal repair actions.
- [ ] `required` Every response includes or can be traced by `x-request-id`.
- [ ] `evidence` Tests or middleware snapshots prove request ID propagation through logs, events,
      jobs, and responses.

### Security Logs

- [ ] `required` Login/load/session activity is logged without secrets.
- [ ] `required` OAuth install/reinstall/uninstall activity is logged.
- [ ] `conditional` Billing activity is logged for paid apps.
- [ ] `required` Admin repair actions are audited with actor, target, result, and request ID.
- [ ] `evidence` Admin/event viewer can search by store and request ID.

## 11. Monitoring

### Availability

- [ ] `required` Uptime monitoring is configured.
- [ ] `required` SSL monitoring is configured.
- [ ] `required` `/api/health` is process-only and `/api/ready` checks dependencies.
- [ ] `evidence` Production readiness doc lists monitors and expected response behavior.

### Application Monitoring

- [ ] `required` API latency monitoring is implemented.
- [ ] `conditional` Queue/job monitoring is implemented when jobs exist.
- [ ] `required` Error monitoring is implemented through Sentry or approved equivalent.
- [ ] `required` BigCommerce API latency/error/rate-limit metrics are emitted.
- [ ] `evidence` Dashboards or alert definitions exist for launch, auth, API, billing, jobs, and
      BigCommerce calls.

### Alerts

- [ ] `required` Critical alerts are configured.
- [ ] `conditional` Billing alerts are configured for paid apps.
- [ ] `conditional` Dead-letter/outbox alerts are configured when outbox, jobs, or webhooks exist.
- [ ] `evidence` Alert runbooks describe owner, threshold, and first response.

## 12. Performance

### Frontend

- [ ] `required` Lazy loading is used for heavy feature routes where beneficial.
- [ ] `required` Code splitting is configured.
- [ ] `required` Bundles are optimized and reviewed before launch.
- [ ] `required` Embedded iframe UI avoids layout shifts and oversized first screens.
- [ ] `evidence` Build output or bundle report is reviewed during production readiness.

### Backend

- [ ] `required` Query optimization is reviewed.
- [ ] `required` Caching strategy is documented.
- [ ] `required` Connection pooling/runtime connection posture uses Hyperdrive.
- [ ] `required` BigCommerce calls have timeout policy.
- [ ] `evidence` Route tests and readiness checks prove DB and BigCommerce failure behavior.

### Scalability

- [ ] `required` Horizontal scaling assumptions are documented for Workers and background jobs.
- [ ] `conditional` Load testing is completed for apps with bulk jobs, sync, or large catalogs.
- [ ] `conditional` Large store tests cover 10,000+ relevant entities when the app touches catalog,
      widgets, pages, customers, orders, or channels at scale.
- [ ] `evidence` Load test notes include bottlenecks, concurrency limits, and rollback thresholds.

## 13. Accessibility

### WCAG

- [ ] `required` Keyboard navigation is supported.
- [ ] `required` Focus management is implemented for route changes, modals, drawers, and async
      workflows.
- [ ] `required` ARIA attributes are used where semantic HTML is insufficient.
- [ ] `evidence` Accessibility tests or manual QA cover primary workflows.

### Visual Accessibility

- [ ] `required` Color contrast is compliant.
- [ ] `required` Text scaling is supported.
- [ ] `required` UI text does not overlap or overflow on supported viewport sizes.
- [ ] `evidence` Browser QA includes mobile/narrow iframe, desktop iframe, and text scaling.

## 14. Multi-Storefront Compatibility

### Channel Awareness

- [ ] `conditional` Channel-specific configuration exists when the app affects storefront content,
      pages, widgets, themes, scripts, or settings.
- [ ] `conditional` Channel access is enforced server-side.
- [ ] `conditional` Free/paid channel limits are enforced server-side when billing depends on
      channel count.
- [ ] `evidence` Tests cover active channel, disallowed channel, deleted channel, and channel limit.

### Storefront Awareness

- [ ] `conditional` Storefront-specific settings are stored and read with channel/storefront scope.
- [ ] `conditional` Storefront links, Page Builder links, and preview links use the correct channel.
- [ ] `evidence` Multi-storefront tests cover at least two channels with distinct settings.

### Widgets

- [ ] `conditional` Widget assignment per storefront/channel is supported when the app manages
      widgets.
- [ ] `conditional` Widget template IDs are treated as store-scoped and never assumed portable
      across stores.
- [ ] `conditional` Region/template compatibility is validated before publishing widgets/layouts.
- [ ] `evidence` Widget tests cover missing template, missing region, cross-store import mapping,
      and per-channel assignment.

## 15. Production Deployment

### Environment

- [ ] `required` Development environment is documented.
- [ ] `required` Staging environment is documented.
- [ ] `required` Production environment is documented.
- [ ] `required` BigCommerce Developer Portal callback URLs are documented per environment.
- [ ] `evidence` `.env.example`, Cloudflare variables/bindings, and callback URL docs are current.

### Deployment

- [ ] `required` CI/CD is configured.
- [ ] `required` Rollback procedure is documented.
- [ ] `required` Drizzle migrations run as an explicit step before Worker deploy.
- [ ] `required` Worker deploy, Hyperdrive binding, R2 binding, and env validation are checked.
- [ ] `evidence` Release checklist includes build, test, validate, migrate, deploy, smoke, and
      rollback steps.

### Disaster Recovery

- [ ] `required` Backup restoration is tested.
- [ ] `required` Incident response is documented.
- [ ] `required` Railway-to-Neon migration and rollback path is documented.
- [ ] `required` R2 artifact behavior after DB restore is documented.
- [ ] `evidence` Restore drill includes Postgres backup, R2 artifact metadata, encrypted token
      decryption, and readiness checks.

## Validation Integration

`pnpm validate:app <name>` should verify:

- app has a standards checklist doc generated or copied from this source
- each required section has evidence or an explicit not-applicable reason
- lifecycle routes and callback docs exist
- cookieless auth is configured and no cookie-only protected path exists
- Drizzle schema and migrations exist
- Hyperdrive, R2, Railway direct migration URL, and future Neon migration docs exist
- billing checks are present when billing is enabled
- webhook checks are present when webhooks are declared
- job checks are present when jobs are declared
- widget/channel checks are present when storefront/channel features are declared
- production readiness docs include deployment, rollback, backup, restore, monitoring, and alerting
  evidence
- day-one readiness evidence includes support, legal/privacy, Marketplace reviewer package, release
  management, security questionnaire, QA matrix, accessibility, and enterprise-readiness hooks

## Marketplace Submission Gate

An app is not ready for BigCommerce Marketplace submission until:

1. This checklist is completed or explicitly marked not applicable per item.
2. The day-one readiness checklist is completed for all Marketplace-blocking categories.
3. `pnpm validate:app <name>` passes.
4. No-cookie install/load/API/billing/product smoke tests pass.
5. BigCommerce sandbox install/load/uninstall tests pass.
6. Billing checkout/return/webhook tests pass for paid apps.
7. Security redaction, token encryption, tenant isolation, and admin auth tests pass.
8. Production readiness runbooks and rollback procedure are complete.
9. Legal/privacy docs, support links, Marketplace assets, and reviewer package are ready.
