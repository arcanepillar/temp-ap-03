# BigCommerce Embed Security

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-05-24`
- Seed source: `apps/duplicator/lib/security.ts`, `apps/duplicator/proxy.ts`

## Summary

Treat iframe embedding and authenticated API access as separate concerns. `proxy.ts` or the
equivalent route-entry gate keeps HTML entry points embedded, while API routes do full session
verification.

## Rules And Invariants

- Use `proxy.ts`, not `middleware.ts`, in the default Next.js stack.
- HTML entry protection should guard only HTML `GET` requests.
- Expiry checks in `proxy.ts` are lightweight only; full signature verification happens in the
  authenticated session path.
- Session cookies for embedded apps should be `httpOnly`, `sameSite: none`, `partitioned`, and
  secure when the callback origin is HTTPS.
- Embedded-request heuristics should allow iframe requests and BigCommerce admin referers.
- CSRF-sensitive routes should trust only the configured app origin.
- Fixed-height embedded shells should not rely on page/body scroll. Route pages that can exceed the
  iframe height must fill the shell with `min-h-0 flex-1` and put their long content in an internal
  `overflow-y-auto` region.

## Default Flow

### HTML Entry Protection

1. request hits `proxy.ts`
2. non-HTML or non-GET traffic passes through untouched
3. missing, expired, or non-embedded requests redirect to a launch-required screen

### API Protection

1. route handler resolves authenticated app session
2. JWT signature is verified
3. user-store membership is checked in the database
4. only then is the BigCommerce token loaded

## Risks

- callback origin affects both cookie security and trusted-origin checks
- entry-point gating is not a substitute for server-side auth
- origin checks protect app-origin trust, not tenant authorization

## Related Docs

- [auth-session.md](./auth-session.md)
- [env-and-secrets.md](./env-and-secrets.md)
