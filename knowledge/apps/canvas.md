# Canvas

BigCommerce embedded app that provides a visual drag-and-drop page editor built on GrapesJS. Merchants compose pages from pre-built blocks, and Canvas compiles clean HTML/CSS and publishes it directly to the BigCommerce Content Pages API.

## Key facts

- **App slug**: `canvas` — used in Platform API, session cookie (`bc_app_session`), BC app listing
- **Port**: 3040 (dev)
- **Railway service**: separate from Duplicator and Widgets
- **Billing**: BC Unified Billing, 5 tiers: free / starter ($19) / growth ($49) / pro ($99) / agency ($199)
- **Storage**: Cloudflare R2 — project JSON (presigned-only) + media images (public CDN) + shared runtime JS (public CDN)
- **DB**: app-specific Postgres schema on Railway, managed via Prisma

## Architecture

Published pages are fully static from BigCommerce's perspective — no app logic runs on the storefront. The app owns a scoped marker region in the BC page body:

```html
<!-- ap-editor:start projectId="..." revision="N" checksum="sha256:..." -->
<style>/* compiled CSS */</style>
<div class="ap-page"><!-- compiled HTML --></div>
<script src="https://cdn.example.com/ap-editor-v1.js" defer></script>
<!-- ap-editor:end -->
```

The checksum covers only the managed region — edits outside the markers (BC system scripts etc.) never trigger a false conflict warning.

## Key files

| Path | What it does |
|------|-------------|
| `lib/marker.ts` | ap-editor:start/end parse, build, splice, checksum |
| `lib/sanitize.ts` | Server-side HTML sanitizer (tier-gated allowlist) |
| `lib/r2.ts` | R2 client, presigned URL helpers, key constants |
| `lib/db.ts` | Prisma queries + BigCommerceAuthDbAdapter |
| `lib/services/plan-enforcer.ts` | Feature gating: canManagePages, canUploadMedia, revisionLimit |
| `lib/billing/catalog.ts` | Plan definitions, feature matrix, pricing |
| `lib/services/bigcommerce.ts` | BC API: pages, catalog, channels |
| `runtime/ap-editor-v1.js` | Shared runtime JS for interactive blocks (deploy to R2) |
| `src/server/routes/project-routes.ts` | Load/save/conflict/revision flow |
| `src/client/components/editor/Editor.tsx` | GrapesJS React wrapper |
| `src/client/components/editor/EditorPage.tsx` | Editor orchestration, save/load, media library |
| `src/client/components/OnboardingModal.tsx` | First-run brand setup (shown when brandColor is null) |

## Block library

6 categories registered in GrapesJS:
- **My Blocks** — Merchant-saved reusable sections (Starter+ to save; all tiers can use existing saved blocks)
- **Templates** — 5 full-page starter layouts (all tiers)
- **General** — Hero, split section, rich text, image, gallery, video, columns, tabs, etc. (all tiers)
- **Ecommerce** — Announcement bar, countdown, trust badges, promo banner, testimonials, FAQ accordion (all tiers)
- **BC Products** — Product card/grid, category tiles, brand strip, product badges (Growth+)
- **Advanced** — Custom HTML, sanitized server-side (Pro+)

Interactive blocks (countdown, tabs, accordion, announcement bar, gallery) emit `data-ap-*` attributes consumed by `ap-editor-v1.js`.

## Plan gating

| Feature | Free | Starter | Growth | Pro | Agency |
|---------|------|---------|--------|-----|--------|
| Pages | 1 | 5 | 25 | ∞ | ∞ |
| Media uploads | ✗ | ✓ | ✓ | ✓ | ✓ |
| Media quota | 0 | 500MB | 2GB | 10GB | 20GB |
| BC product blocks | ✗ | ✗ | ✓ | ✓ | ✓ |
| Custom HTML | ✗ | ✗ | ✗ | ✓ | ✓ |
| Save custom blocks | ✗ | ✓ | ✓ | ✓ | ✓ |
| Revision history | 0 | 5 | 10 | 20 | 20 |
| Badge-free | ✗ | ✗ | ✓ | ✓ | ✓ |

## R2 key structure

```
stores/{storeHash}/media/{uuid}-{filename}            # Public CDN
stores/{storeHash}/projects/{projectId}/rev_{n}.json  # Presigned only
stores/{storeHash}/custom-blocks/{uuid}.json          # Presigned only
stores/{storeHash}/settings/logo                      # Public CDN
stores/shared/runtime/ap-editor-v1.js                 # Public CDN
```

## Tests

153 tests in `lib/__tests__/`:
- `marker.test.ts` — parse/build/splice/checksum (42 tests)
- `sanitize.test.ts` — XSS stripping, tier gates, BC product block tier gating (70 tests)
- `plan-enforcer.test.ts` — page limits, media gates, revision limits, monotonicity (41 tests)

Sanitizer enforces server-side tier gating on BC product blocks (`ap-product-card`, `ap-product-grid`, `ap-category-tiles`, `ap-brand-strip`, `ap-product-badges`) — stripped for free/starter, allowed for growth+. Custom HTML (`ap-custom-html`) stripped for all tiers below pro.

## App docs

Full docs in `apps/canvas/docs/`:
- `overview.md` — architecture, block library, billing
- `api-surface.md` — all routes with request/response shapes
- `data-model.md` — Prisma models with field-level notes
- `r2-access-model.md` — R2 key structure, tenant isolation, quota enforcement

## Pre-launch checklist

- [ ] BC developer portal app registration (CLIENT_ID, CLIENT_SECRET)
- [ ] R2 bucket created, `R2_PUBLIC_CDN_URL` set
- [ ] R2 bucket CORS configured to allow browser PUTs from the Railway app domain (see `docs/r2-access-model.md`)
- [ ] `runtime/ap-editor-v1.js` uploaded to `stores/shared/runtime/ap-editor-v1.js` in R2
- [ ] Railway Postgres provisioned, `prisma migrate dev --name init` run
- [ ] All env vars from `.env.example` set in Railway
- [ ] BC Unified Billing plan IDs set (`BC_PLAN_ID_STARTER` etc.)
- [ ] Error boundary in place — `ErrorBoundary` wraps both the editor and app root in `App.tsx`
