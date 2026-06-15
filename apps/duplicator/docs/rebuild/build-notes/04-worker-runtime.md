# 04. Worker Runtime

## Goal

Boot the Cloudflare Worker, serve the Vite SPA, and register API routes in the correct order.

## Why This Exists

The runtime is the first executable proof that the new stack works. It also establishes the route
ordering needed for API routes, static assets, cookieless launch, health, and readiness.

## Learn Before Coding

- How Hono runs on Cloudflare Workers.
- Why API routes must register before SPA fallback.
- Why URL fragments are invisible to the server.
- Why `health` and `ready` have different purposes.

## Files To Create

```txt
apps/duplicator/src/server/index.ts
apps/duplicator/src/server/app.ts
apps/duplicator/src/server/routes/health.ts
apps/duplicator/src/server/routes/ready.ts
apps/duplicator/index.html
apps/duplicator/vite.config.ts
apps/duplicator/wrangler.jsonc
```

## Route Order

1. Middleware: request ID, logging, Sentry scope.
2. `/api/health`.
3. `/api/ready`.
4. Lifecycle API routes.
5. Product API routes.
6. Internal/admin routes.
7. Static assets.
8. SPA fallback.

## API Contracts

```txt
GET /api/health -> { status: "ok", requestId }
GET /api/ready -> { status: "ok" | "degraded", checks, requestId }
```

## Acceptance Criteria

- Worker preview serves `index.html`.
- `/api/health` does not require DB.
- `/api/ready` checks Hyperdrive/Postgres.
- `/api/*` never falls through to SPA HTML.
- Non-API routes serve the SPA.

## Verification

```bash
pnpm --filter duplicator preview
curl http://localhost:<port>/api/health
curl http://localhost:<port>/api/ready
curl http://localhost:<port>/duplicate
```

## Codex Review Questions

- What happens when a user directly opens `/duplicate`?
- Why should `/api/ready` fail when DB is unavailable but `/api/health` should not?
- Where would request ID middleware be registered and why?

