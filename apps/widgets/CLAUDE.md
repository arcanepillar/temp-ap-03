# Repo Operating Notes

> Before working in this app, read `../knowledge/00-overview.md` and `../knowledge/01-working-rules.md`,
> then the relevant domain docs listed under **Shared Knowledge** below.

## Repo Map

- `app/`: App Router pages and route handlers
- `app/(features)/widgets/`: template browser and merchant template editor
- `app/(features)/placements/`: placement manager with drag-drop reorder
- `app/(features)/billing/`: billing page
- `app/admin/`: admin-only routes, guarded by `ADMIN_STORE_HASH`
- `app/components/shared/`: channel-selector, plan-badge, plan-gate
- `app/components/billing/`: billing page components
- `app/components/admin/`: admin CRUD drawers and schema builder
- `app/components/widgets/`: merchant template section, template cards
- `app/components/placements/`: placement cards, sortable placement card
- `lib/auth.ts`, `lib/security.ts`, `lib/admin-auth.ts`, `proxy.ts`: auth, session, admin guard, embed gating
- `lib/services/`: BC API helpers and feature service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma`: persistence and Prisma wiring
- `hooks/`: SWR hooks — plan, billing, channels, widget templates, placements, admin, merchant templates
- `types/`: shared API and UI contracts
- `__tests__/`: Vitest coverage for service-layer logic

## Commands

- `npm run dev`
- `npm run lint`
- `npm run test`
- `npm run test:coverage`
- `npm run build` (`prisma generate && prisma migrate deploy && next build`)
- `npx prisma generate`

## Conventions

- This repo uses Next.js 16 App Router. Read the relevant guide in `node_modules/next/dist/docs/` before framework-level changes.
- Use App Router route handlers in `app/api/**`.
- Use `proxy.ts`, not `middleware.ts`.
- Authenticate server routes with `getSession(request)`; admin routes use `getAdminSession(request)`.
- Keep BigCommerce access tokens server-side only; they are encrypted before storage.
- Prefer shared types from `types/**` and service helpers from `lib/services/**`.
- Keep the Prisma client output in `lib/generated/prisma`.
- New or substantially changed code should include brief senior-level comments where control flow,
  ownership, billing/state transitions, or data invariants are not obvious from the code itself.
  Comment the intent and the non-obvious constraint — do not narrate line-by-line mechanics.

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`
- `ADMIN_STORE_HASH`: when set, `/admin` and `/api/admin/**` are accessible only to sessions from that store hash; unset = 503
- `ENFORCE_EMBED_CHECK=true`: enables embed gating via `isEmbeddedAppRequest`; omit/other value = bypass (default for dev)
- `bc_app_session` is the session cookie name
- `npm run build` is side-effectful because it runs `prisma migrate deploy`

## Validation

- Docs/config/light refactors: `npm run lint`
- Service or plan logic: `npm run test` and `npm run lint`
- Only run `npm run build` when you intentionally want DB-backed build validation

## App Docs

Read these when working on app-specific behavior:

- `../apps/widgets/overview.md` — feature areas, plan tiers, key source files, Prisma models
- `../apps/widgets/domain-rules.md` — plan enforcement, template/placement/channel invariants
- `../apps/widgets/api-surface.md` — full route inventory
- `../apps/widgets/progress/current-task.md` — current or last completed task state

## Shared Knowledge (parent)

Read the relevant files for the domain you are working in:

- `../knowledge/bigcommerce/auth-session.md` — install/load/session/uninstall lifecycle
- `../knowledge/bigcommerce/embed-security.md` — proxy.ts, cookie, iframe trust rules
- `../knowledge/bigcommerce/env-and-secrets.md` — env var catalogue and secret handling
- `../knowledge/bigcommerce/billing-webhooks.md` — Unified Billing, webhook reconciliation
- `../knowledge/bigcommerce/widgets-api.md` — widget template and placement patterns
- `../knowledge/bigcommerce/content-api-patterns.md` — server-side BC API proxy pattern
- `../knowledge/platform/nextjs-patterns.md` — App Router conventions
- `../knowledge/platform/prisma-patterns.md` — schema, persistence patterns
- `../knowledge/platform/testing-strategy.md` — coverage expectations and validation approach

## Memory Policy

- After each task, update `../apps/widgets/progress/current-task.md`.
- Update `../apps/widgets/**` only for durable app-specific knowledge.
- Update `../knowledge/**` when a shared pattern changes; update in the same task as the code.
- Update this file only when stable repo-wide rules change.
- Do not store transcripts, long logs, or repeated information.
- Remove stale guidance when superseded.
- Before finishing any substantial coding task, review whether memory files need updates.
