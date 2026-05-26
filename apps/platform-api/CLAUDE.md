# Platform API — Claude Instructions

> You are working in `apps/platform-api/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Shared Hono service (Railway) that provides platform-level store identity, app install records,
subscription snapshots, and future cross-app eligibility logic. It is the only approved gateway to
the shared Platform DB. Embedded app frontends must never call it directly — app backends call it
with service tokens.

## Repo Map

- `src/index.ts` — entry point, server startup
- `src/app.ts` — Hono app wiring, route registration
- `src/middleware/service-auth.ts` — service token auth middleware
- `src/routes/` — route handlers (health, root, installs, stores, subscriptions, billing-events)
- `src/routes/validation.ts` — shared Zod validators
- `src/repositories/platform-repository.ts` — repository interface
- `src/repositories/prisma-platform-repository.ts` — Prisma-backed implementation
- `src/repositories/memory-platform-repository.ts` — in-memory implementation for tests
- `src/utils/` — env config, logger
- `src/app.test.ts` — integration tests

## Commands

```bash
pnpm dev:platform-api         # from repo root
cd apps/platform-api
pnpm dev              # starts on port 4020 (tsx watch)
pnpm build
pnpm typecheck
pnpm test
```

Database commands (run from repo root):
```bash
pnpm db:platform-api:generate   # regenerate Prisma client
pnpm db:platform-api:migrate    # run migrations
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Service metadata |
| `GET` | `/healthz` | Health check (unauthenticated) |
| `GET` | `/stores/:storeHash` | Fetch shared store identity |
| `GET` | `/stores/:storeHash/subscription?app=<slug>` | Fetch one app's subscription snapshot |
| `PUT` | `/installs/:appSlug/:storeHash` | Upsert install / store identity |
| `POST` | `/installs/:appSlug/:storeHash/uninstall` | Mark install uninstalled |
| `PUT` | `/subscriptions/:appSlug/:storeHash` | Upsert subscription snapshot |
| `POST` | `/billing-events` | Record billing event summary |

All non-health routes require `Authorization: Bearer <PLATFORM_API_TOKEN>`.

## Environment Variables

```env
DATABASE_URL=                  # Railway Postgres connection string
PLATFORM_API_TOKEN_HASHES=     # Comma-separated SHA-256 hashes of allowed service tokens
TOKEN_ENCRYPTION_KEY=          # AES key for encrypting BC access tokens at rest (base64, 32 bytes)
CORS_ALLOWED_ORIGINS=          # Comma-separated allowed origins (app backends, not browsers)
PORT=4020                      # Optional: defaults to 4020
LOG_LEVEL=info                 # Optional: pino log level
```

Generate token and hash:
```bash
PLATFORM_API_TOKEN="$(openssl rand -base64 32)"
printf '%s' "$PLATFORM_API_TOKEN" | shasum -a 256 | awk '{print $1}'
```

Each consuming app needs in its own `.env`:
```env
PLATFORM_API_URL=http://localhost:4020
PLATFORM_API_TOKEN=<original-token>
```

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Service token auth only — no browser cookies, no store-level BC tokens.
- Embedded app frontends call their own app backend; the app backend calls Platform API.
- If Platform API is unavailable, apps must still succeed locally (eventual consistency).
- Do not store app-specific operational data here (copy history, widget templates, etc.).
- All BC access tokens must be encrypted before storage using `TOKEN_ENCRYPTION_KEY`.

## Task-Based Knowledge

| Task | Read |
|------|------|
| Platform API design decisions | `../../knowledge/decisions/0004-platform-api.md` |
| Auth / session patterns | `../../knowledge/bigcommerce/auth-session.md` |
| Billing webhooks | `../../knowledge/bigcommerce/billing-webhooks.md` |
| Prisma patterns | `../../knowledge/platform/prisma-patterns.md` |
| Railway deploy | `../../knowledge/infra/railway.md` |

## App Docs

- `README.md` — setup, endpoints, local secrets quickstart
- `AGENTS.md` — agent operating notes and read-first list

## Memory Policy

- App-specific durable findings: update `docs/` (create if needed)
- Platform API design changes: update `../../knowledge/decisions/0004-platform-api.md`
- Repo structure changes: update root `CLAUDE.md`
- This file: only when stable repo-wide rules change
