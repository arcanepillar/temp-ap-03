# Widget Creator Overview

Widget Creator is a BigCommerce embedded app for merchant-authored widget templates.
It is a Hono server plus Vite React SPA, deployed as a single Railway app.

The app does not keep the current widget template body as the primary record. BigCommerce
is the source of truth for the current published widget template. The local database stores
ownership, UUIDs, display metadata, placement records, billing state, and plan-retained
version snapshots.

## Product Surface

- Merchants create, edit, publish, and delete their own widget templates.
- Merchants place their widget templates into BigCommerce page regions.
- The same template editor is available on every plan.
- Plans control published widget limits, retained history depth, import/export access, and
  additional channel pricing.
- Admin-curated template catalog routes and UI are intentionally not part of this app.

## Key Paths

| Path | Purpose |
| --- | --- |
| `src/server` | Hono app, auth, billing, widgets, placements, webhooks |
| `src/client` | Vite React SPA |
| `lib/services/merchant-templates.ts` | Merchant template publish/edit/history logic |
| `lib/services/placements.ts` | Merchant template placement logic |
| `prisma/schema.prisma` | App database schema |
| `docs/current-task.md` | Current migration/build status |
