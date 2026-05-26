# Package: @arcane/content-client

- Package name: `@arcane/content-client`
- Location: `packages/content-client/`
- Entry: `packages/content-client/src/index.ts`
- Status: implemented — typed REST client for CMS collections and app content

## Purpose

Typed TypeScript SDK for consuming the Payload CMS REST API. Provides typed helpers for every
CMS collection so consumers (website, future BC apps) don't hand-roll fetch calls.

## Consumers

- `apps/website` — imports `@arcane/content-client` (via workspace: protocol) to fetch all content
- `apps/duplicator` and `apps/widgets` — app backends fetch `/app-content/:appSlug`, then filter
  `campaignKey`-targeted banners/promotions with Platform API eligibility before returning UI data

## Intended API Shape

```typescript
import { createContentClient } from '@arcane/content-client';

const client = createContentClient({ baseUrl: process.env.NEXT_PUBLIC_CMS_URL });

// Typed query helpers per collection
const posts   = await client.posts.find({ limit: 10 });
const page    = await client.pages.findBySlug('about');
const feature = await client.appFeaturePages.findBySlug('countdown-timer', {
  where: { app: { equals: appId } },
});
const docs    = await client.docs.find({ category: 'getting-started' });
const guides  = await client.guides.find();
const media   = await client.media.findById(id);
```

## Implementation Requirements

- Thin wrapper over `fetch` — no heavy dependencies
- Returns typed data matching Payload-generated types (or hand-rolled interfaces)
- Supports pagination params (`limit`, `page`, `where`)
- Handles `depth` param for populated relations
- Error handling: throw typed errors on non-2xx, expose status
- Works in Next.js server components (no browser-only APIs)

## Current State

`packages/content-client/src/index.ts` exports `createContentClient`, collection helpers, typed
errors, and fallback-friendly `getAppContent`.

## Configuration

Consumers pass `baseUrl` at construction. No hardcoded URLs in the package.

```typescript
// In apps/website/lib/cms.ts
import { createContentClient } from '@arcane/content-client';
export const cms = createContentClient({
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL!,
});
```

App-content banners and promotions may include an optional `campaignKey` such as
`cross_sell:widgets`. Public entries omit `campaignKey`; targeted entries must be combined with
Platform API `eligibleCampaignKeys` server-side before rendering in embedded app UI.
