# Production Readiness And Rollout Plan

- Scope: `workspace-shared`
- Status: `proposed`
- Last reviewed: `2026-06-14`
- Canonical sources: `app-lifecycle-platform.md`, `auth-cookieless.md`, `runtime-architecture.md`, `billing-plans-gating.md`, `platform-notifications-observability.md`, `day-one-readiness.md`, `rebuild-checklist.md`

## Purpose

This document closes the gap between "the initial app is implemented" and "the app can be operated
safely in production." It covers launch sequencing, feature flags, migration strategy, runbooks,
backups, key rotation, webhook replay, rate limits, browser QA, privacy classification, and release
gates.

The app must be **cookieless-only by default**. BigCommerce embedded apps should not depend on
third-party or partitioned cookies for launch, API authentication, billing, or core product actions.
Do not include production cookie fallback in the initial build.

Production readiness also includes the non-code launch surface: support operations, legal/privacy
docs, security questionnaire evidence, Marketplace assets, reviewer walkthrough, release
management, disaster recovery, and enterprise-readiness hooks. These must be ready before launch or
Marketplace submission, not deferred to a v2 phase.

## 1. Initial Launch Strategy

Use small implementation milestones, but treat the lifecycle platform as launch scope. Do not ship
the first production app without auth, route guards, jobs, billing UI, and admin repairs being
observable and supportable.

Recommended build sequence:

1. Request ID middleware.
2. Structured request/response logs.
3. Sentry request context and tags.
4. App-local `protectedAction()` wrapper on one low-risk route.
5. Route-by-route migration to `protectedAction()`.
6. Cookieless bearer auth with no cookie fallback.
7. No-cookie browser smoke tests in staging and production sandbox.
8. Admin diagnostics read-only routes.
9. Audited admin repair routes.
10. PlatformSync dead-letter status and diagnostics.
11. Pending checkout UX and billing timeline.
12. Expanded AppEvent/audit schemas.
13. Notification lifecycle fixes.
14. Job model and worker routes.
15. Multi-page copy implemented on jobs from the start.
16. Generated docs and `validate:app` enforcement.
17. BigCommerce Marketplace standards checklist evidence.
18. Machine-readable standards evidence and Marketplace submission runbook.
19. Webhook lifecycle registration, delivery, idempotency, dead-lettering, and replay.
20. Accessibility and embedded-browser QA evidence.
21. Day-one readiness evidence for support, legal/privacy, security questionnaire, release
    management, DR, Marketplace reviewer package, and enterprise hooks.

Rollback expectations:

- Each phase must have a clear revert path.
- Schema changes should be additive first.
- Feature behavior should be gated where practical.
- Auth behavior must be observable before launch.
- Admin repair routes should start read-only before mutation routes are enabled.

## 2. Feature Flags And Kill Switches

Feature flags are operational safety controls, not a replacement for tests. Prefer env-backed flags
for server behavior and typed config for client behavior.

Recommended flags:

| Flag | Purpose | Default during rebuild | Production target |
| --- | --- | --- | --- |
| `AUTH_BEARER_ENABLED` | Accept bearer app sessions. | on in staging | on |
| `AUTH_REQUIRE_COOKIELESS_SMOKE` | Fail preflight unless no-cookie checks pass. | on before launch | on |
| `HTML_GATE_SOFT_LAUNCH` | Serve SPA so fragment/bootstrap auth can run. | on | on |
| `PROTECTED_ACTION_ENABLED` | Enable shared route guard for migrated routes. | route-by-route | on |
| `ADMIN_DIAGNOSTICS_ENABLED` | Enable read-only admin diagnostics. | on for internal envs | on with internal auth |
| `ADMIN_REPAIR_ENABLED` | Enable mutating repair routes. | off initially | on only with audit/auth |
| `PLATFORM_SYNC_FLUSH_ENABLED` | Process PlatformSyncEvent batches. | on | on |
| `NOTIFICATIONS_SEND_ENABLED` | Send external emails/CRM updates. | off in local tests | on |
| `JOBS_ENABLED` | Enable job creation and worker processing. | on once schema lands | on |
| `MULTIPAGE_JOBS_ENABLED` | Use jobs for multi-page copy. | on before product launch | on |

