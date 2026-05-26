# Local Development Setup

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: 2026-05-04

## Goal

Run the CMS, website, BigCommerce embedded apps, and local Unified Billing test server together
without port conflicts or hidden environment assumptions.

## Recommended Ports

The app package `dev` scripts use each framework's default port when run directly. For the full
stack, pass explicit ports:

| Service | App | URL | Start command |
|---------|-----|-----|---------------|
| Website | `apps/website` | `http://localhost:3000` | `pnpm --filter @arcane/website dev -- -p 3000` |
| CMS | `apps/cms` | `http://localhost:3001` | `pnpm --filter @arcane/cms dev -- -p 3001` |
| Duplicator | `apps/duplicator` | `http://localhost:3002` | `pnpm --filter @arcane/duplicator dev -- -p 3002` |
| Widgets | `apps/widgets` | `http://localhost:3003` | `pnpm --filter @arcane/widgets dev -- -p 3003` |
| Platform API | `apps/platform-api` | `http://localhost:4020` | `pnpm dev:platform-api` |
| Billing server | `apps/billing-server` | `http://localhost:4010` | `pnpm dev:billing-server` |

## First Run

1. Install dependencies from the repo root:
   ```bash
   pnpm install
   ```

2. Copy app env templates:
   ```bash
   cp apps/cms/.env.example apps/cms/.env
   cp apps/billing-server/.env.example apps/billing-server/.env
   cp apps/platform-api/.env.example apps/platform-api/.env
   cp apps/duplicator/.env.example apps/duplicator/.env.local
   cp apps/widgets/.env.example apps/widgets/.env.local
   ```

3. Create dedicated local Postgres databases for each app that needs one:
   - CMS: `payload`
   - Platform API: `platform`
   - Billing server: `billing_test`
   - Duplicator: app-specific database
   - Widgets: app-specific database

4. Generate/apply database state:
   ```bash
   pnpm --filter @arcane/billing-server db:generate
   pnpm --filter @arcane/billing-server db:migrate
   pnpm db:platform-api:generate
   pnpm db:platform-api:migrate
   pnpm --filter @arcane/duplicator exec prisma migrate dev
   pnpm --filter @arcane/widgets exec prisma migrate dev
   ```

For the CMS, keep `PAYLOAD_DB_PUSH=true` locally so Payload can push schema changes while the CMS
is being developed. Production/staging should use Payload migrations instead.

## Minimum Env By App

### CMS

Required locally:

- `DATABASE_URL`
- `PAYLOAD_SECRET`
- `NEXT_PUBLIC_SERVER_URL=http://localhost:3001`
- `PAYLOAD_DB_PUSH=true`

R2 variables are only required when testing media upload against Cloudflare R2.

### Website

Required locally:

- `NEXT_PUBLIC_CMS_URL=http://localhost:3001`

Optional:

- `NEXT_PUBLIC_SITE_URL=http://localhost:3000`

The website has no database and must read CMS content through `@arcane/content-client`.

### Duplicator / Widgets

Required locally:

- `CLIENT_ID`
- `CLIENT_SECRET`
- `AUTH_CALLBACK`
- `JWT_KEY`
- `TOKEN_ENCRYPTION_KEY`
- `DATABASE_URL`

For embedded BigCommerce iframe testing, `AUTH_CALLBACK` must be the public HTTPS URL that
BigCommerce can reach, ending in `/api/auth`. Use a tunnel to the chosen local app port:

- Duplicator local app port: `3002`
- Widgets local app port: `3003`

Optional local billing test values when using `apps/billing-server`:

- `BC_UNIFIED_BILLING_API_URL=http://localhost:4010`
- `BC_PARTNER_ACCOUNT_UUID=test-partner`
- `BC_ACCOUNT_API_TOKEN=test-token`
- `BC_APPLICATION_ID=test-app`
- `BC_PLAN_ID_STARTER=starter`
- `BC_PLAN_ID_PRO=pro`
- `BC_PLAN_ID_PLUS=plus`

Use the billing-server origin for `BC_UNIFIED_BILLING_API_URL`; the shared billing client
normalizes it to `/accounts/{partnerAccountUuid}/graphql`. Full endpoint values are tolerated,
but the origin form keeps local env files easiest to scan.

Optional Platform API values for install/load/uninstall sync:

- `PLATFORM_API_URL=http://localhost:4020`
- `PLATFORM_API_TOKEN=<original-service-token>`

Widgets also supports:

- `ADMIN_STORE_HASH` for `/admin` and `/api/admin/**`

### Platform API

Required locally:

- `PORT=4020`
- `DATABASE_URL`
- `PLATFORM_API_TOKEN_HASHES`
- `TOKEN_ENCRYPTION_KEY`
- `CORS_ALLOWED_ORIGINS`

