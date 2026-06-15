# Working Rules

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-13`

## Non-Negotiable Rules

- Reuse documented patterns before inventing new ones.
- Do not expose BigCommerce access tokens to the client.
- Do not bypass authenticated server routes for BigCommerce writes.
- Do not use `middleware.ts` for embedded entry gating in Next.js apps; use `proxy.ts`.
- In Hono/Vite apps, keep embedded HTML entry gating in the Hono server.
- Keep billing, auth, webhook, and entitlement checks server-side.
- Update shared docs when reusable behavior changes.
- Update app-local docs when app-specific behavior changes.
- Keep backward-compatibility notes explicit when behavior changes in a way that can surprise future work.

## Decision Rules

- Prefer one canonical doc per rule and link to it from adjacent docs instead of duplicating the rule.
- If an app must deviate from a shared pattern, record the deviation explicitly in the app docs.
- If the shared default itself changes, update the shared docs and the decision log.

## Reuse-First Rule

Before writing new code or docs:

1. check whether the pattern already exists in `knowledge/`
2. check whether it already exists in another app's implementation
3. only then add a new pattern

## Documentation Rules

- `knowledge/` is durable memory, not a changelog.
- App-local deep-dive docs explain an implementation; they do not automatically become workspace defaults.
- Temporary task tracking should not be stored in `knowledge/`.

## Code-Generation Rules

- prefer typed helper APIs over ad hoc request parsing spread across components
- keep route handlers thin
- keep service logic reusable
- preserve clear ownership boundaries between client state, server enforcement, and third-party APIs
