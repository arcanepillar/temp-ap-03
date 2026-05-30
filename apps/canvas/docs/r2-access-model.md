# Canvas — R2 Access Model

All Cloudflare R2 storage for Canvas is partitioned by store hash. The server validates `session.storeHash` before issuing any presigned URL — no merchant can enumerate or access another store's prefix.

## Key structure

```
stores/{storeHash}/media/{uuid}-{filename}            # Public CDN — merchant images
stores/{storeHash}/projects/{projectId}/rev_{n}.json  # Presigned only — editor state
stores/{storeHash}/drafts/channel_{id}/page_{id}.json # Presigned only — autosave draft
stores/{storeHash}/classes.json                       # Server only — store class library
stores/{storeHash}/settings/logo                      # Public CDN — store logo
stores/shared/runtime/ap-editor-v1.js                 # Public CDN — shared runtime JS
```

## Two access categories

### Public CDN (media + logo + runtime)

- **Who can read**: anyone with the URL — no auth required
- **Objects**: merchant-uploaded images, store logo, shared runtime JS
- **Why public is safe**: images are not sensitive; the store hash in the path is a namespace, not a secret; the runtime JS is intentionally public
- **Served via**: Cloudflare CDN public URL (`R2_PUBLIC_CDN_URL` env var)
- **Upload path**: server-issued presigned PUT URL → browser uploads directly to R2 (no bytes through Railway)
- **Key scoping**: server builds key from `session.storeHash` — merchant cannot choose the key prefix
- **Accepted upload types**: media accepts JPEG, PNG, GIF, WebP, and AVIF. Logo upload accepts JPEG,
  PNG, and WebP. SVG is rejected to avoid active-content risk from public CDN assets.

### Presigned-only / server-only (project JSON + drafts + classes)

- **Who can read**: only the session-authenticated merchant, via a server-issued presigned URL
- **Objects**: GrapesJS project JSON (`rev_{n}.json` snapshots), one mutable autosave draft per BC page/channel, and the store class library
- **Why presigned-only**: project JSON contains the full editor state — block configs, content, layout. Even though it renders to public HTML, the edit state is private to the store
- **URL expiry**: 1 hour — enough for the editor session; client fetches once on load
- **Never served via**: public CDN path — the R2 bucket's public domain is only used for `stores/shared/` and `stores/{storeHash}/media/` prefixes. Project paths are never exposed
- **Server-side reads**: the save route reads the current BC page body directly, not via presigned URL. The store class library is read/written only through `/api/classes`, never via presigned URLs.
- **Draft lifecycle**: autosave overwrites the page/channel draft key; a successful publish or explicit discard deletes it

## Tenant isolation enforcement

```ts
// Media upload — server builds key, never accepts raw key from client
const key = `stores/${session.storeHash}/media/${uuid()}-${filename}`;
const uploadUrl = await getPresignedUploadUrl(key, contentType, { expiresIn: 300 });

// Media delete — server verifies key prefix before deleting
if (!key.startsWith(`stores/${session.storeHash}/media/`)) {
  throw createHttpError(403, 'Cannot delete files outside your store prefix');
}

// Project read — server validates session before issuing presigned URL
const project = await getPageProject(session.storeHash, channelId, bcPageId);
const projectJsonUrl = await getPresignedReadUrl(project.r2Key, { expiresIn: 3600 });
```

## Media quota enforcement

Media upload requests are gated by the plan's `mediaQuotaBytes`. The server sums the size of all objects under `stores/{storeHash}/media/` via `listObjects()` before issuing a presigned upload URL. If `currentUsage + incomingSize > quota`, the request is rejected with HTTP 403.

| Tier | Quota |
|------|-------|
| free | 0 (no uploads) |
| starter | 500 MB |
| growth | 2 GB |
| pro | 10 GB |
| agency | 20 GB |

## R2 CORS configuration

Media uploads go browser → R2 directly via presigned PUT URLs. For this to work, the R2 bucket must have a CORS policy that allows PUT from the Canvas app origin.

### Required CORS rule

Apply via Cloudflare dashboard (R2 → bucket → Settings → CORS) or via `wrangler`:

```json
[
  {
    "AllowedOrigins": [
      "https://canvas.arcaneandpillar.com",
      "http://localhost:3040"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length", "Content-Disposition"],
    "MaxAgeSeconds": 300
  }
]
```

- `AllowedOrigins` must include the production Railway domain and `localhost:3040` for dev.
- Only `PUT` is needed for uploads. `GET`/`HEAD` are included for optional browser-side size checks.
- Do **not** use `"*"` as the allowed origin — presigned PUT URLs are tied to a specific key and
  content-type but the CORS preflight is not key-scoped, so a wildcard would allow any origin to
  attempt uploads (the presigned URL is still required, but defence-in-depth prefers explicit origins).
- Do not allow `DELETE` via CORS — media deletes go through the server route, never browser-direct.

### Testing the CORS configuration

```bash
# Preflight check — should return 200 with Access-Control-Allow-Origin
curl -s -o /dev/null -w "%{http_code}" \
  -X OPTIONS \
  -H "Origin: http://localhost:3040" \
  -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: Content-Type" \
  https://<your-r2-bucket>.r2.cloudflarestorage.com/stores/test/media/test.jpg
```

If CORS is not configured, the browser upload will fail with a CORS error even though the presigned URL itself is valid.

## Runtime JS deployment

`runtime/ap-editor-v1.js` in this repo is the source file. It must be manually uploaded to R2 at:

```
stores/shared/runtime/ap-editor-v1.js
```

The `R2_PUBLIC_CDN_URL` env var controls the public URL that gets embedded in published page bodies:

```
${R2_PUBLIC_CDN_URL}/stores/shared/runtime/ap-editor-v1.js
```

To update the runtime: upload the new file to the same key — Cloudflare CDN cache will pick up the change. For breaking attribute contract changes, bump the filename to `ap-editor-v2.js` and update `RUNTIME_SCRIPT_URL` in `project-routes.ts`. Existing published pages (still referencing v1) will not break.