`PLATFORM_API_TOKEN_HASHES` is a comma-separated list of SHA-256 token hashes. Generate one with:

```bash
PLATFORM_API_TOKEN="$(openssl rand -base64 32)"
printf '%s' "$PLATFORM_API_TOKEN" | shasum -a 256 | awk '{print $1}'
```

Store the printed hash in `apps/platform-api/.env` as `PLATFORM_API_TOKEN_HASHES`. Store the
original `PLATFORM_API_TOKEN` value in each app's `.env.local` when enabling lifecycle sync.

Generate `TOKEN_ENCRYPTION_KEY` with:

```bash
openssl rand -base64 32
```

### Billing Server

Required locally:

- `PORT=4010`
- `PARTNER_ACCOUNT_UUID=test-partner`
- `ACCOUNT_API_TOKEN=test-token`
- `APPLICATION_ID=test-app`
- `DATABASE_URL`

Optional webhook simulation:

- `WEBHOOK_TARGET_URL=<public-or-local app billing webhook URL>`
- `WEBHOOK_SIGNING_SECRET`

## Startup Order

1. Start Postgres.
2. Start CMS on port `3001`.
3. Start website on port `3000` with `NEXT_PUBLIC_CMS_URL=http://localhost:3001`.
4. Start Platform API on port `4020` once app Platform API integration is enabled.
5. Start billing server on port `4010` if testing Unified Billing locally.
6. Start one embedded app at a time, or run Duplicator on `3002` and Widgets on `3003`.
7. Start HTTPS tunnels for any embedded app you want BigCommerce to load.

## CMS To Website Content Flow

1. Open `http://localhost:3001/admin`.
2. Create the first Payload admin user if the CMS database is empty.
3. Create/publish the CMS records the website route needs:
   - `apps` for `/apps` and `/apps/[slug]`
   - `appFeaturePages` for `/apps/[slug]/features/[featureSlug]`
   - `pages` for generic CMS pages
   - `posts`, `docs`, and `guides` for their respective routes
4. Keep content status `published` for anonymous website reads.
5. Reload the website on `http://localhost:3000`.

There is no workspace seed script yet. Use the Payload admin UI for local content until a seed or
file-import workflow is added.

## BigCommerce Sandbox Flow

1. Create or use a BigCommerce sandbox store.
2. Create a local HTTPS tunnel to the embedded app port.
3. In the BigCommerce Developer Portal app settings, set install/load/remove callbacks to the
   tunnel URL for the app route handlers.
4. Set the app `.env.local` `AUTH_CALLBACK` to the same tunnel URL ending in `/api/auth`.
5. Keep access tokens server-side only; the local app stores encrypted tokens in its database.
6. Install or load the app through BigCommerce admin, not by opening the local app URL directly.

### Embedded App Hono Runtime

Duplicator and Widgets run on Hono + Vite. The Hono server reads app-local env files from the app
directory before starting:

- `.env.${NODE_ENV}.local`
- `.env.local`
- `.env.${NODE_ENV}`
- `.env`

For local embedded Hono smoke, set the app `.env.local` `PORT` to the tunneled port or pass it on
the command line:

```bash
pnpm --filter @arcane/duplicator preflight:hono
pnpm --filter @arcane/widgets preflight:hono
PORT=3002 pnpm --filter @arcane/duplicator dev
PORT=3003 pnpm --filter @arcane/widgets dev
```

Run `preflight:hono` before changing BigCommerce Developer Portal callbacks or starting a sandbox
install/load test. It validates the required OAuth, session, database, billing, and app-specific
env vars, verifies that `AUTH_CALLBACK` is a public HTTPS `/api/auth` URL, and prints the callback
URLs to configure for install, load, uninstall/remove user, and billing webhooks.

For compiled Hono smoke after `build:hono`, use:

```bash
pnpm --filter @arcane/duplicator smoke:hono
pnpm --filter @arcane/widgets smoke:hono
```

`smoke:hono` injects dummy required env values only when missing so it can validate local shell and
missing-session behavior. It is not a replacement for BigCommerce sandbox smoke with real app
credentials, a real `AUTH_CALLBACK`, and a real database.

## Database Command Rules

- Use `prisma migrate dev` for local Duplicator/Widgets development databases.
- Use `prisma migrate deploy` for staging/production deploys.
- Use `prisma db push` only for disposable throwaway databases where migration history does not
  matter.
- Do not run `pnpm build` for BC apps casually; those build scripts run `prisma migrate deploy`.

## Known Port Conflicts

- Website and CMS are Next.js-based and default to port `3000` if no port is passed. Duplicator
  and Widgets are Hono-based and use their app-specific server defaults.
- CMS Playwright tests expect the CMS on `3000` because they run the app in isolation from
  `apps/cms`. The full-stack local setup uses CMS port `3001`.
- Billing server defaults to `4010`.
