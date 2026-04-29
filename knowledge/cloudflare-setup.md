# Cloudflare Setup — apps/website

The Next.js website is deployed to Cloudflare Pages using the `@cloudflare/next-on-pages` adapter (or Cloudflare's native Next.js support).

## Initial Setup

1. In the Cloudflare dashboard, go to **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
2. Select the monorepo repository.
3. Set **Root directory** to `apps/website`.
4. Framework preset: **Next.js**.

### Build Settings

| Setting | Value |
|---------|-------|
| Build command | `pnpm build` |
| Build output directory | `.next` |
| Root directory | `apps/website` |
| Node.js version | 20.x |
| Package manager | pnpm |

Cloudflare Pages automatically installs pnpm if `packageManager` is set in `package.json`. Alternatively, set env var `ENABLE_EXPERIMENTAL_COREPACK=1`.

## Environment Variables

Set in Pages → project → Settings → Environment variables:

```
NEXT_PUBLIC_CMS_URL     # https://your-cms.up.railway.app
CMS_API_TOKEN           # optional — bearer token for protected CMS endpoints
```

Add variables to both **Production** and **Preview** environments (preview can point to a staging CMS instance).

## Custom Domain

1. Pages project → Custom domains → Add domain.
2. If your domain is on Cloudflare DNS, the record is created automatically.
3. If external DNS, add a CNAME pointing to `<project>.pages.dev`.

## Deployment

### From CLI

```bash
pnpm deploy:website
# runs: pnpm --filter website deploy
# (currently a placeholder — wire in wrangler deploy or pages:deploy)
```

To deploy with Wrangler directly:

```bash
cd apps/website
pnpm build
npx wrangler pages deploy .next --project-name=arcane-and-pillar-website
```

### From GitHub (recommended)

Cloudflare Pages auto-deploys on every push to `main`. Preview deployments are created for every PR.

## Branch Strategy

| Git branch | Cloudflare environment | URL |
|------------|----------------------|-----|
| `main` | Production | `arcane-and-pillar.pages.dev` / custom domain |
| PR branches | Preview | `<branch>.<project>.pages.dev` |

## Edge vs Node.js Runtime

Cloudflare Pages runs Next.js in an edge-compatible runtime. Avoid Node.js-only APIs (`fs`, `net`, etc.) in route handlers or middleware. The content client uses `fetch`, which is fully compatible.

## Cache Purging

Cloudflare caches static assets automatically. To purge:

- Manually: Cloudflare dashboard → Caching → Purge cache.
- On deploy: Cloudflare Pages automatically purges the project's cache on each deployment.
- Programmatically: Use the Cloudflare API (see caching-strategy.md for details).

## Workers & KV (optional future use)

If edge caching of CMS responses becomes necessary, Cloudflare Workers + KV can cache the `/app-content` responses at the edge before the Next.js layer sees them.
