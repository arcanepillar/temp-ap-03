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

### `@arcane/bigcommerce-auth`

- **What:** BC OAuth install/load/uninstall flows, session helpers, `getSession()`, token encryption
- **Why:** `duplicator` and `widgets` both implement identical `lib/auth.ts`, `lib/security.ts`
- **Blocks:** Confirm env var shapes and cookie names are identical across both apps before extracting
- **When:** Once the above is confirmed — the code pattern is stable, only the config alignment needs checking

### `@arcane/bigcommerce-billing`

- **What:** Typed GraphQL client for BC Unified Billing API (CreateCheckout, ListSubscriptions, etc.)
- **Why:** Both BC apps use the same billing flow; `billing-server` can serve as the spec
- **Blocks:** BC billing API spec must be finalized in `knowledge/bigcommerce/unified-billing-api.md`
- **When:** After billing is live in both apps and the API shape is confirmed stable

### `@arcane/platform-db`

- **What:** Shared Prisma client for the platform database (stores, installs, billing records, subscriptions)
- **Why:** Architecture calls for a shared platform DB separate from each app's operational DB
- **Blocks:** Platform DB schema must be designed and agreed on (see `knowledge/architecture.md`)
- **When:** When the platform DB is created and at least one app uses it

### `@arcane/platform-client`

- **What:** Typed HTTP client for the Platform API (store lookup, billing status, cross-app intelligence)
- **Why:** All BC apps will query the Platform API for store context and subscription state
- **Blocks:** Platform API must be designed and built first
- **When:** When Platform API is live and at least two apps consume it

### `@arcane/embed`

- **What:** `proxy.ts` embed gating logic, iframe trust validation, frame-ancestor header helpers
- **Why:** Identical `proxy.ts` exists in `duplicator` and `widgets`
- **Blocks:** Same as `@arcane/bigcommerce-auth` — verify env var shapes align
- **When:** Can extract alongside `@arcane/bigcommerce-auth`

---

## Do Not Extract (yet)

- **App-specific billing plan IDs** — different per app, not shared
- **Prisma schemas** — each BC app has its own operational DB; only the platform DB is shared
- **Admin auth** — `widgets` has an admin panel; `duplicator` does not; not a cross-app pattern yet
