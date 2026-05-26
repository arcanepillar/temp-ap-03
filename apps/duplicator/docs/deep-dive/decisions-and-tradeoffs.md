# Decisions And Tradeoffs

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `app/**`, `context/**`, `lib/**`, `docs/adr/**`

## Route-Based Feature App Instead Of One Screen

Decision:
- use feature routes under `src/client/features/` plus a feature-home landing route

Why:
- the app stopped being just one duplication form
- history, restore, compare, layouts, and billing each deserve their own surface

Tradeoff:
- more route wiring and cross-route state management
- much clearer composition and lower per-page complexity

## the Hono HTML gate As UX Gate, Not Security Boundary

Decision:
- keep a lightweight HTML-entry check in the Hono HTML gate
- do strict auth only in APIs

Why:
- you want fast redirect behavior for obviously bad launches
- you do not want to trust that path for security

Tradeoff:
- two layers to understand
- but each layer stays conceptually clean

## Signed App Cookie Instead Of Client-Held BC Token

Decision:
- browser stores only app JWT context; BC token stays in DB

Why:
- limits blast radius of a stolen cookie
- keeps BC API access server-only

Tradeoff:
- every API call requires DB access for token lookup
- worth it for security and tenancy control

## Thin BC Service Wrappers

Decision:
- route handlers orchestrate, services call BC APIs

Why:
- reusable normalization and BC endpoint knowledge belongs outside route handlers

Tradeoff:
- more files
- easier testing and lower route complexity

## Full Publish Instead Of Partial Patch

Decision:
- always publish a complete final destination region tree

Why:
- BC page-widgets flows are safer when the app owns the whole final payload
- patch semantics would be harder to reason about with merge, reorder, and restore

Tradeoff:
- more payload assembly work
- far simpler correctness model

## Separate Draft Model From BC Content Model

Decision:
- editor uses `DraftRegion`, `DraftLayout`, `DraftWidget`

Why:
- drag/drop, duplicate, and source-link tracking need metadata BC payloads do not have

Tradeoff:
- conversion layer to and from publishable content
- much cleaner editor logic

## Durable `BillingChange` Rows

Decision:
- persist billing intent and status in DB

Why:
- hosted checkout leaves the app
- webhooks and returns are asynchronous
- scheduled changes outlive a single browser session

Tradeoff:
- more DB state to manage
- much safer recovery and reconciliation behavior

## Retain Plan State On Uninstall

Decision:
- revoke install access instead of deleting store state

Why:
- preserve free-plan quota history
- preserve billing intent and reconciliation context

Tradeoff:
- reinstall logic must tolerate partially revoked stores
- docs and code comments must be explicit so old assumptions do not leak back in

## Best-Effort Telemetry

Decision:
- never let logging or restore capture failure block the primary merchant action

Why:
- copy/restore success is more important than perfect telemetry

Tradeoff:
- diagnostics can be incomplete in edge failures
- primary workflow remains resilient

## Shallow Compare View

Decision:
- compare page uses region presence and widget counts, not a full structural diff

Why:
- fast to compute
- easy to explain in the UI

Tradeoff:
- not every content difference is visible
- sufficient for current merchant decision support
