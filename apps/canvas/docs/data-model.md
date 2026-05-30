# Canvas — Data Model

Prisma schema lives at `prisma/schema.prisma`. Client is generated to `lib/generated/prisma`.

## Migrations

Canvas deploys must apply pending Prisma migrations before starting code that reads newly added
columns. Run `pnpm --filter @arcane/canvas migrate:deploy` from the repo root, or `pnpm
migrate:deploy` from `apps/canvas`.

`pnpm build` runs `prisma migrate deploy` as part of the full build. `pnpm build:hono` intentionally
skips database migration, so deployments that use `build:hono` need a separate migration step.

## Models

### Store

Root record created on first BC OAuth install.

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeHash` | String | Unique. BC store identifier |
| `accessToken` | String? | AES-256-GCM encrypted. Null after uninstall |
| `adminId` | Int? | BC admin user ID |
| `uninstalledAt` | DateTime? | Set on uninstall webhook; token cleared |
| `createdAt` | DateTime | |

Relations: `plan`, `projects[]`, `settings`, `customBlocks[]`

---

### Plan

One-to-one with Store. Created with defaults on first load if absent.

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeId` | String | Unique FK → Store |
| `tier` | String | `free` \| `starter` \| `growth` \| `pro` \| `agency`. Default: `free` |
| `billingStatus` | String | `none` \| `active` \| `trialing` \| `cancelled`. Default: `none` |
| `currentPeriodEnd` | DateTime? | |
| `scopeId` | String? | BC Unified Billing scope ID |
| `checkoutId` | String? | In-flight checkout ID |
| `channelCount` | Int | Default: 1 (Canvas has no per-channel pricing) |
| `activatedChannelIds` | Int[] | Default: [] |
| `lockedChannelId` | Int? | Always null for Canvas |

---

### BillingChange

Tracks in-flight plan change requests (upgrade/downgrade/cancel).

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeHash` | String | |
| `kind` | String | `upgrade` \| `downgrade` \| `cancel` |
| `status` | String | `pending_checkout` \| `completed` \| `cancelled` |
| `targetTier` | String | |
| `redirectNonce` | String | Unique. Used as the redirect-back token after checkout |
| `checkoutUrl` | String? | BC Unified Billing checkout URL |
| `createdAt` | DateTime | |

---

### PageProject

One record per BC page that has been opened and saved in the Canvas editor.

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeId` | String | FK → Store |
| `channelId` | Int | BC storefront channel |
| `bcPageId` | String | BC page ID (stored as string) |
| `projectId` | String | Unique. Stable ID used in R2 key paths |
| `currentRevision` | Int | Incremented on each save. Default: 1 |
| `r2Key` | String | R2 key for current project JSON snapshot |
| `checksum` | String | `sha256:<hex>` of the managed section in BC page body |
| `status` | String | `draft` \| `published` \| `conflict`. Default: `draft` |
| `lastPublishedAt` | DateTime? | Set on each successful save |
| `productDataStaleAt` | DateTime? | Set by product update webhooks; cleared on re-publish |
| `latestQualityReportJson` | Json? | Latest publish-time quality/performance score snapshot |
| `createdAt` | DateTime | |
| `updatedAt` | DateTime | Auto-updated |

Unique constraint: `(storeId, channelId, bcPageId)`

Relations: `revisions[]`

#### R2 key format

```
stores/{storeHash}/projects/{projectId}/rev_{n}.json
```

Project JSON is never accessible via public CDN — only via server-issued presigned read URLs (1-hour expiry). The server validates `session.storeHash` before issuing any presigned URL.

#### Canvas project metadata

Canvas augments GrapesJS project JSON with app-owned metadata before saving to R2:

```ts
{
  canvasClasses?: Array<{
    id: string;        // generated `ap-c-*` CSS class name
    label: string;     // merchant-facing name shown in the sidebar
    createdAt: string; // ISO timestamp
  }>;
}
```

The CSS rules themselves remain in GrapesJS's CSS composer output. `canvasClasses` only stores
friendly labels and ownership metadata, so no additional database table is required for V1.

---

### PageRevision

Immutable snapshot index — the actual JSON lives in R2. One row per revision saved.

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `projectId` | String | FK → PageProject |
| `revision` | Int | Revision number (matches `PageProject.currentRevision` at save time) |
| `r2Key` | String | R2 key for this snapshot |
| `publishedAt` | DateTime | Default: now() |
| `note` | String? | Optional merchant label e.g. "Before Christmas sale" |

Unique constraint: `(projectId, revision)`

#### Revision retention (pruned on each save, not a background cron)

| Tier | Max revisions |
|------|--------------|
| free | 0 (no history) |
| starter | 5 |
| growth | 10 |
| pro | 20 |
| agency | 20 |

When the count exceeds the limit, `appendPageRevision` deletes the oldest revision row (and its R2 object) atomically before inserting the new one.

---

### StoreSettings

One-to-one with Store. Created/updated via `PUT /api/settings`.

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeId` | String | Unique FK → Store |
| `brandColor` | String? | Hex color. Null = onboarding not yet completed |
| `brandFont` | String? | CSS font-family string |
| `designTokensJson` | Json? | Flexible token JSON for colors, typography, and layout variables |
| `customCss` | String? | Injected into GrapesJS preview iframe. Max 50,000 chars |
| `logoUrl` | String? | Public CDN URL: `stores/{storeHash}/settings/logo` |

`brandColor: null` is the onboarding trigger — the first-run modal is shown when this field is null.
`designTokensJson` is normalized by `lib/design-tokens.ts` before storage and emitted as `.ap-page`
CSS custom properties in both the editor preview and published page body.

---

### CustomBlock

Metadata for merchant-saved reusable blocks (V2 feature — table exists, UI not yet implemented).

| Field | Type | Notes |
|-------|------|-------|
| `id` | String (cuid) | PK |
| `storeId` | String | FK → Store |
| `name` | String | Merchant-chosen name |
| `thumbnail` | String? | R2 CDN URL |
| `r2Key` | String | R2 key for GrapesJS block JSON |
| `createdAt` | DateTime | |

---

## Query reference (`lib/db.ts`)

| Function | Description |
|----------|-------------|
| `getPageProject(storeHash, channelId, bcPageId)` | Fetch project by store + channel + page |
| `createPageProject(opts)` | Create metadata for a newly published page after the BC write succeeds |
| `updatePageProjectPublished(opts)` | Record a successful re-publish with an explicit revision/checksum |
| `appendPageRevision(projectId, revision, r2Key, retentionLimit, note?)` | Append revision; prune oldest if over limit |
| `listPageRevisions(projectId)` | List all revisions newest-first |
| `getPageRevision(projectId, revision)` | Fetch a specific revision |
| `getOrCreatePlan(storeHash)` | Fetch plan row; creates free-tier default if absent |
| `countPageProjects(storeHash)` | Count total pages saved by a store (for plan limit check) |

The `BigCommerceAuthDbAdapter` implementation (required by `@arcane/bigcommerce-auth`) is also in `lib/db.ts` — it handles OAuth token storage, user records, and session management.
