# Railway Setup

Railway hosts the Payload CMS, Platform API, and the initial Postgres databases for embedded
BigCommerce apps. New embedded app runtimes should deploy to Cloudflare Workers and connect to
Railway Postgres through Cloudflare Hyperdrive. Successful apps can later move their database from
Railway Postgres to Neon Postgres without changing the Worker runtime shape.

## Services Overview

| Service | Root directory | Runtime | Postgres |
|---------|---------------|-----------|---------|
| `cms` | `apps/cms` | Railway Node / Payload | Railway plugin (auto-injected) |
| `platform-api` | `apps/platform-api` | Railway Node / Hono | Railway plugin |
| embedded app DBs | n/a | Cloudflare Workers runtime uses Hyperdrive | Railway Postgres initially |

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
R2_BUCKET              # R2 bucket name
R2_ACCESS_KEY_ID       # R2 access key
R2_SECRET_ACCESS_KEY   # R2 secret key
R2_ENDPOINT            # https://<account-id>.r2.cloudflarestorage.com
R2_REGION              # auto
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

## Embedded BigCommerce App Databases

New embedded BigCommerce apps should not deploy their runtime to Railway by default. The app
runtime deploys to Cloudflare Workers. Railway provides the initial Postgres database.

Key rules:

- **Cloudflare Worker runtime** owns Hono routes and Vite SPA serving.
- **Hyperdrive** connects the Worker to Railway Postgres at runtime.
- **Drizzle** manages schema and SQL migrations through a direct Railway database URL outside
  Hyperdrive.
- **R2** stores large app artifacts such as restore snapshots, exports, job artifacts, and debug
  bundles.
- **Neon Postgres** is the later migration target for apps that need stronger isolation or scaling.

### Initial Setup

1. Add a Railway **PostgreSQL** database for the app.
2. Create a dedicated database/user/schema for the app if sharing a cluster early.
3. Copy the direct database URL into the migration/admin environment as `DATABASE_URL` or
   `DIRECT_DATABASE_URL`.
4. Create a Cloudflare Hyperdrive configuration pointing to the Railway database.
5. Bind Hyperdrive to the app Worker.
6. Run Drizzle migrations from CI/local/admin tooling using the direct Railway database URL, not
   through Hyperdrive.

### Environment Variables

Copy the `.env.example` from the app and set direct migration/admin variables where migrations run.
Runtime variables and bindings live in Cloudflare.

Core variables every BC app needs:

```
DATABASE_URL                  # direct Railway Postgres URL for migrations/admin scripts
DIRECT_DATABASE_URL           # optional direct URL when distinct from DATABASE_URL
DATABASE_PROVIDER=railway
DATABASE_RUNTIME=hyperdrive
OBJECT_STORAGE_PROVIDER=r2
BC_CLIENT_ID                  # from BC Developer Portal
BC_CLIENT_SECRET              # from BC Developer Portal
BC_APP_ID                     # numeric app ID from BC Developer Portal
APP_URL                       # https://your-worker-domain.example.com (no trailing slash)
JWT_SECRET                    # random 32-char string for session signing
```

Billing variables (if the app has paid plans):

```
BC_APPLICATION_ID             # same as BC_APP_ID (numeric)
BC_UNIFIED_BILLING_API_URL    # https://api.bigcommerce.com (prod)
```

### Drizzle Migrations

Drizzle migrations should be generated as SQL files and committed to git. Production migration jobs
apply pending migrations through a direct Railway or Neon Postgres URL. Do not run migrations
through Hyperdrive.

```bash
# Locally, generate a migration after editing src/db/schema.ts:
pnpm --filter duplicator drizzle-kit generate

# Verify the migration applies cleanly against Railway Postgres using a direct URL:
DATABASE_URL=<railway-direct-url> pnpm --filter duplicator drizzle-kit migrate
```

### BigCommerce OAuth Callback URLs

After Cloudflare assigns the Worker route/custom domain, update the app in the BC Developer Portal:

| Callback | Value |
|----------|-------|
| Auth Callback URL | `https://<worker-domain>/api/auth` |
| Load Callback URL | `https://<worker-domain>/api/load` |
| Uninstall Callback URL | `https://<worker-domain>/api/uninstall` |

### Custom Domain

Embedded app custom domains are managed in Cloudflare, not Railway. Railway has no public app
domain for new Worker-hosted embedded apps.

1. Attach the Worker route/custom domain in Cloudflare.
2. Update `APP_URL` and any public app URL variables in Cloudflare.
3. Update OAuth callback URLs in the BC Developer Portal.

---

## Logs & Monitoring

- View CMS/Platform API logs: Railway dashboard → service → Logs tab.
- View Worker app logs: Cloudflare Workers logs, Logpush, or the configured log backend.
- Deploy history and rollbacks for CMS/Platform API: Railway Deployments tab.
- Deploy history and rollbacks for embedded apps: Cloudflare Workers deployments.
- Postgres: use the Railway Postgres plugin viewer or `railway connect postgres --service <name>`.
