# Railway Setup

Railway hosts all backend services in this monorepo: the Payload CMS and the BigCommerce apps (duplicator, widgets). Each deploys as a separate Railway service connected to its own Postgres database.

## Services Overview

| Service | Root directory | Framework | Postgres |
|---------|---------------|-----------|---------|
| `cms` | `apps/cms` | Next.js + Payload | Railway plugin (auto-injected) |
| `duplicator` | `apps/duplicator` | Next.js | Railway plugin (auto-injected) |
| `widgets` | `apps/widgets` | Next.js | Railway plugin (auto-injected) |

---

## apps/cms

Payload CMS deployed as a Node.js service. Railway detects Next.js automatically.

### Initial Setup

1. Create a new Railway project (or add a service to an existing project).
2. Add a **PostgreSQL** plugin — Railway auto-injects `DATABASE_URL`.
3. Connect the GitHub monorepo. Set **Root Directory** to `apps/cms`.
4. Railway runs `pnpm build` then `pnpm start` automatically.

### Environment Variables

```
DATABASE_URL           # auto-injected by Railway Postgres plugin
PAYLOAD_SECRET         # random 32-char string — keep secret
NEXT_PUBLIC_SERVER_URL # https://your-cms.up.railway.app (no trailing slash)
CRON_SECRET            # random string for cron job auth
PREVIEW_SECRET         # random string for live preview auth
```

If using Cloudflare R2 for media:

```
S3_BUCKET              # R2 bucket name
S3_ACCESS_KEY_ID       # R2 access key
S3_SECRET_ACCESS_KEY   # R2 secret key
S3_ENDPOINT            # https://<account-id>.r2.cloudflarestorage.com
S3_REGION              # auto (or us-east-1 for compatibility)
```

### Database Migrations

Payload manages its own schema migrations. After deploying schema changes:

```bash
# From apps/cms — run against Railway's Postgres
railway run pnpm migrate
```

To create a new migration locally:

```bash
pnpm --filter cms migrate:create
```

### Local dev

```bash
cd apps/cms
docker compose up -d   # starts local Postgres
pnpm dev
```

A `Dockerfile` exists at `apps/cms/Dockerfile`. Railway will prefer it over nixpacks automatically if present.

---

## apps/duplicator and apps/widgets (BigCommerce Apps)

Both BC apps deploy to Railway in the same way. Key differences from the CMS service:

- **No Dockerfile** — Railway uses nixpacks to build Next.js automatically.
- **Prisma** (not Payload) manages the schema. Migrations run as part of the build step.
- The app is a BigCommerce embedded app — it must be registered in the BC Developer Portal with the correct OAuth callback URLs pointing to the Railway domain.

### Initial Setup

1. Add a new Railway service within the project.
2. Add a **PostgreSQL** plugin to the service — Railway auto-injects `DATABASE_URL`.
3. Set **Root Directory** to `apps/duplicator` (or `apps/widgets`).
4. Set **Build Command** to run migrations then build:

```
pnpm prisma migrate deploy && pnpm build
```

Or add a `build` script in the app's `package.json` that runs migrate before `next build`.

5. Set **Start Command** to `pnpm start`.

### Environment Variables

Copy the `.env.example` from the app and set all required values in the Railway dashboard.

Core variables every BC app needs:

```
DATABASE_URL                  # auto-injected by Railway Postgres plugin
BC_CLIENT_ID                  # from BC Developer Portal
BC_CLIENT_SECRET              # from BC Developer Portal
BC_APP_ID                     # numeric app ID from BC Developer Portal
NEXT_PUBLIC_APP_URL           # https://your-app.up.railway.app (no trailing slash)
JWT_SECRET                    # random 32-char string for session signing
```

Billing variables (if the app has paid plans):

```
BC_APPLICATION_ID             # same as BC_APP_ID (numeric)
BC_UNIFIED_BILLING_API_URL    # https://api.bigcommerce.com (prod)
```

### Prisma Migrations

Prisma runs `migrate deploy` (not `migrate dev`) in production — applies pending migrations without prompting.

```bash
# Locally, create a migration after editing schema.prisma:
pnpm --filter duplicator prisma migrate dev --name <migration-name>

# Verify the migration applies cleanly against Railway Postgres:
railway run --service duplicator pnpm prisma migrate deploy
```

### BigCommerce OAuth Callback URLs

After Railway assigns a domain, update the app in the BC Developer Portal:

| Callback | Value |
|----------|-------|
| Auth Callback URL | `https://<railway-domain>/api/auth` |
| Load Callback URL | `https://<railway-domain>/api/load` |
| Uninstall Callback URL | `https://<railway-domain>/api/uninstall` |

### Custom Domain

1. In Railway service → Settings → Domains, add your domain.
2. Add a CNAME DNS record pointing to the Railway-provided hostname.
3. Update `NEXT_PUBLIC_APP_URL` (and `BC_APP_URL` if used) to the new domain.
4. Update OAuth callback URLs in the BC Developer Portal.

---

## Logs & Monitoring

- View logs: Railway dashboard → service → Logs tab.
- Deploy history and rollbacks: Deployments tab.
- Postgres: use the Railway Postgres plugin viewer or `railway connect postgres --service <name>`.
