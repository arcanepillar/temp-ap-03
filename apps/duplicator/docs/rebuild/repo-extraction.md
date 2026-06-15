# Repository Extraction And No-Copy Rebuild

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`

## Goal

Rebuild or move Duplicator without opening files side by side and copying chunks by hand.

The current default is monorepo-first: keep Duplicator and future apps in this pnpm workspace while
shared foundations stabilize. Separate-repo extraction is supported as a future-compatible path, but
it is not the default recommendation right now.

There are two valid split-ready paths if a separate repository becomes necessary:

1. History-preserving extraction: move the current app and required packages into a new repo using
   Git operations.
2. Contract-based rebuild: create a new app and reimplement against documented contracts, using
   published shared packages.

Choose based on whether the destination repo needs exact behavior immediately or a cleaner rebuild.
Until that need exists, keep development in the monorepo and make packages internally publish-ready.

## Option A: History-Preserving Extraction

Use this when the target repo should start with the current implementation. Do not use this as the
normal app #2 bootstrap path; future apps should start from the shared Hono/Vite app template once
the monorepo foundation is hardened.

### Recommended approach

1. Create a branch dedicated to extraction.
2. Use `git subtree split --prefix=apps/duplicator` to create a branch containing only the app.
3. Push that branch to the new repository.
4. Add the shared packages as dependencies from a private registry or Git package source.
5. Replace `workspace:*` dependencies in `apps/duplicator/package.json` with versioned packages.
6. Add the root-level scripts, lockfile, CI, deploy config, and environment docs in the new repo.

### Why this is not copy-paste

`git subtree split` preserves commit history for the selected directory. It also avoids accidental
manual omissions like forgetting Drizzle migrations, Vite server config, scripts, tests, or docs.

### What must come with the app

Duplicator currently depends on these workspace packages:

- `@arcane/app-shell`
- `@arcane/app-config` once created
- `@arcane/bigcommerce-actions` once created
- `@arcane/bigcommerce-auth`
- `@arcane/bigcommerce-billing`
- `@arcane/bigcommerce-client` once created
- `@arcane/bigcommerce-content` once created
- `@arcane/bigcommerce-test-kit` once created
- `@arcane/billing`
- `@arcane/billing-catalog` once created
- `@arcane/billing-routes`
- `@arcane/content-client`
- `@arcane/embed`
- `@arcane/env` once created
- `@arcane/error-reporter`
- `@arcane/logger`
- `@arcane/notifications`
- `@arcane/platform-client`
- `@arcane/ui`

You either publish these packages or copy them as proper packages with their own package manifests
and tests. Do not inline package source into the app. Inlining destroys the boundary that makes
future apps reusable.

### New repo package strategy

Preferred only when extraction is required:

- Keep Duplicator as the only app package in the destination repo.
- Consume shared packages from a private npm registry or GitHub Packages.
- Use exact or caret versions depending on release discipline.
- Keep package APIs stable and add changelogs to the shared packages.

Acceptable temporary path when packages are not yet published:

- Keep a small pnpm workspace in the new repo.
- Include only Duplicator plus required shared packages.
- Remove unrelated apps and knowledge that do not apply.
- Plan a follow-up to publish shared packages.

Avoid:

- Changing every import from `@arcane/*` to relative paths.
- Duplicating shared packages into `lib/shared`.
- Deleting docs and migrations because they are not needed at runtime.

## Monorepo-First Package Strategy

While apps remain in this monorepo:

- keep shared packages private and consumed through `workspace:*`
- keep package manifests, exports, builds, and tests publish-ready
- do not import package internals from apps
- do not import app code from packages
- document package public APIs before app #2 depends on them
- use Duplicator to validate package contracts before scaffolding the next app

This gives the team monorepo speed now and split-ready discipline later.

## Option B: Contract-Based Rebuild

Use this when the target repo should be cleaner than the current implementation or should adopt
cookieless auth from the start.

### Build from these contracts

| Contract | Source |
| --- | --- |
| App manifest and feature registry | `arcane.app.config.ts`, `docs/rebuild/plug-and-play-app-platform.md` |
| Env contract and generated env docs | `lib/env.ts`, `@arcane/env` |
| BigCommerce install/load/session lifecycle | `knowledge/bigcommerce/auth-session.md`, `src/server/native-api-routes.ts` |
| Embed and cookie policy | `knowledge/bigcommerce/embed-security.md`, `@arcane/embed/core` |
| Drizzle data model | `src/db/schema.ts` plus generated SQL migrations |
| Route inventory | `docs/api-surface.md`, `src/server/app.ts` |
| Page workflows | `docs/workflows.md`, `docs/rebuild/pages-and-features.md` |
| Billing state machine and catalog DSL | `docs/rebuild/billing-plans-gating.md`, `@arcane/billing-routes`, `@arcane/billing-catalog` |
| BigCommerce action API contracts | `docs/rebuild/monorepo-foundation.md`, `@arcane/bigcommerce-client`, `@arcane/bigcommerce-content`, `@arcane/bigcommerce-actions` |
| Platform sync behavior | `docs/rebuild/platform-notifications-observability.md`, `lib/platform-sync.ts` |
| Notification behavior | `@arcane/notifications`, `lib/platform.ts`, `lib/services/billing/notifications.ts` |

### Rebuild sequence

1. Create a Hono + Vite + React app from `arcane.app.config.ts`.
2. Generate env examples, route docs, feature registry, and app docs from contracts.
3. Add Drizzle and the app-local schema.
4. Add auth lifecycle routes.
5. Wire shared BigCommerce client/content/action APIs.
6. Add plan gates and channel gates through the shared entitlement decision contract.
7. Compose the core duplicate workflow from shared actions and protected route guards.
8. Add history and restore.
9. Add editor/rearrange/layouts/multipage.
10. Add billing catalog DSL and shared billing routes.
11. Add Platform API outbox, notifications, logging, and health checks.
12. Add BigCommerce test-kit coverage, generated docs checks, and `validate:app`.

## Shared Package Release Checklist

Before using a separate repo, each shared package needs:

- `package.json` with correct `name`, `version`, `exports`, `types`, and build script.
- A build artifact strategy: publish compiled JS and `.d.ts`, not source-only unless the target repo transpiles dependencies.
- Tests for package-level behavior, especially auth, billing, embed cookies, and Platform API client.
- Semver release discipline. Auth and billing changes should be minor or major releases, not silent package swaps.
- Changelog entries for behavior changes.
- Fixture-based tests for generators, app manifest validation, env contracts, billing catalog DSL,
  feature registry output, protected route guards, generated docs, and `validate:app`.

## Environment Contract

The destination repo must define the same operational env groups:

| Group | Env vars |
| --- | --- |
| BigCommerce OAuth | `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK` |
| Session and token storage | `JWT_KEY`, `TOKEN_ENCRYPTION_KEY` |
| Database | `DATABASE_URL` |
| Billing | `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_UNIFIED_BILLING_API_URL` |
| Embed and local overrides | `LOGIN_URL`, `API_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `ENFORCE_EMBED_CHECK` |
| Platform API | `PLATFORM_API_URL`, `PLATFORM_API_TOKEN` |
| CMS app content | `CMS_URL`, `NEXT_PUBLIC_CMS_URL` |
| Notifications | `RESEND_API_KEY`, `NOTIFICATIONS_FROM_EMAIL`, `BREVO_API_KEY`, `BREVO_LIST_ID_ACTIVE`, `BREVO_LIST_ID_TRIALING`, `BREVO_LIST_ID_CHURNED` |
| Observability | `LOG_LEVEL`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `CRON_SECRET` |

## Migration Risks

- `workspace:*` dependencies will fail outside the monorepo unless shared packages are published or included.
- `@` path aliases depend on Vite and TypeScript config in the app.
- Drizzle schema and migrations are app-local.
- `pnpm build` must not apply migrations; deploy pipelines should run an explicit migration step
  before Worker deployment.
- BigCommerce callback URLs are tied to the deployed app origin. A new repo/service requires Developer Portal callback updates.
- Billing `BC_APPLICATION_ID` must match the app in the Developer Portal. A clone using a new marketplace app needs new product IDs and plan aliases.
- Platform API app slug is currently hard-coded as `duplicator` in several files. A renamed app must update every app slug used for Platform snapshots, CMS content, CRM prefixes, and usage events.

## When To Prefer Contract-Based Rebuild

Prefer a contract-based rebuild when:

- You want cookieless auth from the beginning.
- You want to simplify stale docs and removed features.
- You want to make packages versioned and public/private-registry consumable.
- You want to adjust the UI or information architecture.
- You want stronger tests before launch.

Prefer extraction when:

- You need production parity quickly.
- You are moving deployment ownership but not changing behavior.
- You need commit history for compliance or debugging.
