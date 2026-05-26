# Caching Strategy

How content is cached across the stack — from the CMS to the website to end-user browsers.

## Layers

```
Browser cache
    └── Cloudflare CDN cache
            └── Next.js fetch cache (Data Cache)
                    └── CMS REST API (Railway)
                                └── Postgres (Railway)
```

## CMS (Railway)

- Payload CMS does not add HTTP cache headers by default.
- The CMS REST endpoints should return `Cache-Control: s-maxage=60, stale-while-revalidate=300` to allow Cloudflare to cache them at the edge.
- Railway Postgres is fast but Railway does not auto-scale — avoid high-frequency polling from the website.

## Next.js Data Cache (apps/website)

Next.js App Router caches `fetch()` responses by default (Data Cache, persisted across requests and deploys unless explicitly opted out).

All CMS content is fetched at runtime via `@arcane/content-client` — there is no MDX bundling at build time.

### Fetching with revalidation

```ts
import { createContentClient } from '@arcane/content-client';

const cms = createContentClient({ baseUrl: process.env.NEXT_PUBLIC_CMS_URL! });

// ISR-style: revalidate every 60 seconds
const posts = await cms.posts.find({ limit: 10 });
const page  = await cms.pages.findBySlug('about');
```

`createContentClient` uses `fetch` internally. To pass Next.js cache options, use the `fetchOptions` param:

```ts
const cms = createContentClient({
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL!,
  fetchOptions: { next: { revalidate: 60 } },
});
```

### Tag-based revalidation (proposed)

```ts
const cms = createContentClient({
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL!,
  fetchOptions: { next: { tags: ['cms-content'] } },
});
```

Do not enable this for `apps/website` until ADR 0005 is approved and the Cloudflare/OpenNext tag
cache binding is provisioned. Once those exist, trigger revalidation from a Payload hook:

```ts
await fetch(`${process.env.WEBSITE_URL}/api/revalidate`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.REVALIDATE_SECRET}` },
  body: JSON.stringify({ tags: ['cms'] }),
});
```

### Opting out of cache (real-time data)

```ts
const cms = createContentClient({
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL!,
  fetchOptions: { cache: 'no-store' },
});
```

Use sparingly — defeats Cloudflare edge caching too.

## Cloudflare Workers CDN

Cloudflare automatically caches:
- Static assets (JS, CSS, images) with long TTLs based on `_next/static/` hashes.
- HTML pages according to the `Cache-Control` header Next.js sets.

For `apps/website`, OpenNext serves static assets through Workers assets and stores ISR/data cache
entries in Cloudflare R2 via the `NEXT_INC_CACHE_R2_BUCKET` binding. Time-based revalidation is
coordinated by the `NEXT_CACHE_DO_QUEUE` Durable Object binding.

### Cache purge on deploy

Deploying a new Worker version updates the generated assets and cache seed data. No manual purge is
required for hashed static assets.

For on-demand purge of specific URLs (e.g., after CMS publish):

```bash
curl -X POST "https://api.cloudflare.com/client/v4/zones/<ZONE_ID>/purge_cache" \
  -H "Authorization: Bearer <CF_API_TOKEN>" \
  -H "Content-Type: application/json" \
  --data '{"files":["https://yoursite.com/some-page"]}'
```

## Browser Cache

Next.js sets `Cache-Control: public, max-age=0, must-revalidate` on HTML responses by default, so the browser always validates with the CDN. Hashed static assets get `max-age=31536000, immutable`.

## Recommended TTLs

| Content type | Freshness target | Strategy |
|-------------|-----------------|----------|
| Static assets (JS/CSS) | Immutable | Hashed filenames, long max-age |
| ISR pages | 60s | `fetchOptions: { next: { revalidate: 60 } }` |
| CMS REST API | 60s | `s-maxage=60, stale-while-revalidate=300` |
| On-demand updates | Instant | Proposed in [ADR 0005](../decisions/0005-cms-revalidation.md); requires OpenNext tag cache |
