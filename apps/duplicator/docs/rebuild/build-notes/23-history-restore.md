# 23. History And Restore

## Goal

Build Starter+ history and restore workflows with durable logs, restore-point retention, safe
apply behavior, and support diagnostics.

## Why This Exists

Merchants need confidence that destructive Page Builder writes can be audited and reversed.
Support needs enough context to explain failures without reading raw BigCommerce payloads.

## Routes

```txt
GET /api/history
GET /api/restore
POST /api/restore/:id/apply
POST /api/restore/create
```

`POST /api/restore/create` is optional but recommended for manual restore point creation.

## Duplication History

Source:

```txt
DuplicationLog
```

Fields:

```txt
storeHash
userId
requestId
channelId
sourceTemplate
sourceEntityId
sourceLabel
destinationTemplate
destinationEntityId
destinationLabel
mode
widgetCount
status
errorCode
supportMessage
jobId
createdAt
```

List filters:

```txt
channelId
status
days
limit
cursor
```

## Restore Points

Fields:

```txt
storeHash
channelId
templateFile
entityId
entityLabel
regionsJson or artifactId
payloadBytes
schemaVersion
createdByRequestId
createdByJobId
expiresAt
createdAt
```

Retention:

- Keep latest entries per page key.
- Enforce max payload size.
- Store large payloads in R2.
- Plan-specific retention may be added later.

## Restore Apply Workflow

1. `protectedAction()` with Starter+ feature gate.
2. Load restore point.
3. Verify same store.
4. Enforce channel access.
5. Load inline JSON or R2 artifact.
6. Validate schema version.
7. Normalize regions.
8. Publish regions to original page.
9. Write DuplicationLog restore row.
10. Emit `restore.applied`.

## Edge Cases

- Restore point references deleted destination page.
- Restore point artifact missing from R2.
- Restore point belongs to another store.
- Payload schema version is unsupported.
- BigCommerce publish fails after restore started.
- User lacks channel access after billing downgrade.

## Acceptance Criteria

- History is channel-scoped and store-scoped.
- Starter+ gate is enforced server-side.
- Restore apply never crosses stores.
- Restore events include request ID.
- Large restore payloads use R2 metadata safely.
- Admin can inspect restore point metadata without raw payload exposure.

## Verification

```bash
pnpm --filter duplicator test -- history
pnpm --filter duplicator test -- restore
pnpm --filter duplicator test -- storage
pnpm --filter duplicator test:e2e -- restore
```

## Codex Review Questions

- What data is safe to show in history?
- Why should restore points be scoped by store and channel?
- What happens if the merchant downgrades after a restore point was created?
- How does R2 artifact retention interact with DB restore?

