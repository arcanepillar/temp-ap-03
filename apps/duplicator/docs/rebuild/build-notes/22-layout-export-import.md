# 22. Layout Export And Import

## Goal

Build Pro+ layout export/import, including schema-versioned layout files, widget-template mapping,
region reconciliation, optional R2-backed artifacts, and safe import publishing.

## Why This Exists

Layouts let merchants reuse Page Builder structures across pages and stores. Imported JSON is
untrusted input and widget template IDs are store-scoped, so this workflow needs strict validation
and mapping.

## Routes

```txt
GET /api/layouts/export
POST /api/layouts/import
GET /api/bc/widget-templates
GET /api/bc/regions
```

## Export Contract

Query:

```txt
channelId
templateFile
entityId
```

Payload:

```txt
schemaVersion
exportedAt
appVersion
storeHash
channelId
templateFile
entityId
entityLabel
regions
widgetTemplateRefs
checksum
```

Large exports:

- Write JSON to R2 when size exceeds inline threshold.
- Store artifact metadata in Postgres.
- Return signed/admin-protected download reference where appropriate.

## Import Contract

Body:

```txt
layoutPayload or artifactId
destinationChannelId
destinationTemplateFile
destinationEntityId
widgetTemplateMapping
regionMapping
idempotencyKey
```

Server workflow:

1. `protectedAction()` with Pro+ feature gate.
2. Validate uploaded payload schema and checksum.
3. Reject unsupported schema versions unless migration logic exists.
4. Verify destination channel access.
5. Normalize regions.
6. Apply widget template mapping.
7. Apply region mapping.
8. Validate destination widget template compatibility.
9. Capture restore point.
10. Publish destination regions.
11. Log import.
12. Emit `layout.imported`.

## UI Workflow

Export:

1. Select channel/template/entity.
2. Fetch snapshot.
3. Export layout file or save artifact.

Import:

1. Upload layout JSON or choose saved artifact.
2. Validate file shape client-side for fast feedback.
3. Fetch destination widget templates.
4. Map missing widget templates.
5. Fetch destination regions.
6. Reconcile source to destination regions.
7. Preview warnings.
8. Import through server route.

## Edge Cases

- Empty `regions` is valid and clears destination page.
- Source store differs from destination store.
- Widget template missing in destination store.
- Destination region missing.
- Unsupported schema version.
- Uploaded JSON too large.
- Malformed or tampered JSON.
- Destination page deleted after preview.

## Acceptance Criteria

- Export payload is schema-versioned.
- Import never trusts uploaded JSON without server validation.
- Cross-store imports require explicit widget template mapping.
- Cross-template imports require region reconciliation.
- Restore point is captured before import publish.
- Export/import events include request ID and store/channel context.

## Verification

```bash
pnpm --filter duplicator test -- layouts
pnpm --filter duplicator test -- widget-mapping
pnpm --filter duplicator test -- contracts
pnpm --filter duplicator test:e2e -- layouts
```

## Codex Review Questions

- Why are widget template IDs not portable?
- How do schema versions protect future imports?
- What happens if import clears all regions?
- Which parts of import preview are advisory versus server-enforced?

