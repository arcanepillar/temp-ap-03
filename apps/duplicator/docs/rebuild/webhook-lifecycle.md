# Webhook Lifecycle Plan

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `bigcommerce-standards-checklist.md`, `billing-plans-gating.md`, `app-lifecycle-platform.md`, `platform-notifications-observability.md`

## Purpose

This plan defines how BigCommerce webhooks should be registered, verified, processed, retried, and
replayed across all apps. Billing webhooks are product-critical, but future apps may also need
store, product, order, widget, customer, or channel webhooks.

## Default Rule

Declare webhooks in `arcane.app.config.ts`. Generated apps should create registration, processing,
test fixtures, admin diagnostics, and standards evidence from that manifest.

## Manifest Shape

```ts
webhooks: [
  {
    key: "billing.subscription.updated",
    scope: "store/subscription/updated",
    route: "/api/webhooks/bigcommerce",
    required: true,
    idempotency: "eventId",
    handler: "billingSubscriptionUpdated",
  },
]
```

## Routes

Use one public receiving route unless an app has a documented reason for multiple endpoints:

```txt
POST /api/webhooks/bigcommerce
POST /api/admin/store/:storeHash/webhooks/resync
GET /api/admin/store/:storeHash/webhooks
POST /api/admin/webhooks/:id/replay
```

The public route must verify the webhook signature/JWT before writing business state.

## Database Tables

Recommended tables:

```txt
WebhookRegistration
WebhookDelivery
WebhookReplay
```

Minimum fields:

| Table | Fields |
| --- | --- |
| `WebhookRegistration` | `storeHash`, `scope`, `destination`, `bigcommerceWebhookId`, `status`, `lastRegisteredAt`, `lastVerifiedAt`, `lastErrorCode` |
| `WebhookDelivery` | `storeHash`, `scope`, `eventId`, `resourceId`, `status`, `attempts`, `receivedAt`, `processedAt`, `requestId`, `idempotencyKey`, `errorCode`, `redactedMetadata` |
| `WebhookReplay` | `deliveryId`, `actor`, `reason`, `status`, `requestId`, `createdAt` |

Do not store raw signed payloads longer than needed for processing. Store sanitized metadata.

## Registration Flow

1. Install/load verifies store and token.
2. App reads declared webhooks from manifest.
3. App lists existing BigCommerce webhooks where possible.
4. App creates missing registrations.
5. App records registration metadata locally.
6. App avoids duplicates using `storeHash + scope + destination`.
7. Failures are logged and visible in admin diagnostics.

## Processing Flow

1. Receive webhook.
2. Generate or read `x-request-id`.
3. Verify signature/JWT.
4. Derive store hash, scope, event ID, resource ID, and idempotency key.
5. Insert or find `WebhookDelivery`.
6. If duplicate and already processed, return success.
7. Enqueue work or process synchronously if safe.
8. Run handler through a typed contract.
9. Mark success, retryable failure, or dead-letter.
10. Emit AppEvent/AuditEvent when relevant.

## Reliability Rules

- Webhook handlers must be idempotent.
- Retry policy must be bounded.
- Dead-letter state must include reason code and support-safe metadata.
- Admin replay must be audited and internally authenticated.
- Invalid signatures must not create business side effects.
- Webhook processing must not block core install/load flows indefinitely.

## Tests

Required tests:

- registration creates missing webhook
- registration does not duplicate existing webhook
- invalid signature fails
- duplicate delivery is idempotent
- out-of-order delivery is safe
- deleted resource is handled
- retryable failure is retried
- max attempts becomes dead-letter
- admin replay requires internal auth and writes audit event

## Validation

`pnpm validate:app <name>` should fail when an app declares webhooks but lacks:

- webhook route contract
- registration code
- signature verification tests
- idempotency strategy
- dead-letter behavior
- admin diagnostics or replay story
- standards checklist evidence
