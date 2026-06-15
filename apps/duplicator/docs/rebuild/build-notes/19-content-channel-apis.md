# 19. Content And Channel APIs

## Goal

Build the BigCommerce read/action APIs used by every product page: channels, entities, pages,
regions, page snapshots, widget templates, and channel activation.

## Why This Exists

Duplicator cannot work until the app can safely list source/destination content, understand Page
Builder regions, validate widget template compatibility, and enforce channel access. These APIs are
also reused by duplicate, editor, rearrange, multi-page, layouts, billing, history, and restore
surfaces.

## Learn Before Coding

- BigCommerce channels versus templates versus entities.
- Why channel IDs are entitlement inputs.
- Why widget template UUIDs are store-scoped.
- Why page snapshot shape should be normalized before reaching React.
- Why activation/free-channel selection is billing-sensitive.

## Routes

```txt
GET /api/bc/channels
PATCH /api/bc/channels/activate
GET /api/bc/entities
GET /api/bc/page-snapshot
GET /api/bc/pages
POST /api/bc/pages
GET /api/bc/regions
GET /api/bc/widget-templates
```

## Route Contracts

`GET /api/bc/channels`

- Auth: bearer session.
- Entitlement: any installed store user.
- Returns storefront channels, eligible billable channels, active/covered channel IDs, free locked
  channel, and plan channel count.

`PATCH /api/bc/channels/activate`

- Auth: bearer session.
- Entitlement: billing/channel action guard.
- Body: `channelId`.
- Behavior: locks free plan channel or updates paid channel allowlist through billing flow.

`GET /api/bc/entities`

- Query: `channelId`, `templateFile`, optional entity type filters.
- Returns normalized pages/products/categories/brands/blog posts for selectors.

`GET /api/bc/page-snapshot`

- Query: `channelId`, `templateFile`, `entityId`.
- Returns normalized Page Builder regions, widgets, layouts, widget counts, labels, and source
  metadata.

`GET /api/bc/pages`

- Query: `channelId`.
- Returns normalized pages for destination selection and success links.

`POST /api/bc/pages`

- Body: new page data.
- Enforces channel access.
- Creates destination pages server-side before duplication.

`GET /api/bc/regions`

- Query: `templateFile`.
- Returns template region names for mapping/reconciliation.

`GET /api/bc/widget-templates`

- Returns destination store widget templates for cross-store layout import mapping.

## Implementation Steps

1. Add contracts for every content route.
2. Add BigCommerce action helpers for channels, entities, pages, regions, snapshots, and templates.
3. Add `protectedAction()` wrappers for mutating routes.
4. Add channel entitlement checks to every channel-scoped route.
5. Normalize BigCommerce responses into app-owned types.
6. Add typed client hooks.
7. Add cache keys that include `storeHash`, `channelId`, `templateFile`, and entity IDs where
   relevant.
8. Add AppEvents only for meaningful actions, not every read.

## Edge Cases

- Deleted page selected from stale client state.
- Missing region for a template.
- Empty regions array.
- Widget template exists in source store but not destination store.
- BigCommerce returns partial content or rate limits.
- Channel exists but is not billable/eligible.
- Free plan already locked to a different channel.

## Acceptance Criteria

- All selector data is loaded from server APIs, never directly from BigCommerce in React.
- Every channel-scoped route enforces channel access server-side.
- Snapshot response shape is stable and typed.
- Widget template API supports layout import mapping.
- Route tests cover missing/deleted/rate-limited BigCommerce responses.

## Verification

```bash
pnpm --filter duplicator test -- bigcommerce-content
pnpm --filter duplicator test -- contracts
pnpm --filter duplicator test -- hooks
```

## Codex Review Questions

- Which route owns channel entitlement enforcement?
- How does the snapshot normalize BigCommerce regions and widgets?
- What happens when a destination page was deleted after the selector loaded?
- Why are widget template UUIDs not portable across stores?

