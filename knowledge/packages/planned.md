# Planned Packages

Packages to extract once patterns stabilize across two or more apps. Do not extract early.
The rule from `knowledge/architecture.md` applies: extract only when two apps need the same
code shape, the boundaries are stable, and extraction reduces real duplication.

## Extraction Criteria (all must be true)

1. At least **two apps** use the same logic with the same interface
2. The API boundary is **stable** — no churn expected
3. Extraction **reduces duplication**, not hides app-specific logic
4. The package has **clear configuration points** (no hardcoded app assumptions)

---

## Candidates

### Extracted 2026-04-30

- `@arcane/bigcommerce-auth` — BC OAuth/session factory plus token encryption helpers.
- `@arcane/embed` — embedded cookie helpers, trust checks, and `proxy.ts` factory.
- `@arcane/bigcommerce-billing` — portable Unified Billing GraphQL client and subscription mapping helpers.
- `@arcane/app-shell` — shared channel/plan shell state provider.
- `@arcane/ui` — common duplicated shadcn primitives consumed through app-local wrappers.

### `@arcane/platform-db`

- **What:** Shared Prisma client for the platform database (stores, installs, billing records, subscriptions)
- **Why:** Architecture calls for a shared platform DB separate from each app's operational DB
- **Blocks:** Platform DB schema must be designed and agreed on (see `knowledge/architecture.md`)
- **When:** When the platform DB is created and at least one app uses it

**Action items (T1-1, T1-3):**
- [x] Approve `knowledge/decisions/0004-platform-api.md` schema design (T3-4)
- [x] Create `apps/platform-api/` service skeleton (T1-2)
- [x] Create `packages/platform-db/` with shared Prisma schema and generated client
- [ ] Wire `@arcane/duplicator` to write install records to platform DB on install
- [ ] Wire `@arcane/widgets` to write install records to platform DB on install

### `@arcane/platform-client`

- **What:** Typed HTTP client for the Platform API (store lookup, billing status, cross-app intelligence)
- **Why:** All BC apps will query the Platform API for store context and subscription state
- **Status:** Implemented. Duplicator and Widgets lifecycle sync is wired; cross-app context reads remain pending.

**Action items (T1-2):**
- [x] Approve `knowledge/decisions/0004-platform-api.md` (T3-4)
- [x] Implement `apps/platform-api/` endpoints with persistence: `GET /stores/:hash` and `GET /stores/:hash/subscription`
- [x] Create `packages/platform-client/` with typed fetch wrapper
- [x] Add `@arcane/platform-client` to `@arcane/duplicator` and `@arcane/widgets`

---

## Do Not Extract (yet)

- **App-specific billing plan IDs** — different per app, not shared
- **Prisma schemas** — each BC app has its own operational DB; only the platform DB is shared
- **Admin auth** (T3-5) — `widgets` has `lib/admin-auth.ts`; `duplicator` has no admin panel.
  Extract to `@arcane/admin-auth` only when a second app needs an admin gate (extraction criteria:
  two consumers with the same interface).

---

## Package Quality Improvements

### Build Pipeline (T2-1)

All packages currently point `main`/`types` at TypeScript source. See
[`knowledge/platform/tooling.md`](../platform/tooling.md) for the full checklist.

- [x] `@arcane/bigcommerce-auth` — add `dist/` compiled output
- [x] `@arcane/bigcommerce-billing` — add `dist/` compiled output
- [x] `@arcane/embed` — add `dist/` compiled output
- [x] `@arcane/app-shell` — add `dist/` compiled output
- [x] `@arcane/ui` — add `dist/` compiled output
- [x] `@arcane/content-client` — add `dist/` compiled output

### Test Coverage (T2-4)

- [x] `@arcane/app-shell` — added coverage for channel ID parsing from URL params,
  plan state propagation to child components, and re-render behavior on channel change
