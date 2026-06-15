# Day-One Readiness Master Checklist

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `bigcommerce-standards-checklist.md`, `standards-evidence-schema.md`, `production-readiness-and-rollout.md`, `marketplace-submission-runbook.md`, `rebuild-checklist.md`, `knowledge/bootstrap/new-bigcommerce-app.md`

## Purpose

This checklist converts the full app-readiness checklist set into launch gates for every Arcane &
Pillar BigCommerce app. BigCommerce technical compliance is necessary but not sufficient. A new app
is not ready from day one unless it is also supportable, legally reviewable, observable,
recoverable, releasable, and Marketplace-review ready.

Use this document for Duplicator and every future app. App-specific docs may mark a requirement
`not_applicable`, but only with a clear reason and an owner. Unknown status is a launch blocker.

## Readiness Rule

Every generated app must ship with:

- `docs/bigcommerce-standards-checklist.md` or a generated equivalent.
- `docs/standards.evidence.json` containing all launch-gated readiness categories.
- `docs/readiness/` evidence files for QA, security, billing, support, legal, release, and
  Marketplace review.
- `pnpm validate:app <name>` checks that fail on missing required evidence, missing not-applicable
  reasons, stale file paths, or launch-gated blockers.

## Evidence Levels

| Level | Meaning |
| --- | --- |
| `launch_blocking` | Must be passed or explicitly not applicable before production launch. |
| `marketplace_blocking` | Must be passed or explicitly not applicable before Marketplace submission. |
| `enterprise_blocking` | Required before selling to enterprise/procurement-heavy merchants. |
| `operational` | Required for supportability after launch; missing items need an owner and due date. |
| `future` | Deliberately deferred, with architecture hooks preserved. |

## 1. Evidence And Validation

- [ ] `launch_blocking` Expand `docs/standards.evidence.json` beyond technical BigCommerce
      standards so it covers all readiness categories in this file.
- [ ] `launch_blocking` Each evidence item records `status`, `level`, `owner`, `sourceChecklist`,
      `applicability`, `evidence`, `reason`, `reviewCadence`, and `lastVerified`.
- [ ] `launch_blocking` Every `not_applicable` item includes a product-specific reason, not a
      generic "not used" note.
- [ ] `launch_blocking` `pnpm validate:app <name>` validates evidence paths, stale references,
      generated docs, env examples, callback URLs, readiness docs, Marketplace assets, and launch
      blockers.
- [ ] `operational` Add a per-app readiness scorecard that support, engineering, and product can
      review before release.

## 2. Architecture And Shared Platform

- [ ] `launch_blocking` Architecture decisions exist for tenant model, auth/session, database
      provider, R2 storage, webhook lifecycle, job runtime, billing lifecycle, observability, and
      release strategy.
- [ ] `launch_blocking` Architecture diagrams exist for install/auth, load/session, billing,
      webhook/job processing, tenant isolation, support/admin repair, and deployment topology.
- [ ] `launch_blocking` Shared package boundaries prevent app-to-app imports and keep auth,
      billing, jobs, storage, BigCommerce clients, observability, and validation reusable.
- [ ] `launch_blocking` App extensions and future feature modules use manifest-declared contracts
      for routes, jobs, webhooks, entitlements, events, docs, and tests.
- [ ] `operational` Dependency risk review exists for BigCommerce APIs, Cloudflare, Railway, Neon,
      R2, email/CRM, Sentry/logging, and analytics.
- [ ] `operational` Technical debt register captures accepted shortcuts, owner, risk, and removal
      target.

## 3. Tenant, Multi-Store, Multi-User, And MSF

- [ ] `launch_blocking` Tenant hierarchy is documented: platform account, BigCommerce store,
      channel/storefront, app installation, app user, internal support actor.
- [ ] `launch_blocking` Tenant isolation covers database rows, repositories, queues, cache keys,
      R2 keys, audit logs, AppEvent rows, Platform sync payloads, admin diagnostics, and reports.
- [ ] `launch_blocking` Multiple BigCommerce stores can be installed by the same merchant identity
      without data leakage.
- [ ] `launch_blocking` Removed users lose access without uninstalling the store.
- [ ] `launch_blocking` Storefront/channel behavior is documented per feature as supported,
      global-store-scoped, channel-scoped, or not applicable.
- [ ] `launch_blocking` Channel-specific billing, entitlements, copy behavior, links, widgets,
      and settings are tested where the app touches storefront content.
- [ ] `future` Agency/delegated-admin and subscription-transfer flows are designed so the tenant
      model can support them later.

## 4. Auth, Session, And Embedded Experience

- [ ] `launch_blocking` App is cookieless-only for production launch, API, billing, and product
      flows.
- [ ] `launch_blocking` OAuth state is hashed, persisted, short-lived, one-time-use, and tested for
      missing, expired, mismatched, and replayed state.
- [ ] `launch_blocking` Bearer app sessions are short-lived and revocable or bounded by session
      version/expiry.
- [ ] `launch_blocking` BigCommerce access tokens remain server-side, encrypted at rest, and
      excluded from browser storage, logs, R2, generated docs, and diagnostics.