Kill switch rules:

- A disabled optional integration must degrade gracefully.
- Disabling notifications must not block install, load, billing, or duplication.
- Disabling Platform sync must not block core app behavior.
- Disabling jobs should pause bulk workflows and expose a support-safe unavailable state; do not
  fall back to browser-loop execution for launch scope.
- There is no cookie compatibility kill switch in the initial build because cookies are not an auth
  path.

## 3. Cookieless Requirement

BigCommerce embedded apps should be treated as cookieless. The rebuild acceptance criteria should
not require cookies.

Required no-cookie behavior:

- `/api/load` verifies BigCommerce signed launch payload server-side.
- Server issues an app session token that can be used by the SPA without cookies.
- Client API calls send `Authorization: Bearer <app-session-jwt>`.
- Server verifies the bearer token and DB membership before every protected action.
- Direct browser access without a valid launch reaches a support-safe relaunch state.
- Logout clears client-held bearer token state.

Cookie policy:

- Do not implement production cookie fallback in the initial build.
- Do not accept app session cookies on protected API routes.
- Do not require `credentials: "include"` for app API authentication.
- The launch and API smoke tests must pass with cookies disabled.
- Future cookie compatibility, if ever needed for a separate migration, must have telemetry, an
  expiry date, and a removal plan.

Do not use the cookie path as a crutch for any required app behavior. If a route only works with
cookies, it is not production-ready for BigCommerce embedded use.

## 4. Migration And Data Cutover Plan

Provider baseline:

- App runtime runs on Cloudflare Workers.
- Runtime Postgres access goes through Cloudflare Hyperdrive.
- Initial production database provider is Railway Postgres.
- Later production database provider is Neon Postgres on an app-by-app basis.
- Large artifacts live in Cloudflare R2 with Postgres metadata.
- Direct Postgres URLs are used only for migrations, backups, restores, and admin scripts outside
  Workers.

Use additive migrations first so old and new code can run safely during deploy windows.

Recommended migration sequence:

1. Add nullable columns and new tables.
2. Deploy code that writes both old and new fields where needed.
3. Backfill asynchronously or through an admin/internal migration route when needed.
4. Switch readers to new fields after backfill confidence.
5. Make columns required only after production data proves the invariant.
6. Remove old fields in a later release.

Likely schema additions:

- `AppEvent.userId`
- `AuditEvent`
- `PlatformSyncEvent.deadLetteredAt`
- `PlatformSyncEvent.requestId`
- `NotificationAttempt`
- `Job`
- `JobStep`
- `OAuthState`
- `WebhookRegistration`
- `WebhookDelivery`
- `WebhookReplay`
- `BillingTimelineEvent` if derived timeline becomes too complex
- session revocation/version table if bearer logout/rotation requires server-side revocation

Cutover checks:

- Migration runs in staging against production-like data.
- Drizzle migration status/checks are clean before deploy.
- `build` and `migrate` are separate lifecycle tasks; deploys never rely on a side-effectful build.
- Runtime queries work through Hyperdrive.
- Migration/admin commands work through the direct Railway or Neon connection string.
- R2 artifact metadata remains portable across database providers.
- Backfill scripts are idempotent.
- Rollback does not require destructive DB actions.
- New code tolerates null old rows.
- Admin diagnostics can inspect mixed old/new state.

## 5. Incident Runbooks

Create short runbooks under app docs or generated operations docs. Each runbook should include
symptoms, likely causes, immediate checks, repair options, and escalation criteria.

Required runbooks:

