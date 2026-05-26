# Component Tree

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `src/client/main.tsx`, `src/client/App.tsx`, `src/client/features/**`, `src/client/components/**`, `context/**`

## Route Tree

```text
src/client/main.tsx
└── SessionProvider
    └── AppShellProvider
        ├── src/client/App.tsx
        │   └── FeatureHome
        └── src/client/features/layout.tsx
            ├── AppHeader
            ├── AppNav
            └── feature page
                ├── /duplicate   -> DuplicateTab
                ├── /editor      -> WidgetEditorTab
                ├── /rearrange   -> RearrangeTab
                ├── /multipage   -> MultiPageTab
                ├── /compare     -> ComparePage
                ├── /layouts     -> LayoutsPage
                ├── /history     -> HistoryPage
                ├── /restore     -> RestorePage
                └── /billing     -> BillingPage
```

## Provider Responsibilities

| Provider | Owns | Why |
| --- | --- | --- |
| `SessionProvider` | `context`, `withContext()`, BC SDK init | all internal links must preserve embedded-store context |
| `AppShellProvider` | `plan`, active `channelId` | header and nav should not reload or re-bootstrap this on every route |

## Shared Shell Components

### `AppHeader`

Owns:
- product title / home link
- `PlanBadge`
- `ChannelSelector`
- quick links to history and billing

Depends on:
- `useAppShell()`
- `useSession()`

### `AppNav`

Owns:
- route navigation
- plan-based locked-item behavior

Important behavior:
- locked routes link to `/billing` instead of opening the feature

## Feature Surfaces

### `FeatureHome`

Owns:
- top-level feature card list
- billing redirect toast cleanup at `/`

### `DuplicateTab`

Owns:
- template/entity selection
- destination entity/new page state
- merge strategy
- optional `copySeo`
- call to `useDuplicate()`

### `WidgetEditorTab`

Owns:
- source selection
- destination selection
- destination draft regions
- drag/drop interactions
- selective save

Important split:
- source state and destination draft state are separate so the merchant can stage content before
  any write happens

### `RearrangeTab`

Owns:
- one-page selection
- destination draft seeded from that page itself
- save back to same page

### `MultiPageTab`

Owns:
- one source
- many destination ids
- per-destination progress state

### `ComparePage`

Owns:
- independent left and right selectors
- snapshot diff display
- optional one-click copy from left to right

### `LayoutsPage`

Owns:
- no shared mutable state between export and import
- just composes `ExportPanel` and `ImportPanel`

### `HistoryPage` and `RestorePage`

Own:
- read-only list state from SWR
- minimal local action state

## State Ownership Table

| State | Owner |
| --- | --- |
| store `context` | `SessionProvider` |
| selected channel | `AppShellProvider` |
| current plan | `usePlan()` in `AppShellProvider` |
| billing status | `useBillingStatus()` / `useBillingState()` |
| source snapshot | `usePageSnapshot()` or `SourcePanel` subtree |
| destination snapshot | `usePageSnapshot()` in the relevant feature |
| destination draft | local component state in editor/rearrange flows |
| in-flight drag item | `useDragDrop()` |
| duplication history | `useDuplicationHistory()` |
| restore-point list | `useRestorePoints()` |
| widget preview HTML (historical, feature removed) | `useWidgetPreview()` |

## Rebuild Notes

- Keep cross-route state in providers only if it is genuinely shared by the shell.
- Keep feature-specific selection and draft state local to the route component.
- Keep BC writes behind API routes even when the UI already holds enough information to make the
  request directly.
