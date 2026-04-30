# ADR 0003: Migration to pnpm Monorepo

- Status: `accepted`
- Date: `2026-04-29`
- Implemented: `2026-04-29`

## Context

Apps (`duplicator`, `widgets`) and tools (`billing-server`) previously lived in separate sibling
directories under a parent workspace folder (`BigCommerce/`). The website and CMS existed
independently. The parent folder was not a pnpm workspace; apps managed their own `node_modules`
and packages were not shareable without manual symlinking.

The following problems motivated the change:

1. `packages/content-client` and `packages/ui` could not be consumed by `apps/website` as
   workspace dependencies — there was no workspace protocol.
2. Running cross-app commands (lint all, build all) required manual scripting outside any tooling.
3. The `knowledge/` directory had its own `CLAUDE.md` and `AGENTS.md` as the root instruction
   files, but these lived one level below the workspace root, making them invisible to Claude Code
   when working in apps that were at the same level as `knowledge/`.
4. App-local docs referenced `../knowledge/` (one level up) but in the new structure apps are
   under `apps/[name]/`, making the correct path `../../knowledge/`.
5. App docs referenced old paths like `../apps/page-duplicator/` (the old standalone repo name)
   which do not exist in the monorepo.

## Decision

Adopt a pnpm workspace monorepo at `arcane-and-pillar/` with this structure:

```
arcane-and-pillar/
  CLAUDE.md           ← root agent entry (new)
  AGENTS.md           ← root agent entry (new)
  pnpm-workspace.yaml
  package.json
  apps/
    cms/
    website/
    duplicator/
    widgets/
    billing-server/
  packages/
    content-client/   @arcane/content-client
    ui/               @arcane/ui
  knowledge/          shared internal memory (no CLAUDE.md/AGENTS.md inside)
  content/            public-facing changelogs, docs, guides
```

## Key Changes From Prior Structure

| Before                              | After                                    |
| ----------------------------------- | ---------------------------------------- |
| Apps at workspace root level        | Apps under `apps/[name]/`               |
| `../knowledge/` from app            | `../../knowledge/` from app             |
| `knowledge/CLAUDE.md` as root entry | `CLAUDE.md` at repo root               |
| No pnpm workspace                   | pnpm workspace with `apps/*`, `packages/*` |
| `../apps/page-duplicator/` docs     | `./docs/` inside each app               |
| `content/` empty                    | `content/` for public changelogs/docs   |

## Consequences

- All app `CLAUDE.md`/`AGENTS.md` files must use `../../knowledge/` for shared knowledge paths.
- App-specific product docs must live inside the app at `apps/[app]/docs/` (not cross-linked).
- `knowledge/CLAUDE.md` and `knowledge/AGENTS.md` are superseded by the root `CLAUDE.md`/`AGENTS.md`
  and now redirect to them.
- Workspace packages (`@arcane/content-client`, `@arcane/ui`) are consumable via `workspace:*`.
- The root `package.json` provides monorepo-wide scripts for common operations.
- New apps start inside `apps/` and follow the monorepo bootstrap pattern.