| Incident | First checks | Repair path |
| --- | --- | --- |
| Broken install/load | `/api/health`, `/api/ready`, auth logs, request ID, Developer Portal callbacks | Verify env, callback URL, signed payload verification, StoreUser rows. |
| No-cookie launch failure | Browser smoke result, HTML gate, `/api/load`, bearer bootstrap | Confirm SPA can render without cookie and bearer token is stored/sent. |
| Billing webhook failure | Sentry tag, webhook signature, BillingChange, Plan, request ID | Replay webhook or resync subscription through admin route. |
| Webhook delivery dead letter | Webhook delivery status, event scope, request ID, last error | Replay verified delivery or resync the affected store resource. |
| Stuck pending checkout | BillingChange age/status, checkout URL, return/webhook history | Continue checkout or clear stale pending checkout with audit event. |
| PlatformSync dead letters | failed/dead-letter count, last error, event type | Replay safe events or mark manually resolved with audit. |
| Failed multi-page job | Job/JobStep status, attempts, last error, rate limits | Retry failed steps or cancel job. |
| Notification provider outage | provider status, NotificationAttempt failures | Disable sends, retry later, keep core app working. |
| BigCommerce rate-limit spike | BigCommerce status codes, retry headers, job concurrency | Reduce concurrency, pause jobs, retry safe reads later. |
| DB unavailable | `/api/ready`, Hyperdrive status, Railway/Neon DB health, connection errors | Fail readiness, avoid destructive repair, restore DB if needed. |
| R2 unavailable | artifact routes, R2 provider status, object metadata | Pause snapshot/export/import jobs; keep auth, billing, and read-only routes working. |
| Token decryption failure | TOKEN_ENCRYPTION_KEY version, store token state | Verify key rotation, reauth/reinstall if token cannot be recovered. |

Runbook rules:

- Do not include secrets.
- Include exact diagnostic routes when available.
- Include expected log fields and Sentry tags.
- Include support-safe merchant messaging.

## 6. Backup, Restore, And Disaster Recovery

Define what must be backed up and what can be rebuilt.

Critical app-local data:

- encrypted BigCommerce access tokens
- Store/User/StoreUser membership
- Plan and BillingChange state
- DuplicationLog
- RestorePoint
- AppEvent/AuditEvent where needed for support
- PlatformSyncEvent pending/dead-letter rows
- Job/JobStep state

Recovery expectations:

- Railway Postgres backups are enabled for initial launch.
- Neon restore/PITR plan is documented before any app migration to Neon.
- Restore drills are run before launch and periodically after launch.
- Drizzle migrations are tested against a restored backup.
- RestorePoint payload limits are enforced so backups do not grow unexpectedly.
- Large restore snapshots and job artifacts are stored in R2 with database metadata pointers.
- R2 bucket lifecycle and deletion policies are documented.
- Platform API can be resynced from app-local state for install/subscription/channel/usage
  summaries.
- BigCommerce remains the source of truth for live subscription status.

Disaster recovery questions to answer before launch:

- How recent is the latest restorable DB backup?
- How long does a restore take?
- Which data is lost if the latest backup is restored?
- Which Platform API rows can be rebuilt from Duplicator?
- Which merchant actions must be repeated after restore?
- Who is allowed to trigger restore?
- How are R2 artifacts reconciled if the database is restored to an earlier point in time?
- What is the exact cutover/rollback sequence if the app moves from Railway Postgres to Neon?

## 7. Secrets And Key Rotation

Secrets need an explicit rotation plan.

Secrets to track:

- `CLIENT_SECRET`
- `JWT_KEY`
- `TOKEN_ENCRYPTION_KEY`
- `BC_ACCOUNT_API_TOKEN`
- `PLATFORM_API_TOKEN`
- `RESEND_API_KEY`
- `BREVO_API_KEY`
- `SENTRY_AUTH_TOKEN` or source-map upload token if used
- admin/internal tokens such as `CRON_SECRET` and `ADMIN_API_TOKEN`

