# 07. Typed API Contracts

## Goal

Define API contracts before route handlers and client hooks depend on them.

## Why This Exists

Typed contracts keep server validation, client fetchers, generated docs, tests, and error envelopes
aligned. They also make each API understandable before implementation.

## Learn Before Coding

- Schema-first API design.
- Standard error envelopes.
- How request validation protects BigCommerce calls.
- Why generated fetchers reduce frontend/backend drift.

## Package

```txt
packages/api-contracts/
```

## Contract Shape

Each route contract should define:

```txt
method
path
auth requirement
feature key
operation name
params schema
query schema
body schema
success response schema
error codes
event/audit behavior
generated client name
```

## Contract Inventory

```txt
GET /api/session
GET /api/platform/context
GET /api/plan

GET /api/billing/status
POST /api/billing/checkout
POST /api/billing/schedule-change
POST /api/billing/apply-scheduled-change
POST /api/billing/cancel-scheduled-change
POST /api/billing/cancel
POST /api/billing/free-channel
POST /api/billing/clear-pending-checkout
POST /api/billing/webhook
POST /api/webhooks/bigcommerce

GET /api/bc/channels
PATCH /api/bc/channels/activate
GET /api/bc/entities
GET /api/bc/pages
POST /api/bc/pages
GET /api/bc/regions
GET /api/bc/widget-templates
GET /api/bc/page-snapshot
POST /api/bc/duplicate

GET /api/layouts/export
POST /api/layouts/import

GET /api/history
GET /api/restore
POST /api/restore/create
POST /api/restore/:id/apply

POST /api/jobs
GET /api/jobs/:id
POST /api/jobs/:id/cancel
POST /api/internal/jobs/run

GET /api/admin/store/:storeHash
GET /api/admin/store/:storeHash/session
GET /api/admin/store/:storeHash/billing
POST /api/admin/store/:storeHash/billing/clear-pending
GET /api/admin/store/:storeHash/webhooks
POST /api/admin/store/:storeHash/webhooks/resync
GET /api/admin/jobs/:id
POST /api/admin/jobs/:id/retry
GET /api/admin/events
GET /api/admin/outbox/failed
POST /api/admin/outbox/:id/retry
POST /api/admin/webhooks/:id/replay

GET /api/health
GET /api/ready
```

`POST /api/restore/create` is optional for launch, but include its contract now if manual restore
points are part of the first build.

Internal and admin routes still need contracts. They should be generated into internal docs and
test fixtures, not exposed as merchant-facing API documentation.

`POST /api/jobs` is generic. Product workflows identify themselves with body fields such as
`kind: "multipage.copy"`, an idempotency key, and workflow-specific parameters. Do not create
a workflow-specific multipage job creation route for the initial build.

`POST /api/webhooks/bigcommerce` is the default shared webhook receiver. Manifest-declared
webhooks should generate route contracts, handler contracts, idempotency tests, admin diagnostics,
and standards evidence.

## Acceptance Criteria

- Route handlers parse through contracts.
- Client hooks use generated or contract-backed fetchers.
- Errors include `{ error, code, requestId }`.
- Generated docs list every API route.
- `validate:app` fails on routes without contracts.
- `validate:app` fails when manifest-declared webhooks lack contracts, verification tests,
  idempotency strategy, replay docs, or standards evidence.
- Product pages have no untyped fetches or hand-built response assumptions.

## Verification

```bash
pnpm --filter @arcane/api-contracts test
pnpm validate:app duplicator
pnpm --filter duplicator test -- contracts
```

## Codex Review Questions

- What changes when the response schema changes?
- Where should field-level validation errors appear?
- Which contracts are public, protected, internal, or admin-only?
- How does the contract connect to `protectedAction()`?
