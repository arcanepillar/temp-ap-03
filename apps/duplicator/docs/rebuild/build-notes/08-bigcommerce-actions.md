# 08. BigCommerce Action Layer

## Goal

Build shared BigCommerce client, content, and action APIs so product routes do not hand-write
transport, retries, normalization, or mutation safety.

## Why This Exists

Every app will call BigCommerce APIs. A shared action layer gives consistent request IDs, redacted
errors, retry policy, rate-limit handling, and safe mutation rules.

## Learn Before Coding

- BigCommerce REST/GraphQL auth headers.
- BigCommerce V3-first API posture and documented exceptions.
- Store-scoped access token handling.
- Rate-limit and retry behavior.
- Difference between low-level client, normalized content helpers, and product actions.

## Packages

```txt
packages/bigcommerce-client/
packages/bigcommerce-content/
packages/bigcommerce-actions/
packages/bigcommerce-test-kit/
```

## Action Groups

```txt
channels
entities
pages
regions
widgets
widget templates
page snapshots
page creation
restore-point capture helpers
publish region changes
billing actions
lifecycle repair actions
```

## Required Behavior

- Every BigCommerce call carries request ID.
- V3 APIs are preferred and any deprecated API exception is documented with owner and removal
  criteria.
- REST and GraphQL pagination are implemented for every list that can exceed one page.
- Errors are typed and redacted.
- Safe reads retry where appropriate.
- Writes retry only when explicitly idempotent or safe.
- Per-store limiter controls read/write pressure.
- Action logs include operation, store, channel, request ID, and result.
- Product/order/customer sync checklist items are explicitly not applicable unless the app declares
  those scopes.
- Large-store fixtures cover relevant pages, widgets, channels, templates, and regions.

## Acceptance Criteria

- Route handlers call action APIs, not raw `fetch`.
- Rate-limit fixtures are covered in tests.
- BigCommerce access token is only loaded server-side.
- Redaction tests cover headers, signed payloads, and widget payloads.
- API-version audit exists for every BigCommerce endpoint the app uses.
- Large-list and deleted-resource scenarios are covered for every object type used by Duplicator.

## Verification

```bash
pnpm --filter @arcane/bigcommerce-client test
pnpm --filter @arcane/bigcommerce-content test
pnpm --filter @arcane/bigcommerce-actions test
pnpm --filter duplicator test -- bigcommerce
```

## Codex Review Questions

- Which actions are safe to retry?
- How does a BigCommerce API error become a support-safe app error?
- Why should product routes not call BigCommerce directly?
- How does per-store backpressure affect jobs?
