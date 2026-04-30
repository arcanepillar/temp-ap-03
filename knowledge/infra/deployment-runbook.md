# Deployment Runbook

Step-by-step procedures for deploying, rolling back, and operating the Arcane & Pillar monorepo in production.

## Prerequisites

- pnpm installed (`npm i -g pnpm`)
- Railway CLI: `npm i -g @railway/cli` → `railway login`
- Cloudflare Wrangler: `npm i -g wrangler` → `wrangler login`
- Access to the GitHub monorepo
- Env vars set locally in `apps/cms/.env` (see `.env.example`)

---

## Standard Deploy (both apps)

Pushes to `main` trigger automatic deploys on both platforms. Nothing manual is needed for routine releases.

| Platform | Trigger | Status URL |
|----------|---------|-----------|
| Cloudflare Pages | Push to `main` | Cloudflare dashboard → Pages |
| Railway | Push to `main` | Railway dashboard → Deployments |

---

## Manual Deploy — Website (Cloudflare Pages)

Use when you need to force a deploy without a git push.

```bash
# From repo root
pnpm build:website

# Then deploy via Wrangler
cd apps/website
npx wrangler pages deploy .next --project-name=arcane-and-pillar-website
```

Or trigger a deploy from the Cloudflare dashboard: Pages → project → Deployments → Retry deployment.

---

## Manual Deploy — CMS (Railway)

```bash
# Trigger redeploy via Railway CLI (no code change needed)
railway redeploy --service cms

# Or push to main and Railway redeploys automatically
git push origin main
```

---

## Database Migrations

Run after any Payload collection/field changes.

```bash
# 1. Generate a new migration file (run locally, commit the result)
pnpm --filter cms migrate:create

# 2. Commit the generated migration
git add apps/cms/src/migrations/
git commit -m "chore: add payload migration <name>"
git push

# 3. Run migration against production DB via Railway
railway run --service cms pnpm migrate
```

Never run migrations directly against the production DB outside Railway's environment — env vars won't be available.

---

## Environment Variable Changes

### CMS (Railway)

```bash
railway variables set KEY=value --service cms
# Railway will redeploy automatically after variable changes
```

Or set them in Railway dashboard → service → Variables.

### Website (Cloudflare Pages)

Set in Cloudflare dashboard → Pages → project → Settings → Environment variables.

After adding/changing a variable, trigger a new deployment for it to take effect (Cloudflare does not auto-redeploy on var changes).

---

## Rollback

### Website (Cloudflare Pages)

1. Cloudflare dashboard → Pages → project → Deployments.
2. Find the last known-good deployment.
3. Click **Rollback to this deployment**.

Takes effect immediately — no rebuild required.

### CMS (Railway)

1. Railway dashboard → service → Deployments.
2. Click the target deployment → **Redeploy**.

If the rollback involves a database schema change, you must also roll back the migration:

```bash
# Check current migration status
railway run --service cms pnpm payload migrate:status

# Payload does not have automatic down-migrations — revert manually
# by dropping the added columns/tables and removing the migration file
```

---

## Health Checks

### CMS

```
GET https://your-cms.up.railway.app/api/health
# Payload CMS built-in health endpoint
```

### Website

```
GET https://yoursite.com/
# Returns 200 if Next.js is serving correctly
```

---

## Adding a New Workspace Package

```bash
# 1. Create the package directory
mkdir -p packages/my-new-package/src

# 2. Add package.json
cat > packages/my-new-package/package.json << 'EOF'
{
  "name": "@arcane/my-new-package",
  "version": "1.0.0",
  "private": true,
  "main": "src/index.ts",
  "types": "src/index.ts"
}
EOF

# 3. Add as dependency in consuming app
pnpm --filter website add @arcane/my-new-package
# pnpm resolves this to workspace:* automatically
```

---

## Adding a New CMS Collection

1. Create `apps/cms/src/collections/MyCollection.ts` following the pattern of `Posts.ts`.
2. Register it in `apps/cms/src/payload.config.ts` under `collections: [...]`.
3. Run `pnpm --filter cms generate:types` to regenerate `payload-types.ts`.
4. Create and run a migration (see Database Migrations above).
5. If the collection should be public via `/app-content`, update the endpoint handler and the `AppContentResponse` type in `packages/content-client/src/index.ts`.

---

## Secrets Rotation

1. Generate a new value.
2. Update the env var on Railway / Cloudflare (see above).
3. For `PAYLOAD_SECRET`: all existing JWT sessions will be invalidated — users will be logged out.
4. For `CRON_SECRET` / `PREVIEW_SECRET`: update any services that send these values as well.

---

## Local Development

```bash
# Start Postgres (Docker required)
cd apps/cms && docker compose up -d

# Install all dependencies from repo root
pnpm install

# Start CMS
pnpm dev:cms       # http://localhost:3000

# Start website (separate terminal)
pnpm dev:website   # http://localhost:3001 (or next available port)
```

Both dev servers can run simultaneously. The website's content client will hit the local CMS if `NEXT_PUBLIC_CMS_URL=http://localhost:3000` is set in `apps/website/.env.local`.