Rotation requirements:

- App session JWTs should have short TTL so `JWT_KEY` rotation has bounded impact.
- If `TOKEN_ENCRYPTION_KEY` rotates, use versioned encryption or a deliberate re-encryption
  process.
- Keep old decryption keys only as long as needed for migration.
- Platform and notification tokens can rotate independently because those systems are optional.
- Admin tokens should rotate after staff changes or suspected exposure.
- Redaction lists must include all secret names and common aliases.

Key rotation validation:

- New sessions issue correctly.
- Existing short-lived sessions expire naturally.
- Encrypted BigCommerce tokens can still decrypt or are re-encrypted safely.
- Logs and Sentry do not expose old or new tokens.

## 8. Webhook Dedupe And Replay Ledger

Billing webhooks must be idempotent and replay-safe.

Recommended ledger fields:

```txt
id
provider
eventType
storeHash
subscriptionId
signatureHash
payloadHash
status
attempts
requestId
receivedAt
processedAt
lastError
```

Behavior:

- Verify BigCommerce signed payload before writing business state.
- Store a deterministic hash so duplicate payloads can be detected.
- Treat return URL as navigation only; subscription lookup/webhook is source of truth.
- Allow admin replay for failed verified webhooks.
- Redact payload bodies in logs and diagnostics.
- Record whether a webhook matched a pending BillingChange.

This can start as an internal `BillingEvent`/audit extension if a dedicated webhook table is too
much for the first pass.

## 9. Rate Limit And Backpressure Policy

BigCommerce API behavior should be bounded and observable.

Policy by operation:

- Safe reads can retry with backoff.
- Writes retry only when idempotent or explicitly safe.
- Jobs use bounded concurrency.
- Multi-page copy defaults to sequential or low-concurrency execution.
- Rate-limit headers should influence backoff when available.
- Repeated upstream failures should pause jobs or reduce concurrency.
- UI should show a recoverable/retryable state instead of spinning indefinitely.

Required knobs:

- max BigCommerce request timeout
- max read retries
- max write retries
- job worker batch size
- job worker concurrency
- Platform sync batch size
- Platform sync max attempts
- duplicate payload size limit
- restore point payload size limit

## 10. API Schema And Typed Client Generation

Route contract tests are necessary, but app routes should also have explicit schemas.

Recommended approach:

- Define request and response schemas with Zod or an equivalent typed schema layer.
- Generate repetitive route reference docs from schemas.
- Generate internal SPA client helpers from route contracts where practical.
- Optionally export OpenAPI for internal review.
- Standardize success and error envelopes.
- Include error codes and merchant/support meaning.

Standard error shape:

```ts
type ApiError = {
  error: string
  code: string
  requestId: string
  fields?: Record<string, string>
}
```

Benefits:

- Frontend hooks stop guessing response shapes.
- Contract tests become easier.
- Support docs can explain errors consistently.

## 11. Permissions And Multi-User Roles

Current `StoreUser` membership proves a user belongs to a store. It does not fully model roles.

Future permission model:

- owner
- app admin
- billing manager
- editor
- viewer
- internal admin/support

Rules:

- Billing actions should be limited if BigCommerce exposes reliable role data.
- Product write actions should require at least editor-level authority if role data exists.
- If BigCommerce does not provide enough role detail, fail to a conservative documented default.
- Admin/repair routes are never exposed to merchant users.
- Audit events must include actor type and actor ID.

Do not invent role claims client-side. Roles must come from verified server-side data or internal
admin auth.

## 12. Browser And Embed QA Matrix

Cookieless support must be proven in real embedded contexts.

Required matrix:

- Chrome normal mode
- Chrome incognito
- Safari
- Firefox
- browser with third-party cookies disabled
- privacy-hardened mode where available
- BigCommerce admin iframe launch
- direct-open blocked/relaunch state
- no-cookie launch through `/api/load`
- checkout return into embedded app
- narrow iframe widths where relevant

