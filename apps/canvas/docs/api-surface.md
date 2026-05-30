# Canvas — API Surface

All routes are served by the Hono server on Railway. Every route (except auth callbacks) validates the session cookie (`bc_app_session`) via `getSessionFromRequest`.

## Auth routes (`src/server/routes/auth.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/auth` | BigCommerce OAuth callback — exchanges code for access token, sets session cookie |
| GET | `/api/load` | BC load endpoint — reissues session on admin reopen |
| POST | `/api/uninstall` | BC uninstall webhook — clears access token, marks store uninstalled |
| POST | `/api/removeUser` | BC remove-user webhook — removes user record |

## Pages routes (`src/server/routes/pages-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/channels` | Lists active/prelaunch BC storefront channels for the store |
| GET | `/api/pages?channelId=` | Lists BC content pages (type=page) for the given channel, enriched with `canvasProject` metadata when the page has been published from Canvas |
| POST | `/api/pages` | Creates a new BC content page (draft, `is_visible: false`) |

`POST /api/pages` body: `{ name: string, channelId: number }`

`GET /api/pages` adds `canvasProject: null | { currentRevision, lastPublishedAt, productDataStaleAt, qualityScore, status }`.
This metadata comes from `PageProject`; BigCommerce remains the source for the page name, URL, type,
channel, and visibility.

## Project routes (`src/server/routes/project-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/projects/:pageId?channelId=` | Load project — returns presigned R2 URL or conflict/noMarker signal |
| POST | `/api/projects/:pageId` | Save project — conflict check → sanitize → BC data render → R2 write → BC publish → Postgres update |
| GET | `/api/projects/:pageId/draft?channelId=` | Load autosave draft metadata and a presigned R2 URL, if a draft exists |
| PUT | `/api/projects/:pageId/draft` | Write the current GrapesJS project JSON as a private autosave draft |
| DELETE | `/api/projects/:pageId/draft?channelId=` | Delete the current autosave draft without changing the published page |
| GET | `/api/projects/:pageId/revisions?channelId=` | List revision history (newest first) |
| POST | `/api/projects/:pageId/revisions/:rev/restore` | Restore a past revision — returns presigned R2 URL |

### GET /api/projects/:pageId responses

| Shape | Meaning |
|-------|---------|
| `{ noMarker: true, pageBody, pageBodyChecksum, draft? }` | Page has no Canvas marker — fresh or fully external; `pageBody` is imported into GrapesJS on first open when present, `pageBodyChecksum` lets publish verify the imported body did not change after load, and `draft` is present if an unpublished autosave exists |
| `{ projectId, revision, checksum, projectJsonUrl, pageBody, pageBodyChecksum, loadedNoMarker: true, ... }` | BigCommerce page has no marker but Canvas has R2 project metadata; the editor loads R2 as source of truth and publish may recapture the empty/unmarked BC body if its checksum still matches |
| `{ conflict: true, projectId, revision, checksum, projectJsonUrl, lastPublishedAt, managedSection, publishedHtml, publishedCss, pageBodyChecksum }` | Checksum mismatch — edited outside Canvas; `projectJsonUrl` loads last Canvas version, `managedSection` powers the non-destructive conflict summary, and published HTML/CSS is available as a recovery fallback |
| `{ projectId, revision, checksum, projectJsonUrl, publishedHtml, publishedCss, pageBodyChecksum, lastPublishedAt, latestQualityReportJson, draft? }` | Normal load — `projectJsonUrl` is a 1-hour presigned R2 URL; the editor loads R2 project JSON first and keeps published HTML/CSS available as a fallback; `draft` metadata may exist but automatic recovery prompts are disabled |

### POST /api/projects/:pageId body

```ts
{
  channelId: number;
  projectData: object;     // GrapesJS getProjectData() output
  compiledHtml: string;    // GrapesJS getHtml() output
  compiledCss: string;     // GrapesJS getCss() output
  note?: string;           // optional revision label
  qualityReport?: object;  // compact client-side quality score snapshot
  expectedProjectId?: string;
  expectedRevision?: number;
  expectedChecksum?: string;
}
```

Page count limit (per-tier) is enforced only on first save for a page (`existing === null`).  
Free-tier pages have the "Built with Canvas" badge appended to compiled HTML before publishing.
Existing projects are saved only when the live marker still matches the loaded project/revision/checksum.
Successful publish deletes the mutable autosave draft for that page.

The editor runs a client-side publish checklist before this route is called. Its compact
quality/performance score snapshot is stored on `PageProject.latestQualityReportJson` for toolbar
display and later trend analysis. The server still treats the POST route as authoritative for
conflict detection, sanitization, plan gates, and BigCommerce publishing. A server-side sanity guard
rejects empty compiled output and BC catalog blocks with missing selected IDs before any R2 or
BigCommerce write occurs.

Revision restore does not publish. It returns a presigned URL for the immutable R2 snapshot; the
client loads that JSON into GrapesJS and marks the page dirty so the merchant must publish explicitly.

### PUT /api/projects/:pageId/draft body

```ts
{
  channelId: number;
  projectData: object; // GrapesJS getProjectData() output
}
```

