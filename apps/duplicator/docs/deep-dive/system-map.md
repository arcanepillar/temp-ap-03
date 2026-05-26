# System Map

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `src/client/main.tsx`, `src/client/App.tsx`, `src/client/features/**`, `context/**`, `src/server/routes/**`, `lib/**`

## Runtime Layers

| Layer | Purpose | Main files |
| --- | --- | --- |
| Root shell | Global HTML, providers, toaster | `src/client/main.tsx` |
| Embedded session layer | Read `context` from URL, initialize BC SDK, preserve context in links | `context/session.tsx` |
| App shell layer | Shared plan and active channel state across routes | `context/app-shell.tsx` |
| Entry gating | Redirect obvious standalone HTML launches to `/launch-required` | the Hono HTML gate |
| Feature routes | Route-based UI surfaces for each workflow | `src/client/App.tsx`, `src/client/features/**` |
| Client data hooks | SWR wrappers and local interaction helpers | `hooks/**` |
| API routes | Authenticated server boundary for all BC/DB writes | `src/server/routes/**` |
| Service layer | Normalize BC payloads, implement duplication and billing logic | `lib/services/**` |
| Persistence | Store install, plan, billing, logs, restore points | `lib/db.ts`, `prisma/schema.prisma` |

## Mental Model

The app is built around one rule: the browser can describe intent, but only the server can decide
what is allowed and perform BigCommerce writes.

That leads to four distinct classes of state:

1. URL and iframe context:
   determines store context and current route
2. DB and BigCommerce truth:
   store install, plan, billing, snapshots, channels
3. SWR-backed client cache:
   plan, billing status, channels, snapshots, history
4. Local draft state:
   editor-only staging and drag/drop state before publish

## Current Route Model

- `/`: feature-home grid
- `/duplicate`: one source to one destination full-copy flow
- `/editor`: Pro draft editor for selective copy
- `/rearrange`: Pro draft editor seeded from the destination page itself
- `/multipage`: Plus one-to-many copy flow
- `/compare`: snapshot diff plus optional copy
- `/layouts`: JSON export/import
- `/history`: duplication log page
- `/restore`: restore-point page
- `/billing`: dedicated billing page

All feature routes render inside `src/client/features/layout.tsx`, which provides `AppHeader` and
`AppNav`.

## Ownership Boundaries

### Client Owns

- preserving `context` in internal links
- selected channel in the current UI session
- route navigation
- local form state
- editor draft state before publish
- optimistic interaction state like loading spinners and progress lists

### Server Owns

- JWT cookie verification
- store/user authorization
- BC access-token usage
- plan and billing enforcement
- channel allowlist enforcement
- destination page creation
- publish, restore, import, and billing side effects
- durable logs and restore points

### BigCommerce Owns

- the install callback payload
- signed app-load payload
- content/page APIs
- hosted checkout UI
- subscription lifecycle source of truth

## Why The Shell Is Split

### `SessionProvider`

Needed because `useSearchParams()` is client-only and the BigCommerce SDK must initialize after
mount. Its job is narrow: expose `context` and a `withContext()` helper for internal links.

### `AppShellProvider`

Separates cross-route app state from URL parsing. It owns:

- `plan` via `usePlan()`
- current `channelId`

That lets the header/nav behave consistently across feature routes without every page doing its
own `usePlan()` + query-param bootstrap.

## Why the Hono HTML gate Exists But Does Not Secure The App

the Hono HTML gate only guards HTML entry points. It checks whether the request looks embedded and whether
the cookie looks non-expired. That is useful for UX, but it is intentionally optimistic.

Real authorization happens later in `getSession(request)` inside each API route.

## Build-Again Checklist

If you were recreating the same shape manually, keep this order:

1. Root layout and providers
2. Embedded session helper
3. the Hono HTML gate HTML gating
4. Auth/session route handlers
5. BC content service wrappers
6. Full-copy API route
7. Shared shell and feature routing
8. Draft editor and billing flows

The detailed order is in [manual-rebuild.md](./manual-rebuild.md).