Smoke flows:

- install
- load
- duplicate page
- billing status
- checkout return
- logout
- uninstall
- no-cookie relaunch

Pass condition:

- Core app flows work without browser cookies.
- Cookie fallback is not implemented for launch-scope auth.

## 13. Performance Budgets

Set budgets before optimizing. Budgets make regressions visible.

Suggested initial targets:

| Area | Target |
| --- | ---: |
| `/api/health` | < 100 ms |
| `/api/ready` | < 500 ms when DB healthy |
| `/api/load` server work before redirect/bootstrap | < 1 s p95 |
| App shell interactive after document load | < 3 s p75 |
| `/api/billing/status` | < 1 s p95 excluding upstream outage |
| `/api/bc/channels` | < 2 s p95 |
| Page snapshot fetch | < 4 s p95 |
| Single duplicate publish | report p50/p95 by widget count |
| Job polling interval | 1-3 s client-side |
| Layout import max payload | explicit size limit |
| Restore point payload | explicit size limit |

Performance logging should include request ID, operation, store hash, channel ID when relevant, and
payload size category where safe.

## 14. SLOs And Alert Thresholds

Define exact thresholds in the monitoring backend before production. Keep thresholds noisy enough
to catch real incidents but not so low that alerts are ignored.

Initial alert set:

| Signal | Initial alert |
| --- | --- |
| `/api/ready` | Sustained readiness failures for the production Worker. |
| Protected route 5xx rate | Spike above normal baseline by route/operation. |
| No-cookie launch failure rate | Failed `/api/load` or bearer bootstrap spike. |
| OAuth state rejection spike | Unexpected increase in expired, mismatched, or replayed state. |
| Billing webhook delay | Oldest unprocessed verified billing webhook exceeds the target window. |
| Stale pending checkout | Checkout state older than the configured support threshold. |
| PlatformSync dead letters | Any dead-lettered event or growing failed count. |
| Webhook dead letters | Any dead-lettered delivery for required webhooks. |
| Job queue age | Oldest queued/running job exceeds target age. |
| Job failure rate | Failed/dead-lettered job spike by kind. |
| BigCommerce rate limits | Rate-limit responses spike by store or operation area. |
| Notification failures | Provider failure spike if notifications are enabled. |

Dashboard slices should include app slug, environment, route/operation, plan tier, job kind,
billing status, and BigCommerce API area. Do not use emails, tokens, checkout URLs, or full payload
IDs as metric labels.

## 15. Data Classification And Privacy

Classify data before logging, syncing, or exposing diagnostics.

| Data | Classification | Handling |
| --- | --- | --- |
| BigCommerce access token | secret | server-only, encrypted at rest, never logged |
| `CLIENT_SECRET` | secret | env-only, never logged |
| app bearer session token | secret | browser memory/sessionStorage, never logged |
| session cookie | secret | not used for launch-scope auth; legacy/migration only if a future app explicitly needs it |
| signed payload JWT | secret | verify server-side, redact everywhere |
| checkout nonce | secret | redact everywhere |
| checkout URL | sensitive | avoid logs/admin output unless needed and redacted |
| email address | personal data | avoid logs; expose only when support requires it |
| store hash | tenant identifier | safe in logs/Sentry with policy approval |
| user ID | actor identifier | safe for audit; no email needed |
| widget payload | merchant content | do not log full payload |
| billing IDs | sensitive operational data | admin diagnostics only |
| AppEvent metadata | operational data | schema-limited and size-limited |
| Platform sync payload | operational/sensitive | redacted diagnostics only |

## 16. Release Gates

Do not launch until these gates pass.

Required gates:

- `pnpm validate:app duplicator` passes.
- BigCommerce Marketplace standards checklist is complete with evidence or explicit
  not-applicable reasons.
