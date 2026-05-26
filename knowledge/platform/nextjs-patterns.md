# Next.js Patterns

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`
- Seed source: `apps/duplicator/app/**`, `apps/duplicator/proxy.ts`, `apps/duplicator/AGENTS.md`

## Summary

The default stack in this workspace is Next.js App Router. Use the official Next.js docs
(https://nextjs.org/docs) before making framework-level changes — framework assumptions drift
quickly between major versions.

## Rules And Invariants

- Use App Router route handlers in `app/api/**`.
- For embedded entry gating use `proxy.ts`, not `middleware.ts` — see [working-rules.md](../working-rules.md) for the canonical rule and rationale.
- Keep server-only logic in `lib/**` and route handlers.
- Keep client interaction in `app/components/**`, `context/**`, and `hooks/**`.
- Treat embedded entry protection and authenticated API authorization as separate layers.

## Structure Defaults

- `app/layout.tsx`: root shell and providers
- `app/page.tsx`: current root route
- `app/(features)/**`: route-based feature grouping when the app grows beyond one screen
- `context/**`: shared client context providers
- `hooks/**`: SWR wrappers and client interaction helpers
- `lib/**`: services, security, DB helpers, and shared utilities

## Error Handling

Route handlers should funnel errors through one shared helper rather than scattering try/catch
with ad hoc status codes. A minimal pattern:

```ts
// lib/api-error.ts
export class AppError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// In a route handler:
try {
  // ... business logic
} catch (err) {
  if (err instanceof AppError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: 'internal error' }, { status: 500 });
}
```

## Documentation Conventions

- Add JSDoc/TSDoc to every exported function, hook, component, service, and utility explaining
  what it does and why it exists (constraints, platform quirks, design decisions).
- Inside function bodies, comment any logic that would surprise a reader — non-obvious
  invariants, side effects, workarounds, or subtle control flow.
- Skip comments only when the name and types make intent fully self-explanatory.
- Comment intent and the why — not line-by-line mechanics. Do not remove this rule.

## Risks

- Old Next.js assumptions about middleware, data fetching, or rendering can be wrong — check the
  current docs for the installed version before relying on memory.
- Mixing embedded-app constraints with generic web-app assumptions can break iframe behavior.

## Related Docs

- [../working-rules.md](../working-rules.md)
- [prisma-patterns.md](./prisma-patterns.md)
- [testing-strategy.md](./testing-strategy.md)
