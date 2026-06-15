# Page Duplicator Deep Dive

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `app/**`, `context/**`, `hooks/**`, `lib/**`, `prisma/schema.prisma`

## Purpose

These docs explain how the current app works at code level so you can reason about it the way you
would if you had built it manually. Use this section after the higher-level product docs when you
need implementation detail, module ownership, request paths, or rebuild order.

## Reading Order

1. [system-map.md](./system-map.md): runtime layers, ownership boundaries, and top-level file map
2. [request-flows.md](./request-flows.md): what happens on install, load, duplicate, restore, and billing requests
3. [component-tree.md](./component-tree.md): route tree, shell composition, and UI state ownership
4. [data-and-state.md](./data-and-state.md): source-of-truth map for DB, cookie, SWR, and local draft state
5. [duplication-engine.md](./duplication-engine.md): the actual duplication pipeline and edge cases
6. [billing-lifecycle.md](./billing-lifecycle.md): Unified Billing state, routes, and reconciliation
7. [module-walkthrough.md](./module-walkthrough.md): why the major modules exist and how they fit together
8. [manual-rebuild.md](./manual-rebuild.md): suggested order for rebuilding the app from scratch
9. [decisions-and-tradeoffs.md](./decisions-and-tradeoffs.md): why this design was chosen
10. [gotchas.md](./gotchas.md): the details most likely to surprise you while editing
11. [diagrams.md](./diagrams.md): Mermaid diagrams for relationships and sequences

For a full separate-repository rebuild, use the newer [rebuild docs](../rebuild/index.md). The
deep-dive files explain current implementation details; the rebuild section explains extraction,
cookieless auth, per-page contracts, billing setup, Platform API, notifications, operations, and
recommended updates.

## How To Use This Section

- Start with the flow docs when debugging behavior.
- Start with the rebuild doc when planning a new app or large refactor.
- Treat these docs as explanations of the current implementation, not an excuse to bypass the
  source files. Code remains the final source of truth.
- If behavior changes in code, update the canonical app docs first, then update the deep-dive
  docs if the explanation or mental model changed.

## Boundaries

- Cross-app patterns belong in `../../../../knowledge/`.
- Feature rules, route inventory, and current behavior belong in `../` (the parent app docs folder).
- This deep-dive section exists to explain the current codebase, not to define reusable platform
  defaults for future apps.
