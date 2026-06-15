# Runtime Architecture Rebuild Notes

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`

## Summary

Duplicator is a BigCommerce embedded admin app served by a Hono app on Cloudflare Workers. The
Worker owns all auth, BigCommerce API calls, billing, Platform API sync, notifications, and
database writes. The client is a Vite-built React SPA that renders feature pages and calls
app-owned API routes.

The browser never receives a BigCommerce access token. It only receives app UI, app context, and
merchant-facing API responses.

## Process Layout

```txt
BigCommerce admin iframe
  -> Cloudflare Worker running Hono
     -> static Vite client files
     -> app API routes
        -> Cloudflare Hyperdrive
           -> Railway Postgres initially
           -> Neon Postgres later for apps that outgrow Railway
        -> Cloudflare R2 for large snapshots/artifacts
        -> BigCommerce store APIs with encrypted server-side token
        -> BigCommerce Unified Billing GraphQL with partner token
        -> optional Platform API through app-local outbox
        -> optional CMS content read
        -> optional Resend/Brevo side effects
```

## Server Entry

Current files:

- `src/server/index.ts`: loads env, initializes Sentry when configured, starts Hono.
- `src/server/app.ts`: registers route groups, applies HTML entry gate, serves Vite assets, serves SPA fallback.
- `src/server/load-env.ts`: local dotenv loading for development.

Rebuild requirements:

- Start Hono with a Cloudflare Workers entrypoint.
- Register API routes before the static SPA fallback.
- Exclude `/api/*` from HTML entry redirects.
- Serve `/assets/*` with immutable caching.
- Serve `index.html` for non-API routes.
- Inject runtime app config that the client needs, currently only `loginUrl`.
- Avoid Node-only runtime dependencies in request handlers.
- Use Hyperdrive for runtime Postgres access.
- Use direct provider Postgres URLs only for migrations, backups, restores, and admin scripts that
  run outside Workers.

## Route Groups

| File | Responsibility |
| --- | --- |
| `native-api-routes.ts` | health, readiness, session info, plan, platform context, auth, load, logout, uninstall, remove-user |
| `bigcommerce-content-routes.ts` | channels, channel activation, entities, pages, regions, snapshots, widget templates |
| `duplicator-workflow-routes.ts` | duplicate, history, restore, layout export/import |
| `billing-routes.ts` | shared Unified Billing routes plus local checkout proxy |
| `internal-routes.ts` | Platform sync worker, usage rollup, trial reminder cron |
| `http.ts` | JSON responses, error responses, positive integer parsing |

Rebuild rule: keep route handlers thin. Parse, authenticate, validate, call service functions,
return response. Do not put BigCommerce API details directly into React or route handlers.

## Client Entry

Current files:

- `src/client/main.tsx`: React root.
- `src/client/App.tsx`: route switch and root providers.
- `lib/navigation.tsx`: lightweight SPA navigation and link handling.
- `context/session.tsx`: BigCommerce SDK init and context-preserving navigation helper.
- `context/app-shell.tsx`: plan and active channel state through `@arcane/app-shell`.
- `src/client/features/layout.tsx`: header, nav, billing banner, route content shell.

Rebuild requirements:

- Initialize the BigCommerce app SDK once after mount.
- Preserve `context=store/<hash>` across internal links.
- Preserve `channel=<id>` across internal links.
- Keep app-wide state in providers only when multiple routes need it.
- Keep feature-specific selection and draft state inside feature components.
- Use SWR or an equivalent cache for plan, billing, channels, entities, snapshots, history, restore points, and platform context.

## Database Boundary

The app-local DB owns operational state:

- install user and store records
- encrypted BigCommerce access token
- user-store membership
- plan and entitlement state
- billing changes
- duplication logs
- restore points
- app usage events
- Platform API outbox events

The Platform DB does not replace app-local state. Platform API is optional and eventually
consistent. Core Duplicator workflows must continue when Platform API is down.

## Hosting And Data Platform

Default provider path:

| Layer | Initial provider | Later option | Notes |
| --- | --- | --- | --- |
| App runtime | Cloudflare Workers | Cloudflare Workers | Hono routes and Vite SPA assets run at the edge. |
| Runtime DB connection | Cloudflare Hyperdrive | Cloudflare Hyperdrive | Worker runtime should not depend on raw `DATABASE_URL`. |
| Primary app DB | Railway Postgres | Neon Postgres | Start cheap; migrate successful apps app-by-app. |
| Large object storage | Cloudflare R2 | Cloudflare R2 | Store snapshots, exports, job artifacts, and debug bundles. |

Do not use D1 as the primary database for this class of app. Jobs, billing state, audit rows,
restore points, outbox rows, admin repair history, and app events need Postgres semantics and a
portable migration path.

## Drizzle Rebuild Notes

Schema files:

- `src/db/schema.ts` or `packages/db/schema/duplicator.ts`
- generated SQL migrations under `drizzle/` or `apps/duplicator/drizzle/`

Important runtime and migration behavior:

- Drizzle schema is TypeScript source, but SQL migrations are committed to git.
- Runtime code receives DB access through a Hyperdrive-backed adapter.
- Route handlers call repository/service modules, not raw table queries.
- Production migrations run through a direct Railway or Neon Postgres connection, not through
  Hyperdrive.
- Build and migration commands are separate. `build` compiles only; `migrate` applies generated
  Drizzle SQL migrations.
- Worker runtime access must be verified against Cloudflare Workers before launch.

Models to recreate:

| Model | Purpose |
| --- | --- |
| `User` | BigCommerce user identity |
| `OAuthState` | Install CSRF/replay protection with hashed state, expiry, and consumed timestamp |
| `Store` | Store install state, encrypted token, merchant account UUID |
| `StoreUser` | Authorization join table for store/user membership |
| `Plan` | Current local entitlement and billing snapshot |
| `BillingChange` | Durable billing intent and checkout lifecycle |
| `DuplicationLog` | Append-only copy/restore audit trail |
| `RestorePoint` | Serialized pre-copy widget layout snapshots |
| `AppEvent` | Feature usage events for rollup |
| `PlatformSyncEvent` | Retryable outbox for Platform API sync |
| `WebhookRegistration` | Manifest-declared webhook registration status per store/scope |
| `WebhookDelivery` | Verified webhook delivery, idempotency, retry, and dead-letter ledger |
| `WebhookReplay` | Audited admin replay record for webhook deliveries |

## Shared Package Boundary

Do not reimplement shared behavior in the new repo unless the package is intentionally being
replaced.

| Package | Rebuild role |
| --- | --- |
| `@arcane/app-config` | typed app manifest, feature registry, generated docs inputs, app validation inputs |
| `@arcane/env` | typed env contracts, `.env.example` generation, runtime validation, redaction metadata |
| `@arcane/app-validator` | `validate:app` checks, standards evidence validation, generated-doc drift checks |
| `@arcane/bigcommerce-auth` | OAuth install, signed load verify, app session JWT, session resolution |
| `@arcane/bigcommerce-client` | authenticated BigCommerce REST/GraphQL transport, request IDs, retries, typed redacted errors |
| `@arcane/bigcommerce-content` | normalized channels, entities, pages, regions, widgets, widget templates, Page Builder links |
| `@arcane/bigcommerce-actions` | safe reusable BigCommerce actions for snapshots, mutations, billing, lifecycle, repair, and logging |
| `@arcane/bigcommerce-test-kit` | fake BigCommerce channels, content, widgets, failures, rate limits, billing, and webhooks |
| `@arcane/api-contracts` | route schemas, typed client fetchers, internal OpenAPI docs, and contract tests |
| `@arcane/webhooks` | webhook manifest registration, verified delivery, idempotency, replay, and admin contracts |
| `@arcane/metrics` | stable metric names, dimensions, and emitters for operational signals |
| `@arcane/jobs` | DB-backed job states, leases, retries, idempotency, cancellation, and progress contracts |
| `@arcane/embed` | CHIPS cookie options, HTML entry gate, trusted origin checks |
| `@arcane/billing` | catalog validation, price math, feature entitlements, channel filtering |
| `@arcane/billing-catalog` | typed billing catalog DSL, interval support, product-level checks, pricing UI data |
| `@arcane/bigcommerce-billing` | Unified Billing GraphQL transport |
| `@arcane/billing-routes` | shared checkout, schedule, cancel, return, webhook routes |
| `@arcane/platform-client` | service-token HTTP client for Platform API |
| `@arcane/notifications` | Resend email and Brevo CRM clients |
| `@arcane/logger` | redacted structured logs |
| `@arcane/error-reporter` | Sentry adapter and scrubber |
| `@arcane/app-shell` | shared plan/channel shell state |
| `@arcane/ui` | shared UI primitives |

## Future App Reuse

Duplicator should be the reference implementation for a shared Hono/Vite embedded-app foundation.
Once the patterns are stable, move repeated runtime wiring into `@arcane/bigcommerce-app-kit` or an
equivalent shared helper layer.

Runtime pieces that should become shared:

- App manifest loading: read `arcane.app.config.ts` and expose app slug, name, port, BigCommerce
  scopes/callbacks, feature keys, billing mode, and operations flags to generators and validation.
- Feature registry: shared feature metadata for routes, nav, gates, API routes, event names, docs,
  diagnostics, and tests.
- Env contracts: generate `.env.example`, runtime env validation, Railway checklist output, and
  scrubber metadata from one typed contract.
- OAuth state: shared generation, hashed persistence, expiry, one-time use, and replay rejection.
- Hono app factory conventions: register API routes first, apply HTML entry decisions after API
  routes, then serve static assets and SPA fallback.
- Standard route groups: lifecycle, content/product routes, billing, internal cron routes, health,
  and readiness.
- App config injection: safely inject non-secret runtime config into Vite `index.html`.
- Health/readiness: standard `/api/health` and `/api/ready` behavior.
- API contracts: schema-first request and response definitions that produce server validation,
  typed client fetchers, internal OpenAPI docs, and contract tests.
- BigCommerce client/action wiring: shared construction of authenticated BigCommerce clients,
  request ID propagation, typed redacted errors, retry/rate-limit behavior, and action logger
  context.
- BigCommerce action contracts: shared channel, content/entity, widget/layout, safe mutation,
  billing, lifecycle, repair, and store-resync action shapes.
- BigCommerce backpressure: shared per-store read/write limiter, retry-after handling, write
  concurrency caps, worker throttling, visible delayed states, and metrics.
- Internal cron guard: shared `CRON_SECRET` authorization helper for Platform sync, rollups, trial
  reminders, and future worker triggers.
- Protected-route session helper: one wrapper around auth resolution, access-token requirement,
  trusted-origin checks where needed, and consistent 401/403 responses.
- Entitlement helper: shared result shape for feature gates, channel allowlists, quota checks, and
  required upgrade prompts, with app-specific catalogs injected by each app.
- Billing catalog DSL: typed plan/interval/product-level definitions that generate quote math,
  entitlement matrix output, pricing UI data, and plan-gate tests.
- Protected action guard: Hono wrapper for session resolution, encrypted-token loading,
  entitlement enforcement, request IDs, AppEvent logging, redaction, and JSON/error responses.
- Request ID middleware: read or generate `x-request-id`, attach it to logs, Sentry context,
  AppEvent rows, Platform API calls, and response headers.
- JSON/error responses: standard response envelope and status mapping for all Hono apps.
- Job runtime: shared job and job-step states, leases, heartbeats, progress response shapes, retry
  metadata, cancellation, idempotency keys, per-store concurrency, and internal worker route guards.
- Admin console shell: shared diagnostics layout, internal authorization rules, store lookup,
  session diagnostics, billing timeline, job inspector, outbox replay, notification attempts,
  repair action audit requirements, and safe redaction behavior.
- Audit/event conventions: shared base fields, event naming rules, request ID linkage, actor
  metadata, and Platform rollup mapping.
- Metrics conventions: shared metric names and low-cardinality dimensions for launch, auth, API,
  BigCommerce, billing, jobs, Platform sync, and notifications.
- Generated docs and validation: route/env/feature/billing/event/cron/repair reference generation
  standards evidence generation, Marketplace submission evidence, and `pnpm validate:app <name>`.
- Webhook lifecycle: manifest-declared registration, verified delivery, idempotency, dead-letter
  handling, admin replay, diagnostics, and standards evidence.
- BigCommerce scenario test kit: reusable fakes, fixtures, and fake-server scenarios for lifecycle
  callbacks, no-cookie launch, content, widgets, billing, webhooks, rate limits, deleted resources,
  Platform API delays, and failure modes.
- Platform outbox routes: reusable batch processor route shape and limit validation.
- Startup/shutdown conventions: Sentry initialization, logger flushing, and graceful SIGTERM
  handling.

Runtime pieces that should remain app-specific:

- app-specific BigCommerce service wrappers
- app manifest values and product-specific feature registry entries
- app-specific composition of BigCommerce actions into product workflows
- product feature route handlers
- Drizzle operational tables and migrations
- billing catalog and plan feature matrix
- app-specific billing plan values and public pricing decisions
- app-specific entitlement matrix values and quota numbers
- app-specific job step execution logic
- app event type schemas
- app-specific repair mutations
- React page components and workflow state
- product-specific repair/admin tools
The shared architecture should be able to run with an app that has no product routes yet. Product
code should add contracts, feature definitions, job handlers, and UI on top of the generated
runtime rather than altering the runtime foundation.

Future apps should be generated from a base Hono/Vite template and then add product-specific routes
and UI. They should not copy Duplicator's current server files by hand.

## Request Trust Boundary

Every protected API route must:

1. Resolve the app session server-side.
2. Verify the session JWT or BigCommerce signed payload.
3. Verify `StoreUser` membership in the database.
4. Load and decrypt the store access token only on the server.
5. Enforce plan and channel access server-side.
6. Call BigCommerce APIs server-side through shared action APIs where possible.
7. Attach request IDs to BigCommerce calls, logs, AppEvent rows, and response headers.
8. Redact tokens, signed payloads, checkout nonces, emails, and full widget payloads from logs.

The UI may hide locked actions, but the server remains authoritative.

## Build And Deploy Contract

Development:

- `pnpm dev:client`: Vite client dev server.
- `pnpm dev:worker`: Cloudflare Worker local runtime via Wrangler.
- `pnpm dev`: runs the client and Worker preview/dev runtime.

Production build:

- generate or validate Drizzle SQL migrations
- apply Drizzle migrations against a direct Railway or Neon Postgres connection outside Hyperdrive
- `vite build` for client
- Worker bundle build for Hono routes
- `tsc --noEmit -p tsconfig.hono.json` or the Worker-specific TS config

Production deploy:

- deploy the Worker through Wrangler or CI
- bind Hyperdrive to Railway Postgres initially
- bind R2 bucket for app artifacts
- set Cloudflare Worker vars/secrets for app runtime
- keep direct `DATABASE_URL`/`DIRECT_DATABASE_URL` in migration/admin environments only

Rebuild note: migrations must not depend on Hyperdrive. Split build, migrate, and deploy commands
so CI can run Drizzle migrations against direct Railway or Neon Postgres before publishing a Worker
version.

## Runtime Health

Expose:

- `GET /api/health`: no DB dependency, returns `{ status: "ok" }`.
- `GET /api/ready`: Worker-compatible DB ping through Hyperdrive, returns 503 if DB is unavailable.

Use `/api/health` for external uptime monitoring. Use `/api/ready` for deploy readiness gates.
