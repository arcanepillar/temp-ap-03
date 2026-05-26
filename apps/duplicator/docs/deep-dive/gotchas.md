# Gotchas

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `app/**`, `context/**`, `hooks/**`, `lib/**`, `docs/apps/page-duplicator/**`

## `PageDuplicator` Is Not The Current Entry Route

`src/client/components/page-duplicator/page-duplicator.tsx` still exists, but `/` now renders
`FeatureHome`, and feature routes render through `src/client/features/layout.tsx`.

Do not assume that file is the active top-level composition.

## `context` Query Param Is Operational, Not Cosmetic

The app uses `SessionProvider.withContext()` because BC embedded navigation depends on preserving
the store context in internal links.

If a new route drops `context`, refresh and deep-link behavior can break in ways that look random.

## the Hono HTML gate Does Not Secure APIs

It only protects HTML entry points. Always reason about authorization in `getSession()`.

## Error Shapes Are Not Fully Uniform

`errorResponse()` returns `{ message }`, but some routes also return custom `{ error }` payloads.

Consequence:
- some client hooks show precise error messages
- others can fall back to generic text if they only look for `error`

If you standardize this later, update both routes and hooks together.

## Free Plan Is Not Hardcoded To Channel 1

Current server behavior is:
- free plan can use the first successful channel
- future requests lock to that channel via `lockedChannelId`

Older docs and assumptions may still say "channel 1 only".

## Empty `activatedChannelIds` Does Not Mean Zero Channels

On paid plans, `activatedChannelIds = []` means the merchant has not saved an explicit allowlist yet.

That is why some server logic falls back to `channelCount` or first-use locking.

## Restore Points Are Limited And Conditional

They are only created when:

- destination already exists
- snapshot capture succeeds
- serialized payload is under `RESTORE_POINT_MAX_BYTES`

Do not assume every copy creates a restorable snapshot.

## Global Regions Never Enter The Editor Contract

They are filtered out before editing, merge, restore capture, export, and publish planning.

If something appears to be "missing," check whether it was a `--global` region.

## Singleton Templates Have No Entity ID

`pages/home` and `pages/contact-us` are addressed by template alone.

That affects:
- selector logic
- duplicate route validation
- multi-page destination exclusions

## Cross-Region Drag Has Limits

Current behavior supports cross-region moves for staged draft items, but not cross-region moves
into layout dropzones.

That is a known limitation, not a random drag bug.

## Blog Entities Use A Different BC API Version

Blog post listing goes through BC v2 while most other entity APIs are v3.

If blog-specific behavior drifts, check the versioned service wrapper first.

## `AUTH_CALLBACK` Has Security Side Effects

It affects:
- cookie `secure` behavior
- trusted-origin checks
- app origin derivation for redirects

Treat it as more than just an OAuth callback URL.

## Inline Widget Preview Flag Was Build-Time

Historical note: the removed preview spike used
`NEXT_PUBLIC_ENABLE_INLINE_WIDGET_PREVIEW`, which was bundled client-side.

Changing it required a dev-server restart; it was never a dynamic runtime toggle.

## Pending Billing Dates Are Intentionally Collapsed In UI Helpers

`useBillingState()` surfaces a single pending-effective-date concept from either:

- `billing.pendingChange.effectiveAt`
- or `billing.cancelScheduledAt`

That is convenient for the UI, but it means you should inspect raw billing data when debugging
which lifecycle is actually pending.