- `docs/standards.evidence.json` validates and all evidence paths exist.
- Marketplace submission runbook is complete and blockers are resolved.
- Full typecheck passes.
- Unit and route contract tests pass.
- No-cookie browser smoke passes.
- OAuth state replay/expiry tests pass.
- BigCommerce sandbox install/load/uninstall passes.
- Billing checkout/return/webhook passes.
- Webhook registration, delivery, replay, and dead-letter tests pass for declared webhooks.
- Admin diagnostics require internal auth.
- Admin repair actions write audit events.
- Tenant isolation tests pass for repositories and R2 ownership checks.
- Accessibility and embedded browser QA matrix pass.
- Sentry scrubber verified against auth, billing, uninstall, and bearer token fields.
- Logs do not expose secrets, emails, checkout nonces, signed payloads, or full widget payloads.
- PlatformSync dead-letter and replay tested.
- Webhook delivery dead-letter and replay tested.
- Job creation/polling/worker/cancel/retry tested if jobs are enabled.
- Build/migrate separation verified; `build` does not apply migrations.
- Drizzle migration status/checks are clean.
- Rollback steps documented.
- Runbooks for auth, billing, outbox, DB, notifications, and jobs exist.
- Backup restore drill completed or explicitly scheduled before production launch.
- Day-one readiness evidence complete for all launch-blocking categories.
- Support operations, legal/privacy, security questionnaire, release management, DR, Marketplace
  reviewer package, and enterprise posture docs are complete or explicitly not applicable.

## 17. Day-One Operational Package

Every app should include an operational package before production launch. These files live under
`apps/<app>/docs/readiness/` so support, product, legal, and engineering can review launch state
without reading implementation notes.

Required readiness docs:

| File | Required contents |
| --- | --- |
| `qa-matrix.md` | environments, browsers, devices, iframe, no-cookie, accessibility, performance, and regression coverage |
| `support-operations.md` | support contacts, SLAs, ticket flow, escalation, request ID lookup, support dashboard use, and repair boundaries |
| `legal-privacy-compliance.md` | Terms, Privacy Policy, data inventory, data classification, retention, deletion, export, subprocessors, privacy requests, and DPA posture |
| `security-questionnaire.md` | encryption, secrets, token handling, tenant isolation, access control, scans, incident response, backups, logging, privacy, and retention evidence |
| `release-management.md` | release owner, required checks, versioning, migration/rollback, hotfix process, release notes, smoke checks, and post-release review |
| `marketplace-reviewer-package.md` | listing copy, screenshots, reviewer account, demo store data, walkthrough, billing flow notes, install/load/uninstall/reinstall steps, known limitations, and support links |
| `disaster-recovery.md` | RTO, RPO, backup cadence, restore drill, R2 metadata reconciliation, token recovery, incident roles, and Railway-to-Neon cutover/rollback |
| `enterprise-readiness.md` | supported launch posture, deferred SSO/RBAC notes, audit export, data export/delete, DPA, subprocessors, data residency, and procurement answers |

Validation rules:

- Unknown launch-blocking items stay `blocked` until proven.
- Not-applicable items must have product-specific reasons.
- Marketplace submission cannot proceed until Marketplace-blocking items pass.
- Enterprise-only items can be marked `future`, but tenant/user/admin architecture must not block
  later enterprise support.

## 18. Documentation And Ownership

Each production-readiness area should have an owner before launch:

- auth/cookieless launch
- billing lifecycle
- Platform sync/outbox
- notifications/CRM
- observability/logs/Sentry
- admin repair
- jobs
- migrations
- backups
- release validation
- Marketplace submission evidence
- standards evidence ownership
- support operations
- legal/privacy compliance
- security questionnaire
- Marketplace reviewer package
- enterprise-readiness posture

Update durable workspace patterns in `knowledge/` when these become cross-app defaults. Keep
Duplicator-specific product behavior in `apps/duplicator/docs/`.