- [ ] `launch_blocking` Embedded iframe behavior supports refresh, deep links, back/forward,
      direct-open blocked state, checkout return, dynamic resizing or iframe-safe scrolling, and
      third-party cookies disabled.
- [ ] `launch_blocking` Internal admin access uses MFA/SSO or a documented secure internal identity
      path before mutating repair routes are enabled.

## 5. API, BigCommerce Access, And Data Consistency

- [ ] `launch_blocking` BigCommerce API usage prefers V3 APIs and documents any exception.
- [ ] `launch_blocking` Every BigCommerce call uses request ID propagation, timeout policy,
      redacted typed errors, retry/backoff where safe, and per-store write concurrency limits.
- [ ] `launch_blocking` Cursor/page pagination exists for large lists touched by the app.
- [ ] `launch_blocking` Reconciliation jobs exist for install/load state, billing, declared
      webhooks, Platform sync, and long-running jobs.
- [ ] `launch_blocking` Product/order/customer sync checklist items are implemented only when the
      app declares those scopes; otherwise they are explicitly `not_applicable`.
- [ ] `operational` Large-store tests cover the relevant object types at 10,000+ entities where
      BigCommerce APIs can return that scale.

## 6. Billing

- [ ] `marketplace_blocking` BigCommerce Unified Billing plan IDs, product levels, plan names,
      prices, trial settings, and intervals match the app billing catalog, UI, docs, and
      Marketplace listing.
- [ ] `marketplace_blocking` Tests cover free install, paid install, trial start, trial expiry,
      upgrade, downgrade/scheduled downgrade, cancellation, checkout return, webhook replay,
      pending checkout continue/clear, reinstall after cancellation, and data preservation.
- [ ] `marketplace_blocking` BillingChange and BillingTimelineEvent/audit history explain every
      merchant-visible billing state.
- [ ] `marketplace_blocking` Billing repair tools can resync subscription state, clear stale
      pending checkout, and show support-safe diagnostics.
- [ ] `marketplace_blocking` Channel-discount billing and usage-based billing are either fully
      tested or marked `not_applicable` with product reasoning.

## 7. Webhooks, Jobs, And Background Work

- [ ] `launch_blocking` Declared webhooks are manifest-driven and include registration, duplicate
      prevention, verified delivery, idempotency, retry, dead-letter, replay, and admin
      diagnostics.
- [ ] `launch_blocking` Job runtime supports DB-backed source of truth, Cloudflare Queues dispatch,
      cron lease recovery, retries, cancellation, progress, pause states, and admin retry.
- [ ] `launch_blocking` Browser close/resume is supported for merchant-visible long-running jobs.
- [ ] `launch_blocking` Queue depth, stale jobs, dead letters, missed cron, and BigCommerce
      rate-limit pause states have alerts and runbooks.
- [ ] `operational` Load tests cover expected queue and webhook volume for the app's declared
      workload.

## 8. Security

- [ ] `launch_blocking` Security owner, backup owner, security contact, and review cadence are
      documented.
- [ ] `launch_blocking` CSP, HSTS, TLS, frame ancestors, callback URL validation, input
      validation, XSS, CSRF, SQL injection, and SSRF protections are implemented or explicitly not
      applicable.
- [ ] `launch_blocking` File upload/import paths validate type, size, schema, checksum, tenant
      ownership, and malware-scan policy where applicable.
- [ ] `launch_blocking` Secret scanning, dependency scanning, and vulnerability review are part of
      CI/release gates.
- [ ] `launch_blocking` Database access, provider dashboards, admin repair routes, Cloudflare, R2,
      Railway, Neon, and notification providers follow least privilege.
- [ ] `marketplace_blocking` BigCommerce security questionnaire evidence pack is ready before
      submission.

## 9. Observability And Supportability

- [ ] `launch_blocking` Structured logs include request ID, store hash, app slug, environment,
      route, operation, status, duration, job ID, billing state, and BigCommerce API area where
      safe.
- [ ] `launch_blocking` Distributed tracing or correlation links cover Hono routes, BigCommerce
      calls, jobs, webhooks, billing, R2, Platform sync, notifications, AppEvent, and Sentry.
- [ ] `launch_blocking` Dashboards exist for engineering, support, billing, operations, and
      executive/product health.
- [ ] `launch_blocking` Alerts exist for auth failure spikes, no-cookie launch failures, billing
      failures, webhook dead letters, job stalls, PlatformSync dead letters, DB latency, R2
      failures, BigCommerce rate limits, notification failures, and elevated 5xx.
- [ ] `launch_blocking` Internal admin/support view supports merchant lookup, install state,
      billing state, request ID search, job history, webhook/outbox/DLQ status, AppEvent timeline,
      and audited repairs.
- [ ] `operational` Monthly dashboard, alert, incident, and capacity reviews are assigned.

## 10. QA, Accessibility, And Performance

- [ ] `launch_blocking` QA matrix covers local, staging, production, BigCommerce sandbox, Chrome,
      Safari, Firefox, incognito/private windows, cookies disabled, desktop, tablet, mobile, narrow
      iframe, and text scaling.
