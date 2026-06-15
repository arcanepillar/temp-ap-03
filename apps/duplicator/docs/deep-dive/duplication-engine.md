# Duplication Engine

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-20`
- Canonical sources: `src/server/duplicator-workflow-routes.ts`, `lib/services/duplication.ts`, `lib/services/destination-draft.ts`, `types/duplication.ts`

## Purpose

This subsystem turns a source BigCommerce page snapshot plus merchant intent into a final publish
payload for a destination page. It is the core of the product.

Current product behavior is same-channel only. Historical cross-channel notes are preserved here
because that implementation can be reintroduced in this app or reused in another app later.

## Inputs

Primary server contract: `DuplicateRequest`

Important fields:

- `channelId`: source channel
- `sourceTemplate`
- `sourceEntityId`
- `destTemplate?`
- `destEntityId?`
- `destChannelId?` (historical legacy field; differing destination channels are currently rejected)
- `newPageData?`
- `mode`
- `finalRegions?`
- `selectedWidgets?`
- `mergeStrategy`
- `copySeo?`

## Output

The server always publishes a complete destination region tree. BigCommerce does not offer a safe
patch-oriented page-widgets API for this use case, so the app computes the whole final state first.

## Pipeline

1. Authenticate request and load plan
2. Enforce plan and channel rules
3. Create destination page if needed
4. Fetch source snapshot
5. Normalize and strip global regions
6. Assemble destination regions
7. Optionally merge with existing destination
8. Capture restore point for existing destinations
9. Publish final payload
10. Optionally copy SEO fields
11. Log and update plan state

## Normalization

Files:
- `lib/services/duplication.ts`

Why it exists:

- BC snapshot payloads are not shape-stable enough to trust everywhere
- some nodes can be missing explicit `type`
- layout and widget shapes need repair before editor code or publish logic touches them

Core helpers:

- `normalizeContentNode()`
- `normalizeRegions()`
- `filterGlobalRegions()`
- `countWidgets()`

## Global Region Rule

`--global` regions are excluded before editing, merge, restore capture, and publish planning.

Why:

- these regions are shared/global BC constructs and are intentionally outside the app's editable
  copy contract

Consequence:

- source snapshot shown in the UI is not the raw BC snapshot
- restore points also exclude global regions because they capture the app's editable destination state

## Payload Assembly Paths

### Full Copy

Source regions become destination regions directly unless merge mode changes them later.

### Selective Copy With `finalRegions`

`finalRegions` is the modern path used by the editor and rearrange flows. The client already sends
the final ordered destination state, so the server only normalizes it and publishes it.

### Legacy Selective Copy With `selectedWidgets`

The older path builds grouped regions server-side from item selections through
`buildSelectivePayload()`.

## Merge Strategies

### `overwrite`

- no destination snapshot merge
- publish exactly the final assembled regions

### `merge`

- append incoming children after current destination children for matching regions
- keep non-overlapping destination content
- add entirely new incoming regions

### `smart`

- identify incoming widget/layout UUIDs
- remove existing destination children with matching UUIDs
- append incoming children after the retained destination children
- preserve unmatched destination content

Why `smart` exists:

- plain append can duplicate what the merchant meant to replace
- full overwrite is too destructive for many layouts

## Draft Model

Files:
- `lib/services/destination-draft.ts`
- `hooks/use-drag-drop.ts`

The draft model is intentionally not the BC publish shape. It adds editing metadata:

- `draftId`
- `stagingId`
- `isNew`
- layout dropzone ids
- column width state in a 12-column grid

Why:

- editor interactions need stable client ids and source linkage
- publish payloads must stay clean and BC-compatible

## Plan Enforcement Inside The Engine

The duplicate route enforces:

- free duplication limit
- Starter cannot do selective copy
- free plan channel lock after first successful use
- paid plan activated-channel allowlist
- paid one-channel first-use lock when allowlist is still empty

The UI may hide disallowed actions, but the route is the final authority.

## Destination Rules

### Existing page

- must have a destination entity id unless template is a singleton
- can generate restore points
- can use merge strategies

### New page

- route creates the page first
- no restore point is written

### Cross-template

- supported
- especially important in editor and multi-page flows

### Cross-channel

- previously supported through `destChannelId`
- current production behavior rejects cross-channel requests and publishes only to `channelId`
- if reintroduced, destination-channel entitlement checks must remain explicit on both source and
  destination writes

## Restore Capture

Before writing to an existing destination page, the route:

1. re-fetches the destination snapshot
2. filters global regions
3. serializes regions to JSON
4. writes a `RestorePoint` only if payload size is below `RESTORE_POINT_MAX_BYTES`

Why best-effort:

- restore is a safety feature, but a failure to snapshot must not block the merchant's copy

## SEO Copy

Only applies when:

- `copySeo = true`
- source and destination both have entity ids
- source template is `pages/page`

Why best-effort:

- widget publish is the primary operation
- SEO patch failure should not roll back a successful content publish

## Logging

Success path:
- `logDuplication(... status: 'success')`

Failure path:
- best-effort failure log with `status: 'failed'`
- logging failure must never hide the original error

## Extension Points

If you add another workflow, prefer reusing the duplicate route when:

- the final operation is still "publish a final region tree to a destination page"
- the server should keep the same plan/channel/logging semantics

Add a separate route only when the business action is materially different, such as billing or
non-page content sync.
