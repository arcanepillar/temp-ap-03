# Cloudflare Setup — apps/website

The Next.js website deploys to Cloudflare Workers through `@opennextjs/cloudflare`. Use this path
for SSR/ISR-style Next.js routes that fetch CMS content at runtime. Static-only Next.js sites can
use Cloudflare Pages separately, but this app is not configured as a static export.

## Worker Configuration

The website owns its Cloudflare config in `apps/website/`.

| Item           | Value                                         |
| -------------- | --------------------------------------------- |
| Worker name    | `arcane-and-pillar-website`                   |
| Main entry     | `.open-next/worker.js`                        |
| Static assets  | `.open-next/assets` bound as `ASSETS`         |
| ISR cache      | R2 bucket bound as `NEXT_INC_CACHE_R2_BUCKET` |
| ISR queue      | Durable Object binding `NEXT_CACHE_DO_QUEUE`  |
| Self reference | Service binding `WORKER_SELF_REFERENCE`       |

The R2 bucket name is `arcane-website-next-cache`.

## Commands

```bash
cd apps/website
pnpm dev       # Next dev server
pnpm build     # Next build only
pnpm preview   # OpenNext build + Wrangler local runtime
pnpm deploy    # OpenNext build + Cloudflare deploy
pnpm upload    # OpenNext build + upload a Worker version
```

Use `pnpm preview` before deployment when testing Worker-specific behavior. `pnpm dev` runs the
normal Next.js development server and is faster for local UI/content work.

## Environment Variables

Set these in Cloudflare Workers build/runtime settings:

```txt
NEXT_PUBLIC_CMS_URL     # https://your-cms.up.railway.app
NEXT_PUBLIC_SITE_URL    # https://arcanepillar.com
```

`NEXT_PUBLIC_SITE_URL` is optional locally and defaults to `https://arcanepillar.com`.

## Cache Behavior

- Next.js fetches CMS content through `@arcane/content-client` with time-based revalidation.
- OpenNext stores ISR/data cache entries in R2 through `NEXT_INC_CACHE_R2_BUCKET`.
- Time-based revalidation is coordinated through the `NEXT_CACHE_DO_QUEUE` Durable Object.
- Static build assets under `/_next/static/*` are served with immutable cache headers from
  `public/_headers`.

Do not add tag-based/on-demand revalidation until
[`ADR 0005`](../decisions/0005-cms-revalidation.md) is approved and the required D1 or Durable
Object tag-cache binding is provisioned.

## Custom Domain

Attach the production domain to the Worker route in Cloudflare. Keep DNS and route ownership in
Cloudflare so cache purge, Workers assets, and preview deployments remain managed in one platform.
