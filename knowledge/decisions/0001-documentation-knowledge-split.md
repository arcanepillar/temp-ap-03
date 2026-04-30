# ADR 0001: Documentation Knowledge Split

- Status: `accepted`
- Date: `2026-04-15`
- Origin: `widgets` app (formerly `page-duplicate`)

## Context

The repo had lightweight AI-oriented docs, but durable product knowledge, reusable BigCommerce
knowledge, and transient task history were mixed together. That makes reuse harder when starting
the next app and causes `current-task.md` to drift into long-lived historical notes.

## Decision

Separate documentation into layers:

- Reusable BigCommerce patterns in a shared location (`docs/reusable/bigcommerce/` initially,
  later promoted to parent `knowledge/bigcommerce/`)
- Reusable platform and repo patterns (`knowledge/platform/`)
- App-specific behavior, product docs, and backlog inside each app
- Lightweight AI memory and current-task tracking in `docs/ai/progress/`

## Consequences

- Reusable BigCommerce guidance has a stable home outside any single app's product docs.
- App-specific features, security notes, and backlog stay local to each app.
- `docs/ai/progress/current-task.md` stays temporary; durable findings are promoted to stable docs.
- Superseded by ADR 0002 which elevated the reusable layer to a parent workspace `knowledge/` root.