- [ ] `launch_blocking` Browser smoke tests cover install, load, direct-open blocked state,
      refresh, deep link, back/forward, checkout return, logout, uninstall, reinstall, and core
      product flows.
- [ ] `launch_blocking` Accessibility checks cover keyboard navigation, visible focus, ARIA where
      needed, form errors, modals/drawers, contrast, zoom, and no overlapping/clipped text.
- [ ] `launch_blocking` Performance budgets exist for health, readiness, load, app shell, billing
      status, channel/page APIs, job polling, imports/exports, and restore operations.
- [ ] `operational` Regression suite includes success, empty, loading, locked, error, and
      permission-denied states for every merchant-facing route.

## 11. Backup, Restore, DR, And Release Management

- [ ] `launch_blocking` RTO and RPO targets are documented before production launch.
- [ ] `launch_blocking` Railway Postgres backups, restore drill, Drizzle migration check,
      encrypted token decryption check, R2 metadata reconciliation, and rollback drill pass before
      launch.
- [ ] `launch_blocking` Railway-to-Neon migration and rollback path is documented per app.
- [ ] `launch_blocking` Release process includes protected branches, required PR checks, version
      tags, release notes, migration plan, rollback plan, feature flag cleanup, smoke checks, and
      post-release review.
- [ ] `operational` Incident response includes severity levels, owner rotation, customer
      communication templates, status page process, and post-incident review.

## 12. Legal, Privacy, And Compliance

- [ ] `marketplace_blocking` Public Terms of Service, Privacy Policy, support contact, and security
      contact are linked from website, app docs, and Marketplace assets.
- [ ] `marketplace_blocking` Data inventory documents merchant data, store data, user data,
      billing data, operational logs, analytics data, support data, and artifacts.
- [ ] `marketplace_blocking` Data classification covers public, internal, confidential,
      restricted/PII, secrets, merchant content, billing IDs, AppEvent metadata, and support notes.
- [ ] `marketplace_blocking` Retention, deletion, export, account closure, and reinstall data
      behavior are documented.
- [ ] `enterprise_blocking` DPA template, subprocessors list, data residency posture, and privacy
      request workflow exist before enterprise procurement.

## 13. Marketplace And Reviewer Package

- [ ] `marketplace_blocking` Marketplace copy includes app name, category, tagline, short
      description, long description, feature list, keywords, pricing, trial details, support URL,
      docs URL, privacy URL, and terms URL.
- [ ] `marketplace_blocking` Visual assets include icon, screenshots, hero/feature graphics, and
      demo video where useful.
- [ ] `marketplace_blocking` Reviewer package includes test account, demo store data, walkthrough,
      billing flow notes, install/load/uninstall/reinstall steps, known limitations, support
      contact, and request ID guidance.
- [ ] `marketplace_blocking` Listing claims, screenshots, docs, pricing, plan names, and actual
      app behavior match.
- [ ] `marketplace_blocking` Rejection-prevention checks pass: no blank screen, no redirect loop,
      no broken routes, no cookie-only flows, no leaked tokens, no misleading claims, and clean
      uninstall.
- [ ] `operational` Screenshot/docs/pricing maintenance process exists for future releases.

## 14. Enterprise Readiness Hooks

- [ ] `future` Enterprise posture doc states what is supported at launch and what is intentionally
      deferred.
- [ ] `enterprise_blocking` Audit log export, data export/delete, DPA/security questionnaire,
      support SLA, procurement answers, and privacy/security contacts are ready before enterprise
      sales.
- [ ] `future` SSO/SAML/OIDC and advanced RBAC can be deferred, but tenant/user/admin models must
      not block them.
- [ ] `future` Data residency, dedicated database, and higher-isolation hosting paths are recorded
      as future architecture options.

## 15. Duplicator-Specific Day-One Requirements

- [ ] `launch_blocking` Demo store includes representative pages, widgets, layouts, channels, and
      restore scenarios for QA and Marketplace review.
- [ ] `launch_blocking` Duplicator tests cover duplicate, full overwrite, merge, smart merge,
      widget editor save, rearrange save, multi-page job, layout export/import, history, restore,
      billing gates, and downgrade behavior.
- [ ] `launch_blocking` Layout import validates file type, size, schema version, checksum, tenant
      ownership, widget-template mapping, region compatibility, and malformed JSON.
- [ ] `launch_blocking` R2 artifact lifecycle covers restore snapshots, layout exports/imports,
      debug bundles, cleanup, missing artifact behavior, and DB restore reconciliation.
- [ ] `launch_blocking` MSF/channel behavior is explicit for copy source, destination channel,
      Page Builder links, widget placement, and channel billing limits.
- [ ] `marketplace_blocking` Duplicator reviewer walkthrough covers one successful duplicate, one
      layout export/import, one restore, one billing upgrade path, and one unsupported/locked
      state.

## Maintenance

When any checklist source changes, update this file, `standards-evidence-schema.md`,
`rebuild-checklist.md`, `production-readiness-and-rollout.md`,
`marketplace-submission-runbook.md`, and `knowledge/bootstrap/new-bigcommerce-app.md` in the same
task. Day-one readiness is a shared app contract, not a Duplicator-only note.
