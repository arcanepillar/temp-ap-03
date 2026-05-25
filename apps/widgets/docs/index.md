# Widget Templates App — Docs Index

Knowledge lives in two layers:

1. **`../../../knowledge/`** — shared BigCommerce and platform patterns (read first)
2. **This folder** — app-specific product docs

## App Docs

- [overview.md](./overview.md) — feature areas, plan tiers, key source files, Prisma models
- [features.md](./features.md) — plan-based feature breakdown and entitlement matrix
- [workflows.md](./workflows.md) — key user journeys: template enable/disable, placements, merchant templates, billing
- [data-model.md](./data-model.md) — Prisma model reference for all widget-specific models
- [domain-rules.md](./domain-rules.md) — plan enforcement, template/placement/channel invariants
- [api-surface.md](./api-surface.md) — full route inventory
- [security.md](./security.md) — auth guards, embed security, plan enforcement boundaries
- [known-gaps.md](./known-gaps.md) — product limitations, coverage gaps, deferred work
- [backlog.md](./backlog.md) — actionable open work

## Task State

- [progress/current-task.md](./progress/current-task.md) — current or last completed task

## Shared Knowledge (parent)

- [../../../knowledge/index.md](../../../knowledge/index.md) — full index of shared docs

## Maintenance Rules

- Code is the source of truth; docs summarize decisions and invariants.
- Update app docs when product behavior or app-specific enforcement changes.
- Update `../../../knowledge/` when a reusable cross-app pattern changes.
- `current-task.md` is temporary; durable knowledge belongs in the stable docs above.
- When a task finishes, promote any durable findings into the appropriate doc.
