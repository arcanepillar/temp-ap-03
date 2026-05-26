# ADR 0005 — CMS On-Demand Revalidation

- Status: `proposed — awaiting approval before implementation`
- Date: 2026-05-04
- Deciders: Harsimran

## Context

The website currently reads all public content from Payload CMS through `@arcane/content-client`
with 300 second time-based revalidation. That is safe but slow after a publish, unpublish, slug
change, or delete.

The website runs on Next.js 16.2.4 through `@opennextjs/cloudflare`. Current OpenNext config uses
R2 for the incremental cache and a Durable Object queue for time-based revalidation, but it does
not yet configure a tag cache for on-demand `revalidateTag`.

Relevant primary docs:

- Next.js `revalidateTag`: https://nextjs.org/docs/app/api-reference/functions/revalidateTag
- OpenNext Cloudflare caching: https://opennext.js.org/cloudflare/caching
- Payload collection hooks: https://payloadcms.com/docs/hooks/collections
- Payload global hooks: https://payloadcms.com/docs/hooks/globals
- Cloudflare cache tag purge: https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-tags/

## Decision

Use a CMS-to-website webhook flow:

1. Payload CMS collection hooks detect public content changes.
2. CMS sends a signed `POST` to the website route `POST /api/revalidate`.
3. The website validates the shared secret and tag allowlist.
4. The website calls `revalidateTag(tag, { expire: 0 })` for each accepted tag.

The website remains the only service allowed to call Next.js cache APIs. The CMS never calls
Cloudflare cache purge APIs directly.

Use `{ expire: 0 }` instead of `profile="max"` for the CMS webhook route because publish,
unpublish, delete, and slug changes should expire cached data before the next visitor sees it.
Keep time-based revalidation as a fallback if the webhook fails.

## Required OpenNext Setup

On-demand tag revalidation requires an OpenNext tag cache. For this small marketing site, use the
D1-backed tag cache first.

Add a Cloudflare D1 database binding:

```json
{
  "binding": "NEXT_TAG_CACHE_D1",
  "database_name": "arcane-website-next-tags",
  "database_id": "<cloudflare-d1-id>"
}
```

Update `apps/website/open-next.config.ts` to use:

```ts
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: doQueue,
  tagCache: d1NextTagCache,
});
```

Do not enable OpenNext cache interception or automatic cache purge until the production Cloudflare
zone is attached and `CACHE_PURGE_API_TOKEN` / `CACHE_PURGE_ZONE_ID` are available. If cache
interception is enabled later, add OpenNext's cache purge component so revalidation also clears
Cloudflare Cache API entries.

## Tag Model

Tags must be lowercase printable ASCII, stable, and under Next.js's 256 character limit.

| Content               | Tags                                           |
| --------------------- | ---------------------------------------------- |
| Any CMS content       | `cms`                                          |
| Collection list       | `cms:{tagSegment}`                             |
| Slugged document      | `cms:{tagSegment}:{slug}`                      |
| App dashboard content | `cms:app-content`, `cms:app-content:{appSlug}` |

Initial public collection tag segments:

| Payload collection | Tag segment         |
| ------------------ | ------------------- |
| `apps`             | `apps`              |
| `appFeaturePages`  | `app-feature-pages` |
| `pages`            | `pages`             |
| `posts`            | `posts`             |
| `docs`             | `docs`              |
| `guides`           | `guides`            |
| `categories`       | `categories`        |
| `tags`             | `tags`              |
| `announcements`    | `announcements`     |
| `banners`          | `banners`           |
| `changelog`        | `changelog`         |
| `faqs`             | `faqs`              |
| `featureFlags`     | `feature-flags`     |
| `onboardingSteps`  | `onboarding-steps`  |
| `promotions`       | `promotions`        |
| `supportLinks`     | `support-links`     |

For slug changes, the CMS hook must include both the previous and current slug tags. For deletes,
include the deleted document's last known slug tag.

## Route Contract

`POST /api/revalidate`

Headers:

```txt
Authorization: Bearer <CMS_REVALIDATE_SECRET>
Content-Type: application/json
```

Body:

```json
{
  "source": "payload",
  "collection": "posts",
  "operation": "update",
  "tags": ["cms", "cms:posts", "cms:posts:example-slug"]
}
```

Rules:

- Reject missing or invalid authorization with `401`.
- Reject unknown or malformed tags with `400`.
- Cap requests to 20 tags.
- Return `{ "revalidated": true, "tags": [...] }` after calling `revalidateTag`.
- Never accept arbitrary paths from the CMS. Use tags only.

## CMS Hook Behavior

Attach a shared hook to public Payload collections. The hook should:

- Run after create, update, delete, publish, and unpublish events that affect public content.
- Build tags from collection name, current slug, previous slug, and app slug when available.
- `await` the webhook with a short timeout, catch failures, and log warnings.
- Never throw webhook failures back into the Payload admin save flow.

Required CMS env:

```txt
WEBSITE_REVALIDATE_URL=https://arcanepillar.com/api/revalidate
WEBSITE_REVALIDATE_SECRET=<same secret as website>
CMS_REVALIDATE_ENABLED=true
```

Required website env:

```txt
CMS_REVALIDATE_SECRET=<same secret as CMS>
```

## Implementation Checklist

- [ ] Provision Cloudflare D1 database `arcane-website-next-tags`.
- [ ] Add `NEXT_TAG_CACHE_D1` binding to `apps/website/wrangler.jsonc`.
- [ ] Add `d1NextTagCache` to `apps/website/open-next.config.ts`.
- [ ] Add website tag helpers and pass `fetchOptions.next.tags` through CMS reads.
- [ ] Add `apps/website/app/api/revalidate/route.ts`.
- [ ] Add CMS revalidation hook helper and attach it to public collections.
- [ ] Add tests for tag derivation, route auth, malformed tags, and successful revalidation.
- [ ] Verify with `pnpm --filter @arcane/website preview` against a real CMS URL.

## Consequences

- Public content updates can become visible immediately after CMS edits.
- The site keeps 300 second time-based revalidation as a fallback.
- Implementation now depends on a Cloudflare D1 resource before production enablement.
- CMS save operations remain resilient because webhook failures are logged, not thrown.
- The tag model must be maintained when new public CMS collections are added.
