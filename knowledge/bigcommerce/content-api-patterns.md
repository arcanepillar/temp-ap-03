# BigCommerce Content API Patterns

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-05-28`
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

---

## Page Builder Deep-Link

Use this URL format when linking to Page Builder from any app:

```
https://store-{storeHash}.mybigcommerce.com/manage/page-builder?channelId={channelId}&redirectIframeUrl={pageSlug}/
```

- `channelId` is required — without it BC defaults to channel 1 regardless of context
- `redirectIframeUrl` is the storefront URL slug for the page (trailing slash required)
- The old format `/manage/page-builder/{templateFile}` does not work

### template_file → redirectIframeUrl mapping

| BC template_file | redirectIframeUrl |
|---|---|
| `pages/home` | `/` |
| `pages/product` | `products/` |
| `pages/category` | `categories/` |
| `pages/brand` | `brands/` |
| `pages/blog-post` | `blog/` |
| `pages/cart` | `cart/` |
| `pages/search` | `search/` |
| `pages/page` | `{page-url-slug}/` |
| custom | strip `pages/` prefix, append `/` |

### Widgets and Page Builder visibility

`POST /content/placements` with `status: 'active'` publishes the widget to the live storefront
immediately — no merchant action in Page Builder required. `status: 'inactive'` creates the
placement but keeps it hidden everywhere until activated. Valid values: `'active'` | `'inactive'`.

---

## Related Docs

- [auth-session.md](./auth-session.md)
- [widgets-api.md](./widgets-api.md)
- [../platform/nextjs-patterns.md](../platform/nextjs-patterns.md)
