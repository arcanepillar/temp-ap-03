# BigCommerce Content API Patterns

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `apps/duplicator/app/api/bc/*.ts`, `apps/duplicator/lib/services/bigcommerce-content.ts`

## Summary

Proxy BigCommerce content operations through authenticated server routes. The reusable pattern is:

route handler -> authenticated session -> service helper -> normalized error response

## Rules And Invariants

- never expose the BigCommerce access token to the client
- client code should talk only to local app routes
- route handlers should authenticate before any BC API call
- shared BC API logic belongs in service helpers, not inline in route handlers
- route errors should flow through one shared HTTP error helper

## Default Route Pattern

1. read and validate request parameters
2. resolve session with the app's authenticated session helper
3. call service helpers with `{ accessToken, storeHash }`
4. return normalized JSON or a shared error response

## Typical Building Blocks

- channels list
- entity lists for selectors
- page or content snapshot
- page creation
- widget preview

## App-Specific Layer

Heavy orchestration routes can sit on top of the generic pattern, but should stay outside the
generic BC service layer. Examples:

- duplication workflow
- compare/copy workflow
- restore workflow
- import/export

## Risks

- service helpers become hard to reuse if they depend on request-local concerns
- template/entity mismatches should be validated before BC writes

## Related Docs

- [auth-session.md](./auth-session.md)
- [../platform/nextjs-patterns.md](../platform/nextjs-patterns.md)
