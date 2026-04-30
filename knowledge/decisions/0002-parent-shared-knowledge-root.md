# ADR 0002: Parent-Level Shared Knowledge Root For BigCommerce Apps

- Status: `accepted`
- Date: `2026-04-19`
- Implemented: `2026-04-23`
- Origin: `widgets` app

## Context

App-local reusable docs (`docs/reusable/**`) duplicated shared knowledge inside one app rather
than making it available to all sibling apps. The next goal was to let AI tools consume stable
shared knowledge across multiple BigCommerce apps without repeating auth, billing, embed,
security, and testing instructions in every repo.

## Decision

Adopt a parent-level `knowledge/` root for stable cross-app guidance, while keeping app-specific
behavior inside each app.

Workspace shape:

```text
BigCommerce/
  AGENTS.md
  CLAUDE.md
  knowledge/
    index.md
    bigcommerce/         ← BC lifecycle, auth, billing, embed, widgets API, env
    platform/            ← Next.js, Prisma, testing strategy
    bootstrap/           ← new-app playbook
    decisions/           ← this file and ADR 0001
  widgets/
  page-duplicate/
  billing-server/
```

## Layering Rules

- `knowledge/` owns reusable reasoning, lifecycle rules, architecture defaults, security and
  billing patterns, and bootstrap instructions.
- Each app owns runtime code, local env, product docs, deep-dive docs, and tests.
- Parent `CLAUDE.md`/`AGENTS.md` define reading order for shared knowledge.
- App-local `CLAUDE.md`/`AGENTS.md` add app-specific constraints and link back to `../knowledge/`.

## Consequences

- New sibling apps start from a stable parent-level knowledge base instead of a copied snapshot.
- AI tools rely on ancestor instruction files plus explicit relative doc references.
- App-local `docs/reusable/**` directories are removed once their content is promoted to `knowledge/`.
- Shared knowledge is easier to review for drift because it has clear ownership boundaries.
