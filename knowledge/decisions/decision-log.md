# Workspace Decision Log

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`

## Purpose

Record durable workspace-wide architectural decisions here. Use this when a shared default changes
for every app or when a new cross-app pattern is introduced.

## Current Decisions

1. Shared durable memory lives in `knowledge/`.
2. Reusable code belongs in `packages/` — extract only when two apps share the same stable interface.
3. Shared platform docs define defaults; app-local docs may add stricter constraints but must not
   silently contradict them.
4. The current seed source for shared knowledge is the `page-duplicate` app (now `duplicator`);
   `widgets` has since contributed the Widgets API patterns and env var updates.
5. App-local `docs/reusable/**` directories are removed once their content is promoted to `knowledge/`.
   The `widgets` app completed this migration on 2026-04-23.
6. All apps now live under `apps/[name]/` in the pnpm monorepo. Knowledge paths from apps are
   `../../knowledge/`. App product docs live in `apps/[app]/docs/` (not cross-linked).
7. Root-level `CLAUDE.md` and `AGENTS.md` are the master agent entry points. `knowledge/` does
   not contain its own CLAUDE.md/AGENTS.md as primary instruction files.

## ADRs

- [0001-documentation-knowledge-split.md](./0001-documentation-knowledge-split.md)
- [0002-parent-shared-knowledge-root.md](./0002-parent-shared-knowledge-root.md)
- [0003-monorepo-migration.md](./0003-monorepo-migration.md)
- [0004-platform-api.md](./0004-platform-api.md)
- [0005-cms-revalidation.md](./0005-cms-revalidation.md)
- [0006-notifications.md](./0006-notifications.md)
- [0007-hono-vite-embedded-apps.md](./0007-hono-vite-embedded-apps.md)
