# 16. Tests And App Validation

## Goal

Build the test suite and `validate:app` checks that keep future apps consistent.

## Why This Exists

The monorepo should fail fast when an app misses env docs, route contracts, feature gates,
entitlements, admin auth, request IDs, generated docs, BigCommerce Marketplace standards evidence,
day-one readiness evidence, or provider bindings.

## Learn Before Coding

- Unit versus route versus browser tests.
- Contract tests.
- Scenario test kit fixtures.
- Validation as architecture enforcement.

## Test Layers

```txt
package unit tests
Hono route tests
repository tests
contract tests
scenario tests
browser smoke tests
validate:app checks
```

## Launch-Blocking Coverage Matrix

| Area | Required coverage |
| --- | --- |
| Cookieless auth | Install, load, token bootstrap, token refresh, invalid JWT, expired session, direct open to `/launch-required`, uninstall. |
| OAuth state | State generation, hashed storage, expiry, one-time consumption, missing/mismatched/replayed state rejection, redacted logs. |
| Request lifecycle | `x-request-id` generated/preserved, returned in headers, included in logs/events/outbox/job rows, propagated to BigCommerce client. |
| Tenant isolation | Tenant-owned repository methods require `TenantScope`, cross-store reads fail, R2 keys include app/store ownership, composite indexes include tenant scope. |
| Entitlements | Every feature key across Free, Starter, Pro, Plus; channel access; billing status blocks; pending checkout blocks. |
| Billing | Checkout quote, hosted checkout start, return success/abandoned, webhook reconciliation, pending checkout continue/clear, scheduled downgrade, channel reduction, cancellation. |
| Webhook lifecycle | Manifest declaration, registration, invalid signature rejection, duplicate delivery idempotency, retry/dead-letter, admin replay audit. |
| Content APIs | Channels, activation, entities, pages, page creation, snapshots, regions, widget templates, stale/deleted BigCommerce data, rate limits. |
| Duplicate | Full overwrite, destination page creation, merge, smart merge, selective widgets, `finalRegions`, SEO warning, restore point capture, free quota, free channel lock, idempotency. |
| Editor/Rearrange | Draft conversion, add/remove/move/reorder, unsupported region validation, save through duplicate route, in-place restore point capture. |
| Multi-page jobs | Job creation, step execution, progress polling, partial failure, retry, cancel, browser-close resume, rate-limit delay. |
| Layouts | Export schema/checksum, import validation, cross-store widget-template mapping, region reconciliation, malformed JSON, large R2 artifact. |
| History/Restore | Paginated history, channel scoping, restore list, apply restore, expired/missing artifact, downgrade after restore point creation. |
| Admin/repair | Admin auth, redacted store diagnostics, billing repair, pending checkout repair, job retry, outbox retry, audit events. |
| Notifications/platform sync | Best-effort sends, failed notification recording, outbox retry, dead-letter threshold, health/admin failed counts. |
| Marketplace standards | Tenant isolation, OAuth lifecycle, embedded no-cookie launch, API/version/rate-limit rules, webhooks, security, billing, jobs, storage, logging, monitoring, performance, accessibility, multi-storefront, and deployment evidence. |
| Day-one readiness | QA matrix, support operations, legal/privacy compliance, security questionnaire, release management, Marketplace reviewer package, disaster recovery, enterprise posture, and app-specific evidence. |
| Accessibility | Keyboard navigation, focus management, form labels/errors, drag alternatives, contrast, zoom, narrow iframe widths, no overlapping UI. |
| Production readiness | Env validation, Worker bindings, Hyperdrive/R2 unavailable states, Railway-to-Neon migration runbook, rollback docs. |

## Required `validate:app` Checks

- app manifest exists
- env contract exists
- Worker bindings are documented
- Hyperdrive and R2 bindings exist
- BigCommerce callbacks are documented
- routes have contracts
- protected routes use guards
- tenant-owned repositories require `TenantScope`
- OAuth state model and replay tests exist
- features have gates/docs/tests
- events have schemas
- billing entitlements map to catalog
- manifest-declared webhooks have registration, verification tests, idempotency strategy,
  dead-letter behavior, admin replay, and standards evidence
- admin routes require internal auth
- BigCommerce Marketplace standards checklist exists and required items have evidence or explicit
  not-applicable reasons
- `docs/standards.evidence.json` exists, validates against the standards evidence schema, and all
  evidence paths exist
- `docs/readiness/` exists with QA, support, legal/privacy, security questionnaire, release,
  Marketplace reviewer, disaster recovery, and enterprise posture files
- day-one readiness categories exist in `docs/standards.evidence.json`
- launch-blocking readiness items are passed or explicitly not applicable
- Marketplace-blocking readiness items are passed before submission
- not-applicable readiness items include product-specific reasons
- legal/privacy links, support links, reviewer package, release plan, security questionnaire, and
  DR restore evidence exist for Marketplace-bound apps
- build and migrate tasks are separate and no `build` script applies migrations
- accessibility tests or manual evidence exist for launch routes
- generated docs are current

## Browser Smoke Tests

```txt
install
load
no-cookie launch
billing status
duplicate page
duplicate full overwrite
duplicate create destination page
editor save
rearrange save
multi-page job progress
layout export/import
history filter
restore apply
job progress
checkout return
pending checkout repair
logout
launch-required direct open
```

Browser smoke tests should use fake BigCommerce responses for CI and a separate manual/live
checklist for sandbox stores. Live BigCommerce tests should be narrow because they are slower,
rate-limited, and can leave real store content behind.

## Acceptance Criteria

- CI can run package tests and app tests.
- Scenario tests do not require live BigCommerce for common failures.
- No-cookie browser smoke test is launch-blocking.
- `pnpm validate:app duplicator` passes.
- BigCommerce Marketplace standards checklist has evidence for all required launch items.
- `docs/standards.evidence.json` is complete for all required standards and conditional standards
  have evidence or not-applicable reasons.
- Day-one readiness evidence is complete for launch-blocking categories.
- `docs/readiness/` files exist and are linked from the evidence file.
- Each merchant-facing route has at least one success-path and one locked/error-state test.
- Each destructive workflow verifies restore/audit/event behavior.
- Admin and internal routes are tested for auth failure as well as success.

## Verification

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm validate:app duplicator
pnpm --filter duplicator test:e2e
```

## Codex Review Questions

- Which failures require live BigCommerce and which can be faked?
- What does `validate:app` catch that TypeScript cannot?
- What tests should block launch?
- What should be added to the scenario test kit after a production bug?
