# 11. Duplicator Core

## Goal

Build the protected server workflows for single-page duplication, restore point capture, duplication
history, and restore apply.

## Why This Exists

The product value is server-owned copying of BigCommerce page-builder regions/widgets while
respecting billing, channel access, restore safety, and auditability.

## Learn Before Coding

- BigCommerce content/page/widget APIs.
- Page Builder region payload shape.
- Full overwrite versus merge.
- Global region filtering.
- Restore point safety.
- Server-side entitlement and quota enforcement.

## Routes

```txt
POST /api/bc/duplicate
GET /api/history
GET /api/restore
POST /api/restore/:id/apply
```

## Required Workflow

1. `protectedAction()` authenticates and loads store token.
2. Validate request body through API contract.
3. Enforce channel access.
4. Enforce plan feature and quota.
5. Load source snapshot.
6. Create destination page if requested.
7. Build destination region payload.
8. Capture restore point if applying to existing destination.
9. Publish destination regions through BigCommerce action API.
10. Record duplication log.
11. Record AppEvent and Platform outbox event.
12. Return destination links and warnings.

## Acceptance Criteria

- Cross-channel duplication is rejected unless explicitly supported.
- Free quota is enforced server-side.
- Restore point is captured before destructive writes.
- BigCommerce write failures return support-safe errors.
- AppEvent includes request ID and operation.

## Verification

```bash
pnpm --filter duplicator test -- duplication
pnpm --filter duplicator test -- duplicate-route
pnpm --filter duplicator test -- restore
```

## Codex Review Questions

- Where does the restore point get captured and why there?
- Which parts of the request are trusted after validation?
- What happens if destination publish succeeds but SEO copy fails?
- What fields should be stored in history?

