# 20. Duplication Workflows

## Goal

Build the full duplicate route behavior: overwrite, destination page creation, merge, smart merge,
selective/final regions, restore point capture, SEO copy, quota updates, channel enforcement, and
history/event logging.

## Why This Exists

`POST /api/bc/duplicate` is the main product workflow and the shared write path for Duplicate,
Widget Editor, Rearrange, and Multi-Page Copy. It must be safe, idempotent where possible,
entitlement-aware, and support-recoverable.

## Learn Before Coding

- Full destination payload publishing versus partial patches.
- Why restore point capture happens before writes.
- Why SEO copy is best-effort.
- How free duplicate quota and free channel lock are updated.
- Difference between `selectedWidgets`, `finalRegions`, `mergeStrategy`, and `copySeo`.

## Route

```txt
POST /api/bc/duplicate
```

## Request Contract

Required:

```txt
channelId
sourceTemplate
sourceEntityId
destTemplate
mode
```

Destination options:

```txt
destEntityId
newPageData
```

Copy options:

```txt
selectedWidgets
finalRegions
mergeStrategy
copySeo
idempotencyKey
jobId
jobStepId
```

## Server Workflow

1. `protectedAction()` resolves session, request ID, plan, entitlements, and access token.
2. Validate body through API contract.
3. Reject missing destination entity unless `newPageData` is valid.
4. Reject cross-channel copy unless a future contract explicitly supports it.
5. Enforce feature gate:
   - full overwrite: Free+
   - history/restore behavior: Starter+
   - selective/final regions/editor: Pro+
   - multi-page job caller: Plus+
6. Enforce channel access and billing status.
7. Enforce free duplicate quota and free channel lock.
8. Create destination page if requested.
9. Fetch source snapshot.
10. Filter global regions.
11. Build destination regions:
    - full overwrite uses source regions
    - selected widgets builds selective payload
    - final regions uses editor/rearrange draft after server normalization
    - merge fetches destination and combines
    - smart merge preserves compatible destination content where possible
12. Capture restore point for existing destination if under payload limit.
13. Publish final regions to BigCommerce.
14. Best-effort copy SEO when supported.
15. Resolve source/destination labels and Page Builder links.
16. Write DuplicationLog success/failure.
17. Update quota/free-channel lock or paid channel allowlist.
18. Emit AppEvent and PlatformSyncEvent.
19. Return success payload with destination entity ID, destination URL, warning flags, and request ID.

## Failure Rules

- If destination page creation succeeds but publish fails, return created destination ID and failure
  diagnostics.
- If publish succeeds but SEO copy fails, return success with `seoWarning`.
- If history logging fails after publish succeeds, do not roll back BigCommerce.
- If restore point capture fails because payload is too large, continue only if the workflow policy
  allows a no-restore write and warn clearly.
- If BigCommerce rate limits writes, defer/retry only when the operation has an idempotency key.

## Tests

- full overwrite success
- new destination page creation
- merge success
- smart merge success
- finalRegions path from editor
- rearrange same-source/destination path
- SEO warning path
- free quota exceeded
- free channel locked to another channel
- paid channel not in allowlist
- removed StoreUser fails
- BigCommerce publish failure
- restore point over size limit
- duplicate request with same idempotency key

## Acceptance Criteria

- Every write goes through `protectedAction()`.
- No client-provided plan/channel claims are trusted.
- Restore point is captured before destructive writes.
- History and AppEvent include request ID.
- BigCommerce access token never reaches client or logs.

## Verification

```bash
pnpm --filter duplicator test -- duplication
pnpm --filter duplicator test -- duplicate-route
pnpm --filter duplicator test -- plan-enforcer
pnpm --filter duplicator test -- channel-access
```

## Codex Review Questions

- Which duplicate modes are available to each plan?
- Where does idempotency apply?
- Which post-publish failures are warnings rather than hard failures?
- How can support trace one failed duplication by request ID?

