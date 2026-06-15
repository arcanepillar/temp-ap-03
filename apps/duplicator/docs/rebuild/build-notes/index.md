# Build Notes Index

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `../index.md`, `../target-architecture-contract.md`, `../day-one-readiness.md`, `../rebuild-checklist.md`, `../hosting-data-platform.md`, `../runtime-architecture.md`

## Purpose

These notes turn the rebuild plan into an implementation curriculum. Each note is a vertical slice
you can build with Codex while still learning the decisions, APIs, data flow, and tests behind the
implementation.

Use them in order. Do not ask Codex to build multiple major phases at once. The goal is to keep
each step understandable, testable, and reversible.

## Build Order

1. [00-decisions-and-repo-foundation.md](./00-decisions-and-repo-foundation.md)
2. [01-hosting-data-platform.md](./01-hosting-data-platform.md)
3. [02-shared-app-platform.md](./02-shared-app-platform.md)
4. [03-database-and-storage.md](./03-database-and-storage.md)
5. [04-worker-runtime.md](./04-worker-runtime.md)
6. [05-cookieless-auth.md](./05-cookieless-auth.md)
7. [06-client-shell.md](./06-client-shell.md)
8. [07-typed-api-contracts.md](./07-typed-api-contracts.md)
9. [08-bigcommerce-actions.md](./08-bigcommerce-actions.md)
10. [09-billing-lifecycle.md](./09-billing-lifecycle.md)
11. [10-jobs-runtime.md](./10-jobs-runtime.md)
12. [11-duplicator-core.md](./11-duplicator-core.md)
13. [12-feature-pages.md](./12-feature-pages.md)
14. [13-platform-sync-notifications.md](./13-platform-sync-notifications.md)
15. [14-admin-diagnostics.md](./14-admin-diagnostics.md)
16. [15-observability-metrics.md](./15-observability-metrics.md)
17. [16-tests-validation.md](./16-tests-validation.md)
18. [17-production-readiness.md](./17-production-readiness.md)
19. [18-learning-with-codex.md](./18-learning-with-codex.md)

## Product Detail Notes

Use these as required companions to phases 08-12 when building the complete Duplicator product
surface. The numbered build phases establish the platform and sequencing; these notes provide the
route contracts, UI states, workflow edge cases, and acceptance tests that prevent a shell-only
implementation.

20. [19-content-channel-apis.md](./19-content-channel-apis.md)
21. [20-duplication-workflows.md](./20-duplication-workflows.md)
22. [21-editor-rearrange-multipage.md](./21-editor-rearrange-multipage.md)
23. [22-layout-export-import.md](./22-layout-export-import.md)
24. [23-history-restore.md](./23-history-restore.md)
25. [24-billing-ui-entitlements.md](./24-billing-ui-entitlements.md)

## How To Use Each Note

For each note:

1. Read the linked rebuild docs.
2. Ask Codex to identify files it will touch before editing.
3. Ask Codex to implement only that phase.
4. Run the listed verification.
5. Ask Codex for a post-build walkthrough using the note's review questions.
6. Update the note if the implementation teaches you something the plan missed.

## Standard Codex Prompt

```txt
Use apps/duplicator/docs/rebuild/build-notes/<note>.md as the implementation brief.
This repo uses pnpm workspaces with Turborepo; route all cross-package lifecycle commands through
Turbo unless the note explicitly says otherwise.
Before editing, list the files you expect to touch and why.
Implement only this phase.
After editing, run the listed checks and explain the request/data/security flow in plain English.
```

## First Codex Planning Prompt

Use this before the first implementation command in the new monorepo:

```txt
Read AGENTS.md, knowledge/architecture.md, knowledge/working-rules.md,
knowledge/bootstrap/new-bigcommerce-app.md, and apps/duplicator/docs/rebuild/before-rebuild.md.

Then read apps/duplicator/docs/rebuild/index.md,
apps/duplicator/docs/rebuild/target-architecture-contract.md,
apps/duplicator/docs/rebuild/bigcommerce-standards-checklist.md,
apps/duplicator/docs/rebuild/day-one-readiness.md,
apps/duplicator/docs/rebuild/standards-evidence-schema.md,
apps/duplicator/docs/rebuild/webhook-lifecycle.md,
apps/duplicator/docs/rebuild/marketplace-submission-runbook.md, and
apps/duplicator/docs/rebuild/build-notes/index.md.

We are using pnpm workspaces with Turborepo.
We are using Drizzle, generated SQL migrations, Cloudflare Workers, Hyperdrive, Railway Postgres
initially, later Neon Postgres, and R2.

Do not write code yet.

Audit the rebuild plan and propose the initial Turborepo scaffold: apps, packages, root scripts,
turbo tasks, explicit build/migrate separation, config files, package naming, validation rules,
standards evidence generation, day-one readiness templates, webhook manifest handling, copied
knowledge/docs, and the exact files you would create first.
```

## First Codex Implementation Prompt

Use this only after the planning prompt has been reviewed:

```txt
Use apps/duplicator/docs/rebuild/before-rebuild.md and
apps/duplicator/docs/rebuild/build-notes/00-decisions-and-repo-foundation.md as the implementation
brief.

Set up the root pnpm + Turborepo monorepo foundation only.

Before editing, list the files you expect to touch and why.
Implement only this phase.
After editing, run pnpm install if needed, then run pnpm typecheck and pnpm build if available.
Explain the repo structure, turbo task graph, copied docs, and why each app/package exists.
```
