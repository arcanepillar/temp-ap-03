# 15. Observability And Metrics

## Goal

Add request IDs, structured logs, Sentry context, AppEvents, audit events, and metrics.

## Why This Exists

Support and debugging need one traceable path through Worker, app routes, DB, BigCommerce,
Platform API, jobs, and notifications.

Day-one operations also need dashboards that support, engineering, billing, product, and operations
can read without querying the database directly.

## Learn Before Coding

- Difference between logs, Sentry, AppEvents, audit events, and metrics.
- Low-cardinality metric labels.
- Redaction and privacy rules.
- Request ID propagation.

## Required Signals

```txt
request started/completed
auth success/failure
no-cookie launch success/failure
OAuth state rejection/replay count
protected action latency/error
BigCommerce API latency/error/rate-limit
job queue age/duration/failure
billing checkout return delay
billing webhook processing delay
stale pending checkout count/age
webhook delivery success/failure/dead-letter count
outbox pending/dead-letter count
notification send/failure count
support dashboard lookup success/failure
readiness and restore drill status
```

## Required Dashboards

```txt
engineering route/error/rate-limit dashboard
support merchant lookup dashboard
billing lifecycle dashboard
operations readiness/job/webhook/outbox dashboard
product/executive install, activation, conversion, and retention dashboard
```

## Acceptance Criteria

- Every response includes `x-request-id`.
- Logs include route, operation, request ID, status, duration.
- Sentry tags include request ID, route, operation, app slug, environment.
- AppEvents include request ID and event schema.
- Metrics do not use high-cardinality or sensitive labels.
- Alert thresholds exist for no-cookie launch failures, OAuth state rejection spikes, webhook dead
  letters, stale pending checkout age, job queue age, PlatformSync dead letters, and
  BigCommerce rate-limit spikes.
- Engineering, support, billing, operations, and product dashboards exist or have explicit
  not-applicable reasons.
- Monthly dashboard, alert, incident, and capacity review owners are assigned.

## Verification

```bash
pnpm --filter duplicator test -- observability
pnpm --filter @arcane/logger test
pnpm --filter @arcane/metrics test
```

## Codex Review Questions

- When should a fact be a metric instead of a log?
- What labels are unsafe for metrics?
- How does request ID reach BigCommerce calls?
- What is the difference between AppEvent and AuditEvent?
