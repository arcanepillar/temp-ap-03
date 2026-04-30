# Data And State

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `prisma/schema.prisma`, `context/**`, `hooks/**`, `lib/db.ts`, `lib/auth.ts`

## Source-Of-Truth Matrix

| Concern | Source of truth | Client representation |
| --- | --- | --- |
| embedded store context | URL `context` query param + signed cookie | `SessionProvider` |
| authenticated store/user access | `StoreUser` + signed JWT cookie | none |
| BC access token | `Store.accessToken` (encrypted) | never exposed |
| plan entitlements | `Plan` row | `usePlan()` |
| billing state | `Plan` + `BillingChange` + live BC subscription state | `useBillingStatus()` / `useBillingState()` |
| duplication history | `DuplicationLog` | `useDuplicationHistory()` |
| restore history | `RestorePoint` | `useRestorePoints()` |
| page content snapshot | BigCommerce content APIs | `usePageSnapshot()` |
| draft editor state | local React state | editor and rearrange components |

## Session State

### Cookie

- name: `bc_app_session`
- payload: signed JWT containing store context and user identity
- does not contain BC access token

### URL Context

- `context=store/<hash>` must survive internal navigation
- `SessionProvider.withContext()` exists purely to preserve that invariant

Why both cookie and URL matter:

- cookie authorizes APIs
- URL keeps embedded navigation stable and refresh-safe

## Database State

### `Store`

Owns:
- encrypted BC token
- scope
- admin id
- merchant account UUID
- uninstall marker

### `Plan`

Owns:
- tier and duplication count
- channel entitlements
- billing status mirror
- subscription metadata used by the UI

### `BillingChange`

Owns:
- current or historical billing intent
- checkout URL/id
- scheduled effective date
- failure/abandon reasons

Important statuses:
- `pending_checkout`
- `pending_effective_date`
- `completed`
- `abandoned`
- `failed`

### `DuplicationLog`

Owns:
- append-only copy/restore/import audit trail

### `RestorePoint`

Owns:
- immutable pre-copy destination snapshot

## Client Cache State

### SWR-backed

- `usePlan()`
- `useBillingStatus()`
- `useChannels()`
- `useEntities()`
- `usePageSnapshot()`
- `useDuplicationHistory()`
- `useRestorePoints()`
- `useTemplateRegions()`

Why SWR fits here:

- most of this state is server-owned and read-heavy
- revalidation after writes is simpler than trying to manually synchronize every surface

## Local Interaction State

### Draft Editor

Local only until save:

- destination draft regions
- selected source items
- drag overlay state
- layout column widths/counts
- widget preview modal state

Why local:

- the merchant needs to experiment before committing a full publish payload

### Billing UI

Local only until action:

- selected channels in the drawer/page
- pending action name for button spinners
- temporary target tier choice

The server still owns whether the action is valid.

## Derived State

Common examples:

- `pendingCheckoutUrl` derived from billing payload
- `scheduledChangeNeedsCheckout` derived from `pending_effective_date` plus wall-clock time
- `currentChannelIds` derived from `activatedChannelIds`, available channels, and `channelCount`
- `pageSelected` derived from template/entity requirements

Guideline:

derived state is kept close to the UI that uses it unless several billing surfaces need the same
computation, in which case it moves into a shared hook like `useBillingState()`.

## State Refresh Rules

After successful duplication:
- revalidate `/api/plan`
- revalidate `/api/history`
- revalidate destination snapshot when needed

After billing mutations:
- revalidate `/api/plan`
- revalidate `/api/billing/status`

After restore:
- revalidate restore-point list

## Important Non-Obvious Rules

- `activatedChannelIds = []` on a paid plan means "no explicit allowlist saved yet", not "zero channels".
- free-plan channel enforcement uses `lockedChannelId`, not `activatedChannelIds`.
- restore points are written only for existing destinations and only if the payload is under the
  byte cap.
- page snapshots shown in the editor are not durable state until the merchant saves.
