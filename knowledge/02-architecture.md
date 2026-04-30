# Workspace Architecture

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`

## Parent Workspace Model

Recommended shape:

```text
bigcommerce-apps/
  AGENTS.md
  CLAUDE.md
  knowledge/
  packages/
  app-one/
  app-two/
```

The parent folder is the coordination layer. Apps remain independently deployable and keep their
own runtime code, env files, and app-specific docs.

## Boundaries

### `knowledge/`

Owns:

- reusable reasoning
- lifecycle rules
- architecture defaults
- security and billing patterns
- bootstrap instructions

### `packages/`

Owns:

- shared code only after patterns stabilize

### `app-name/`

Owns:

- runtime code
- local env/example files
- product docs
- deep-dive docs
- tests

## Per-App Recommended Shape

```text
app-name/
  AGENTS.md
  CLAUDE.md
  app/
  context/
  hooks/
  lib/
  prisma/
  types/
  __tests__/
  docs/
    apps/app-name/
    ai/
```

## Deployment Model

- each app deploys independently
- each app can share the same knowledge base without sharing runtime deployment
- shared code packages are optional, not required for the workspace to work

## Shared Memory Model

- shared knowledge is text-first and repo-readable
- app-local docs can add detail, constraints, and deep implementation explanation
- root instruction files enforce reading order so future agents do not need long repeated prompts

## When To Extract Code

Extract a module into `packages/` only when:

- at least two apps need the same code shape
- the boundaries are stable
- configuration points are clear
- the package reduces real duplication rather than hiding app-specific logic
