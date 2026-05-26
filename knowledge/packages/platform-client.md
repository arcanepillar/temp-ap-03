# Package: @arcane/platform-client

- Package name: `@arcane/platform-client`
- Location: `packages/platform-client/`
- Status: implemented — typed HTTP client for Platform API routes

## Purpose

Typed fetch wrapper for app backends that call the Platform API. BigCommerce embedded app frontends
must not use this package directly; app backends use it with `PLATFORM_API_TOKEN`.

## API

```ts
import { createPlatformClient } from '@arcane/platform-client'

const platform = createPlatformClient({
  baseUrl: process.env.PLATFORM_API_URL!,
  token: process.env.PLATFORM_API_TOKEN!,
})

await platform.upsertInstall('duplicator', 'abc123', {
  status: 'installed',
  scopes: ['store_v2_content'],
})
```

Current billing-aware methods:

- `upsertInstall`
- `markUninstalled`
- `upsertSubscription`
- `upsertChannelSnapshots`
- `recordBillingEvent`

`upsertSubscription` accepts compact billing snapshots with app plan key, billing interval, price
in cents, currency, selected channel IDs, entitlement JSON, catalog version, and reconciliation
status. `upsertChannelSnapshots` sends BigCommerce channel metadata for Platform-level context only;
apps remain the runtime source of truth.

## Commands

```bash
pnpm --filter @arcane/platform-client build
pnpm --filter @arcane/platform-client test
pnpm --filter @arcane/platform-client typecheck
```
