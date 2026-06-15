# 14. Admin Diagnostics And Repair

## Goal

Build internal diagnostics and audited repair routes for support.

## Why This Exists

When merchants hit billing, auth, job, outbox, or BigCommerce failures, support needs a safe way to
inspect and repair state without direct database edits.

This phase also creates the support dashboard contract used by the day-one readiness checklist.
Support should be able to answer "what happened to this merchant?" with a store hash, request ID,
job ID, billing ID, or AppEvent timeline without seeing secrets or direct database credentials.

## Learn Before Coding

- Internal admin auth.
- Redaction rules.
- Audit event requirements.
- Read-only diagnostics before repair actions.

## Modules

```txt
store lookup
request ID search
session diagnostics
install diagnostics
billing timeline
pending checkout repair
PlatformSync outbox replay
job inspector
notification attempts
AppEvent viewer
store resync
webhook registration diagnostics
webhook delivery replay
```

## Routes

```txt
GET /api/admin/store/:storeHash
GET /api/admin/search?requestId=
GET /api/admin/store/:storeHash/session
GET /api/admin/store/:storeHash/billing
POST /api/admin/store/:storeHash/billing/clear-pending
GET /api/admin/jobs/:id
POST /api/admin/jobs/:id/retry
POST /api/admin/outbox/:id/retry
GET /api/admin/store/:storeHash/webhooks
POST /api/admin/store/:storeHash/webhooks/resync
POST /api/admin/webhooks/:id/replay
GET /api/admin/events
```

## Acceptance Criteria

- Admin routes require internal auth.
- Responses are redacted.
- Repair actions require confirmation fields.
- Every repair writes AuditEvent/AppEvent with request ID.
- Product-specific repair mutations are isolated from shared admin shell.
- Webhook resync/replay routes require internal auth, redacted metadata, and audit events.
- Support dashboard can find install/session/billing/job/webhook/outbox/AppEvent context by store
  hash or request ID.
- Admin documentation explains which support actions are allowed, which require engineering, and
  which are never safe.

## Verification

```bash
pnpm --filter duplicator test -- admin
pnpm --filter duplicator test -- audit
pnpm validate:app duplicator
```

## Codex Review Questions

- Which admin routes are read-only?
- Which admin routes mutate state?
- What does a good audit event include?
- What must never appear in an admin response?
