# Cloudflare Setup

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

## Embedded BigCommerce Apps

New embedded BigCommerce apps deploy their runtime to Cloudflare Workers.

Default stack:

| Layer | Provider |
| --- | --- |
| Hono API runtime | Cloudflare Workers |
| Vite SPA assets | Workers assets / Worker-served static assets |
| Runtime DB connection | Cloudflare Hyperdrive |
| Initial app DB | Railway Postgres |
| Later app DB | Neon Postgres, app-by-app |
| Large artifacts | Cloudflare R2 |

Required Worker bindings per app:

```txt
HYPERDRIVE           # points to Railway Postgres initially
APP_ARTIFACTS_R2     # restore snapshots, exports, job artifacts, debug bundles
```

Runtime secrets and variables live in Cloudflare:

```txt
APP_URL
APP_SLUG
CLIENT_ID
CLIENT_SECRET
JWT_KEY
TOKEN_ENCRYPTION_KEY
PLATFORM_API_URL
PLATFORM_API_TOKEN
CRON_SECRET
ADMIN_API_TOKEN
DATABASE_PROVIDER=railway|neon
DATABASE_RUNTIME=hyperdrive
OBJECT_STORAGE_PROVIDER=r2
```

Do not put direct `DATABASE_URL` in the Worker runtime unless a specific migration/admin route
requires it and the route is not exposed publicly. Direct database URLs are for CI, local scripts,
backup/restore, and Drizzle migrations. Runtime app requests should use Hyperdrive.

When an app moves from Railway Postgres to Neon Postgres, create a new Hyperdrive configuration for
the Neon database and switch the Worker binding during the cutover.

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
