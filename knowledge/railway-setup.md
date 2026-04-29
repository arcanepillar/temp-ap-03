# Railway Setup — apps/cms

Payload CMS is deployed to Railway as a Node.js service. Railway handles builds, deploys, and Postgres provisioning.

## Services

| Service | Type | Notes |
|---------|------|-------|
| `cms` | Web service | Runs the Next.js + Payload app |
| `postgres` | Managed Postgres | Provisioned by Railway |

## Initial Setup

1. Create a new Railway project.
2. Add a **PostgreSQL** plugin — Railway auto-injects `DATABASE_URL`.
3. Connect the GitHub monorepo. Set **Root Directory** to `apps/cms`.
4. Railway detects Next.js automatically; it will run `pnpm build` then `pnpm start`.

## Build & Start Commands

Railway uses the defaults from `package.json`:

- **Build:** `pnpm build` (runs `next build` + `next-sitemap`)
- **Start:** `pnpm start` (runs `next start`)

If Railway doesn't pick these up automatically, set them explicitly in the service settings.

## Environment Variables

Set these in the Railway service dashboard (or via Railway CLI: `railway variables set KEY=value`):

```
DATABASE_URL           # auto-injected by Railway Postgres plugin
PAYLOAD_SECRET         # random 32-char string — keep secret
NEXT_PUBLIC_SERVER_URL # https://your-cms.up.railway.app (no trailing slash)
CRON_SECRET            # random string for cron job auth
PREVIEW_SECRET         # random string for live preview auth
```

If using Cloudflare R2 for media, also add:

```
S3_BUCKET              # R2 bucket name
S3_ACCESS_KEY_ID       # R2 access key
S3_SECRET_ACCESS_KEY   # R2 secret key
S3_ENDPOINT            # https://<account-id>.r2.cloudflarestorage.com
S3_REGION              # auto (or us-east-1 for compatibility)
```

## Database Migrations

Payload manages its own schema migrations. After deploying schema changes:

```bash
# From apps/cms — run against Railway's Postgres
railway run pnpm migrate
```

Or add a `PAYLOAD_MIGRATE=true` env var and trigger it from a Railway deployment hook.

To create a new migration locally:

```bash
pnpm --filter cms migrate:create
```

## Custom Domain

1. In Railway service → Settings → Domains, add your domain.
2. Add a CNAME DNS record pointing to the Railway-provided hostname.
3. Update `NEXT_PUBLIC_SERVER_URL` to the new domain.

## Logs & Monitoring

- View logs: Railway dashboard → service → Logs tab.
- Deploy history and rollbacks: Deployments tab.
- Postgres: use the Railway Postgres plugin viewer or connect with `railway connect postgres`.

## Dockerfile

A `Dockerfile` exists at `apps/cms/Dockerfile` for cases where Railway's nixpacks build is insufficient. Railway will prefer the Dockerfile automatically if present.

## docker-compose (local dev)

`apps/cms/docker-compose.yml` spins up a local Postgres instance for development:

```bash
cd apps/cms
docker compose up -d
pnpm dev
```
