# Caching Strategy

This document covers how content is cached across the stack — from the CMS to the website to end-user browsers.

## Layers

```
Browser cache
    └── Cloudflare CDN cache
            └── Next.js fetch cache (Data Cache)
                    └── CMS /app-content endpoint (Railway)
                                └── Postgres (Railway)
```

## CMS (Railway)

- Payload CMS does not add HTTP cache headers by default.
- The `/app-content/:slug` endpoint should return `Cache-Control: s-maxage=60, stale-while-revalidate=300` to allow Cloudflare to cache it at the edge.
- Database queries are fast on Railway Postgres but Railway does not auto-scale; avoid high-frequency polling from the website.

## Next.js Data Cache (apps/website)

Next.js App Router caches `fetch()` responses by default (Data Cache, persisted across requests and deploys unless explicitly opted out).

### Static content (docs, guides, changelog)

These come from the `content/` directory as MDX files and are bundled at build time — no runtime fetch required.

### CMS content

Use `fetch` with `next.revalidate` to control freshness:

```ts
// Revalidate every 60 seconds (ISR-style)
const data = await getAppContent(slug, {
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL!,
  timeoutMs: 5000,
})
// Internally wraps fetch; pass Next.js cache options through options if needed
```

Or tag-based revalidation (recommended for Payload):

```ts
fetch(url, { next: { tags: ['app-content', `app-content-${slug}`] } })
```

Then revalidate from a Payload hook or webhook:

```ts
// In a Payload afterChange hook:
await fetch(`${process.env.WEBSITE_URL}/api/revalidate`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.REVALIDATE_SECRET}` },
  body: JSON.stringify({ tag: 'app-content' }),
})
```

### Opting out of cache (real-time data)

```ts
fetch(url, { cache: 'no-store' })
```

Use sparingly — defeats Cloudflare edge caching too.

## Cloudflare Pages CDN

Cloudflare automatically caches:
- Static assets (JS, CSS, images) with long TTLs based on `_next/static/` hashes.
- HTML pages according to the `Cache-Control` header Next.js sets.

For Cloudflare Pages, Next.js sets `Cache-Control: s-maxage=31536000, immutable` on hashed static assets and `Cache-Control: s-maxage=<revalidate>, stale-while-revalidate` on ISR pages.

### Cache purge on deploy

Cloudflare Pages purges the project cache automatically on each deployment. No manual action required for static assets.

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
| ISR pages | 60s | `next.revalidate = 60` |
| App content API | 60s | `s-maxage=60, stale-while-revalidate=300` |
| Docs/guides (MDX) | On deploy | Static generation, purge on deploy |

## Content Client Timeout

`getAppContent` defaults to a 5 second timeout (`timeoutMs: 5000`) and returns `fallback ?? null` on failure. Always provide a `fallback` in production so a CMS outage does not crash the website.