Drafts are private R2 JSON objects at `stores/{storeHash}/drafts/channel_{channelId}/page_{pageId}.json`.
The browser writes through the Hono API rather than a direct presigned PUT so the server can enforce
session ownership and keep the key immutable.

## Catalog routes (`src/server/routes/catalog-routes.ts`)

| Method | Path | Query params | Description |
|--------|------|-------------|-------------|
| GET | `/api/catalog/products` | `keyword`, `categoryId`, `brandId` | List/search BC products |
| GET | `/api/catalog/products/detail` | `ids` (comma-separated) | Fetch product details by IDs (max 10 concurrent) |
| GET | `/api/catalog/categories` | — | List BC categories |
| GET | `/api/catalog/brands` | — | List BC brands |

These endpoints power the editor's product/category/brand picker traits. The browser stores only
selected IDs on GrapesJS components; server-side publish transforms resolve the IDs before writing
static HTML to BigCommerce.

## Media routes (`src/server/routes/media-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/media/upload-url` | Issue presigned PUT URL for direct browser → R2 upload |
| GET | `/api/media` | List store media (public CDN URLs + metadata) |
| DELETE | `/api/media?key=` | Delete a media file (server verifies key prefix ownership) |

### POST /api/media/upload-url body

```ts
{ filename: string; contentType: string; size: number }
```

Returns: `{ uploadUrl: string; cdnUrl: string }`

Upload enforcements:
- Free tier: rejected (canUpload = false)
- Accepted media types: JPEG, PNG, GIF, WebP, AVIF. SVG is intentionally rejected.
- Per-tier quota checked by summing object sizes in `stores/{storeHash}/media/`
- Key format: `stores/{storeHash}/media/{uuid}-{filename}`

### DELETE /api/media

Server verifies `key.startsWith(`stores/${storeHash}/media/`)` before deleting — prevents cross-tenant deletion.

## Custom blocks routes (`src/server/routes/custom-blocks-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/custom-blocks` | List saved custom blocks — each includes a 1-hour presigned R2 URL for the component JSON |
| POST | `/api/custom-blocks` | Save a GrapesJS component JSON as a named reusable block (Starter+ only) |
| DELETE | `/api/custom-blocks/:id` | Delete a saved block and its R2 payload |

### POST /api/custom-blocks body

```ts
{ name: string; componentJson: object; thumbnail?: string | null }
```

- Free tier: server returns 403 with upgrade message.
- `componentJson`: output of `editor.getSelected().toJSON()` from GrapesJS.
- R2 key: `stores/{storeHash}/custom-blocks/{uuid}.json` (presigned read only).

## Store classes routes (`src/server/routes/store-classes-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/classes` | List store-level reusable Canvas classes |
| POST | `/api/classes` | Upsert one class into the store library (Starter+ only) |
| PATCH | `/api/classes/:classId` | Rename a store-level class label |
| DELETE | `/api/classes/:classId` | Delete a class from the store library |

### POST /api/classes body

```ts
{
  classDef: {
    id: string;        // generated ap-c-* class name
    label: string;
    createdAt: string;
    cssRules: object[]; // GrapesJS CSS rule JSON for this class
  }
}
```

The server validates the `ap-c-*` prefix, caps class/rule counts, and stores the library in private
R2 at `stores/{storeHash}/classes.json`. Project JSON remains the source of truth for classes used
by a specific page; the store library is an import/export source for cross-page reuse.

`PATCH` updates the friendly label only. `DELETE` removes the library entry only; projects that
already imported the class keep their local class metadata and CSS rules.

## Settings routes (`src/server/routes/settings-routes.ts`)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/settings` | Get store brand settings |
| PUT | `/api/settings` | Update brand color, font, custom CSS, logo URL |
| POST | `/api/settings/logo-upload-url` | Issue presigned PUT URL for logo upload |

`PUT /api/settings` body: `{ brandColor?, brandFont?, designTokens?, customCss?, logoUrl? }`  
`customCss` max length: 50,000 characters.

`designTokens` shape:

```ts
{
  colors: { primary: string; secondary: string; accent: string; text: string; background: string };
  typography: { headingFont: string; bodyFont: string };
  layout: { sectionPadding: string; contentWidth: string; radius: string };
}
```

The server normalizes token JSON before storage. On publish, tokens are emitted as `.ap-page`
CSS custom properties (`--ap-color-primary`, `--ap-font-body`, `--ap-section-padding`, etc.)
before GrapesJS compiled CSS.

Logo key: `stores/{storeHash}/settings/logo` (public CDN, overwritten on each upload).
Logo uploads accept JPEG, PNG, and WebP only.

## Plan route

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/plan` | Returns `{ tier, billingStatus }` for the current store |

Implemented in the native API routes registered by `@arcane/billing-routes`.

## Billing routes (`src/server/routes/billing-routes.ts`)

Registered via `@arcane/billing-routes`. Includes:

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/billing/plans` | Available plan definitions with pricing |
| POST | `/api/billing/change-plan` | Initiate plan change — returns `checkoutUrl` or updates tier directly (free) |
| POST | `/api/billing/webhook` | BC Unified Billing webhook receiver |
| GET | `/api/billing/nonce/:nonce` | Redirect-back handler after checkout completion |

In local dev, checkout proxy routes redirect to `billing-server` on port 4010.
