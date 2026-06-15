# 10. Jobs Runtime

## Goal

Create the shared DB-backed job runtime and use it for long-running workflows.

## Why This Exists

Bulk workflows must survive browser close, support retries, expose progress, respect BigCommerce
rate limits, and be visible to admin/support tooling.

## Learn Before Coding

- Job versus job step.
- Lease and heartbeat patterns.
- Idempotency keys.
- Retryable versus terminal failures.
- Per-store concurrency.
- Cloudflare Queues as dispatch, with DB rows as source of truth.

## Package

```txt
packages/jobs/
```

## App Files

```txt
apps/duplicator/src/server/routes/jobs.ts
apps/duplicator/lib/jobs/
apps/duplicator/lib/repositories/jobs.ts
```

## Job States

```txt
queued
running
waiting
succeeded
failed
cancelled
dead_lettered
```

## Step States

```txt
pending
leased
running
retry_wait
succeeded
failed
skipped
cancelled
```

## Routes

```txt
POST /api/jobs
GET /api/jobs/:id
POST /api/jobs/:id/cancel
POST /api/internal/jobs/run
POST /api/admin/jobs/:id/retry
```

`POST /api/jobs` request shape:

```txt
kind
idempotencyKey
parameters
```

For multi-page copy:

```txt
kind: multipage.copy
parameters:
  channelId
  sourceTemplate
  sourceEntityId
  destinationTemplate
  destinationEntityIds[]
  copyOptions
```

Do not add a workflow-specific multipage job creation route for launch. Job handlers are selected
by `kind`.

## Execution Backend

Initial backend:

- Postgres `Job` and `JobStep` rows are the source of truth.
- Cloudflare Queues dispatch job-step execution.
- The queue consumer leases steps from Postgres before performing BigCommerce writes.
- `POST /api/internal/jobs/run` remains available for local development, cron-triggered lease
  recovery, and manual support recovery. It must require `CRON_SECRET`.
- Cron sweeps recover expired leases and enqueue retryable work.
- Missed cron detection records the last successful sweep and alerts when lease recovery is stale.
- BigCommerce rate-limit spikes can pause or delay per-store jobs without losing progress.
- Queue depth, oldest queued age, dead-letter count, and failed-step count are visible in admin
  diagnostics and observability dashboards.

## Acceptance Criteria

- Job creation is protected and entitlement-aware.
- Worker routes require `CRON_SECRET`.
- Jobs are store-scoped.
- Job creation is idempotent for a repeated `kind + idempotencyKey + storeHash`.
- Queue dispatch never becomes the source of truth; DB state controls retries and completion.
- Retry policy is explicit.
- Cancellation is safe.
- Admin can inspect, retry, or cancel jobs with audit records.
- Browser close/resume works for merchant-visible jobs.
- Dead-lettered jobs have support-safe error metadata and a documented retry/resolve path.
- Load-test notes exist for expected bulk workflow size and queue volume, or a product-specific
  not-applicable reason is recorded.

## Verification

```bash
pnpm --filter @arcane/jobs test
pnpm --filter duplicator test -- jobs
pnpm --filter duplicator test -- internal-routes
```

## Codex Review Questions

- What makes a job step idempotent?
- How are stuck leases recovered?
- What should happen when BigCommerce rate limits a worker?
- Which job failures should be visible to the merchant?
