# Widgets — Monorepo Integration Todos

Last updated: 2026-04-30

## Context

The `widgets` app was moved from a standalone sibling directory into `apps/widgets/` in the
pnpm monorepo (ADR 0003). The app code is intact but several integration steps are needed.

---

## Priority 0 — Migrate Product Docs from `knowledge/apps/`

- [x] **Run git mv for all files above** — docs are in `apps/widgets/docs/`; `knowledge/apps/widgets/` directory no longer exists.
- [x] **Update any cross-links** — migrated files updated.
- [x] **Verify `apps/widgets/CLAUDE.md` and `AGENTS.md`** doc paths match — already set to `docs/`.

---

## Priority 1 — Fix Broken Paths & npm → pnpm

- [x] **Switch package manager to pnpm**
  - Deleted `package-lock.json`. Added `"engines": { "pnpm": ">=10" }` to `package.json`.
  - Ran `pnpm install` from repo root — workspace lockfile updated.
  - Updated all `npm run *` commands in `CLAUDE.md` to `pnpm *`.

- [x] **Add to root workspace `package.json` scripts**
  - `"dev:widgets"` already present; updated filter to `@arcane/widgets`.
  - Added `"build:widgets"` script.

- [x] **Verify `tsconfig.json` paths are monorepo-safe**
  - Paths only use relative `"./*"` — no old absolute paths.

- [x] **Remove stale `docs/reusable/**` references**
  - Verified no broken file links remain in `docs/`.

---

## Priority 2 — Adopt Shared Packages (when ready)

- [x] **Extract `lib/auth.ts` pattern → `@arcane/bigcommerce-auth`**
  - `lib/auth.ts` is now a compatibility wrapper around the shared package.

- [x] **Extract the Hono HTML gate → `@arcane/embed`**
  - the Hono HTML gate, cookie helpers, and embed-origin checks now come from the shared package.

- [x] **Use `@arcane/ui` for shared design components**
  - Common shadcn primitives are re-exported from local `components/ui/*` wrappers.

- [x] **Use `@arcane/bigcommerce-billing` for portable Unified Billing helpers**
  - The GraphQL client and subscription mapping helpers now live in the shared package.

- [x] **Use `@arcane/app-shell` for shared channel/plan shell state**
  - App-specific headers/nav remain local; the shared context state is centralized.

---

## Priority 3 — Platform API Integration

- [x] **Register installs in shared platform DB**
  - Install/load/uninstall callbacks now sync install status through `@arcane/platform-client`.
  - The sync is non-fatal; the app-local DB remains the operational source if Platform API is unavailable.
  - Platform writes now use the app-local `PlatformSyncEvent` outbox and `/api/internal/platform-sync`
    so configured Platform API outages retry instead of being lost.

- [x] **Query Platform API for cross-app store context**
  - App backend calls `GET /stores/:storeHash/context?currentApp=widgets` through `@arcane/platform-client`.
  - UI only shows targeted cross-sell banners when Platform eligibility is known.
  - Backend combines CMS app-content with Platform `eligibleCampaignKeys`; public CMS banners render
    without Platform API, while `campaignKey`-targeted banners are suppressed when eligibility is unknown.

---

## Priority 4 — Content / Docs Integration

- [x] **Move user-facing docs to `content/docs/widgets/`**
  - Created `content/docs/widgets/getting-started.md` and `features/` docs for templates, placements, and custom templates.

- [x] **Add changelogs to `content/changelog/widgets/`**
  - Created `content/changelog/widgets/v0.1.0.md` capturing the initial feature set.

- [x] **Use CMS app-content for app banners/promotions**
  - Added `@arcane/content-client` and optional `CMS_URL` / `NEXT_PUBLIC_CMS_URL` support.
  - Billing UI renders backend-filtered CMS banners for `billing` and `dashboard` placements.

---

## Already Done

- [x] App moved to `apps/widgets/`
- [x] `CLAUDE.md` and `AGENTS.md` updated with correct monorepo paths (`../../../knowledge/`)
- [x] Reusable docs migrated from `docs/reusable/` to `knowledge/` (completed 2026-04-23)
- [x] Knowledge files updated with app summary at `knowledge/apps/widgets.md`
- [x] Product docs migrated to `apps/widgets/docs/`; `knowledge/apps/widgets/` directory removed
- [x] Package renamed `"widgets"` → `"@arcane/widgets"`; `engines.pnpm` added
- [x] `typecheck` script added to `package.json`
- [x] `build:widgets` added to root `package.json`; filter references updated to `@arcane/widgets`
- [x] `package-lock.json` deleted; workspace resolved cleanly under pnpm
- [x] Stable shared foundations extracted into `@arcane/bigcommerce-auth`, `@arcane/embed`,
  `@arcane/bigcommerce-billing`, `@arcane/app-shell`, and `@arcane/ui`
