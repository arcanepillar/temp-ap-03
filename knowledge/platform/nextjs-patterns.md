# Next.js Patterns

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `page-duplicate/app/**`, `page-duplicate/proxy.ts`, `page-duplicate/AGENTS.md`

## Summary

The default stack in this workspace is Next.js App Router. Use the repo's current framework
version docs before making framework-level changes, because framework assumptions drift quickly.

## Rules And Invariants

- read the relevant guide under `node_modules/next/dist/docs/` before framework-level changes
- use App Router route handlers in `app/api/**`
- use `proxy.ts`, not `middleware.ts`, for embedded entry gating in the default stack
- keep server-only logic in `lib/**` and route handlers
- keep client interaction in `app/components/**`, `context/**`, and `hooks/**`
- treat embedded entry protection and authenticated API authorization as separate layers

## Structure Defaults

- `app/layout.tsx`: root shell and providers
- `app/page.tsx`: current root route
- `app/(features)/**`: route-based feature grouping when the app grows beyond one screen
- `context/**`: shared client context providers
- `hooks/**`: SWR wrappers and client interaction helpers
- `lib/**`: services, security, DB helpers, and shared utilities

## Documentation Conventions

- add concise TSDoc for exported services, hooks, utilities, and complex components
- reserve inline comments for non-obvious boundaries, invariants, side effects, or workarounds
- do not narrate line-by-line mechanics; comment the intent and the non-obvious constraint

## Risks

- old Next.js assumptions about middleware, data fetching, or rendering can be wrong
- mixing embedded-app constraints with generic web-app assumptions can break iframe behavior

## Related Docs

- [prisma-patterns.md](./prisma-patterns.md)
- [testing-strategy.md](./testing-strategy.md)
