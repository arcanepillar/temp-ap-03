# Workspace Decision Log

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`

## Purpose

Record durable workspace-wide architectural decisions here. Use this when a shared default changes
for every app or when a new cross-app pattern is introduced.

## Current Decisions

1. Shared durable memory lives in `knowledge/`.
2. Reusable code, if extracted later, belongs in `packages/`, not `knowledge/`.
3. Shared platform docs define defaults; app-local docs may add stricter constraints but should not
   silently contradict them.
4. The current seed source for shared knowledge is the `page-duplicate` app; `widgets` has since
   contributed the Widgets API patterns and env var updates.
5. App-local `docs/reusable/**` directories are removed once their content is promoted to `knowledge/`.
   The `widgets` app completed this migration on 2026-04-23.

## ADRs

- [0001-documentation-knowledge-split.md](./0001-documentation-knowledge-split.md)
- [0002-parent-shared-knowledge-root.md](./0002-parent-shared-knowledge-root.md)
