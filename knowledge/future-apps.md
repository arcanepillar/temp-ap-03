# Future Apps — Build Prompts

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`

Sorted lowest → highest difficulty. Each entry is a self-contained build prompt. Read `knowledge/architecture.md` and `knowledge/bootstrap/new-bigcommerce-app.md` before starting any app.

---

## Monorepo Standard Pattern

Current default for new embedded BigCommerce apps:

```txt
Cloudflare Workers
  -> Hono API runtime and Vite SPA assets
  -> Cloudflare Hyperdrive
      -> Railway Postgres initially
      -> Neon Postgres later, app-by-app
  -> Cloudflare R2 for large artifacts
```

Older prompts in this file may mention Cloudflare D1 for very small utility apps. Treat those as
historical cost-sketches unless a task explicitly re-approves D1. New apps with billing, jobs,
audit, restore points, outbox delivery, admin repair, or durable merchant settings should use
Postgres through Hyperdrive.

Older prompts may also include legacy ORM model blocks. Treat those as data-model sketches,
not implementation syntax. New apps should translate those model ideas into Drizzle table schemas,
generated SQL migrations, and repository/service modules.

All apps live at `apps/[name]/` and share the same base structure:

```
apps/[name]/
  CLAUDE.md
  AGENTS.md
  arcane.app.config.ts
  wrangler.jsonc
  vite.config.ts
  context/session.tsx
  src/server/app.ts               # Hono app factory
  src/server/index.ts             # Worker entrypoint
  src/server/native-api-routes.ts # auth/load/logout/uninstall/remove-user
  src/client/main.tsx
  src/client/App.tsx
  lib/auth.ts
  lib/security.ts
  lib/platform.ts
  lib/db-runtime.ts               # Hyperdrive/Postgres runtime adapter
  lib/storage.ts                  # R2 artifact helpers
  hooks/                          # SWR hooks
  types/                          # shared TS contracts
  src/db/schema.ts                # Drizzle table schema
  drizzle/                        # generated SQL migrations
  __tests__/                      # Vitest
  .env.example
  docs/overview.md
```

**Runtime database access:** Cloudflare Hyperdrive to Railway Postgres initially.

**Database layer:** Drizzle schema and SQL migrations, with route handlers using repositories
rather than raw table queries.

**Later database provider:** Neon Postgres when the app needs better isolation, branching,
recovery, or scale.

**Object storage:** Cloudflare R2 for snapshots, exports, job artifacts, and debug bundles.

Required env for all apps: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`

---

## Difficulty: Low

---

### 1. Onboarding Checklist

**`apps/onboarding/`** | Cloudflare Workers + D1 | Free forever

**Purpose:** A post-install guided checklist shown inside the BC admin iframe. Tracks whether the merchant has completed key store setup steps — logo uploaded, shipping zone configured, first product live, payment method connected, domain set. Drives install-to-activation conversion for any Arcane app that embeds it. Can be used standalone or embedded as a shared component in other apps.

**BigCommerce APIs:**
- `GET /v2/store` — store name, logo, timezone
- `GET /v2/shipping/zones` — check if at least one zone exists
- `GET /v3/catalog/products?limit=1` — check if any product exists
- `GET /v2/payments/methods` — check if payment method is active
- `GET /v2/settings/logo` — logo presence check

**D1 Schema:**
```sql
CREATE TABLE checklist_state (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  dismissed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```
Steps are not stored in DB — they are derived live from BC API calls on each load to stay accurate.

**Screens:**
- Main checklist — card per step with green tick when complete, CTA button linking into BC admin when incomplete
- Dismiss / minimise toggle — stores `dismissed_at` in D1 so it does not reappear

**Webhooks:** None.

**Implementation notes:**
- Fetch all BC API checks in parallel (`Promise.all`) on the server route; return a single JSON payload of booleans to the client. Never call BC APIs from the client.
- Steps that link outside the app (e.g. BC admin pages) open in `_parent` target to break out of the iframe.
- If embedding this in another Arcane app, expose the checklist as a `<ChecklistPanel>` component in `@arcane/ui` rather than duplicating it.

**Monorepo fit:** Historical D1 sketch; default new build should use Workers + Hyperdrive +
Postgres unless D1 is explicitly re-approved. Use shared auth/app-kit helpers rather than copying
Duplicator wiring.

**Start with:** `app/api/health/route.ts` — authenticated route that runs all BC API checks in parallel and returns a `{ steps: Record<string, boolean> }` payload.

---

### 2. Downtime / Maintenance Mode

**`apps/maintenance/`** | Cloudflare Workers + D1 | Free · $9/mo Pro

**Purpose:** Let merchants schedule maintenance windows with a custom message and optional countdown timer. Injects a storefront overlay via BC Script Manager API during the scheduled window and removes it automatically when the window ends. Pro tier adds password bypass and multi-schedule support.

**BigCommerce APIs:**
- `GET /v3/content/scripts` — list existing injected scripts
- `POST /v3/content/scripts` — inject maintenance overlay script
- `DELETE /v3/content/scripts/{uuid}` — remove when window ends
- `GET /v2/store` — store timezone for schedule display

**D1 Schema:**
```sql
CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  message TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  bypass_password TEXT,
  script_uuid TEXT,
  active INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Schedule builder — date/time pickers, message textarea, optional bypass password (Pro)
- Schedule list — upcoming and past windows, toggle active, delete
- Preview — inline iframe showing how the overlay looks on the storefront

**Webhooks:** None. Use a Cloudflare Cron Trigger (`[triggers] crons = ["*/5 * * * *"]` in `wrangler.toml`) to activate/deactivate schedules every 5 minutes by diffing `active` state against current time.

**Implementation notes:**
- The injected script is a self-contained IIFE that renders a full-page overlay with the message. Keep it under 2 KB. Store the raw script string as a constant in `lib/overlay-script.ts`; interpolate `message` and `ends_at` at injection time.
- BC Script Manager allows only one script per `uuid`. Store the `script_uuid` returned by the POST in D1 to enable targeted DELETE on deactivation.
- Bypass password check: hash with SHA-256, store hash in D1, compare via a `/api/bypass` route that sets a short-lived cookie.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres and Worker cron/queues unless D1 is explicitly re-approved.

**Start with:** `lib/overlay-script.ts` — the injectable script string with interpolation helpers.

---

### 3. Bulk Redirects Manager

**`apps/redirects/`** | Cloudflare Workers (no D1 needed) | Free · $9/mo Pro

**Purpose:** A proper UI for managing BC URL redirects — create, edit, delete, and bulk-import via CSV. BC's native redirect UI is a basic table with no bulk operations. Free tier allows up to 100 redirects. Pro unlocks CSV import, search/filter, and unlimited redirects.

**BigCommerce APIs:**
- `GET /v3/storefront/redirects` — paginated redirect list
- `POST /v3/storefront/redirects` — create (accepts array of up to 50)
- `PUT /v3/storefront/redirects` — update
- `DELETE /v3/storefront/redirects` — bulk delete by ID array

**D1 Schema:** None. All state lives in BigCommerce. No app database needed.

**Screens:**
- Redirect table — from URL, to URL, type (301/302), created date; sortable, filterable, paginated
- Create / edit form — from/to fields, type selector, validate that `from` starts with `/`
- CSV import (Pro) — upload modal, column mapper (`from`, `to`, `type`), dry-run preview before commit, error report for bad rows

**Webhooks:** None.

**Implementation notes:**
- The BC Redirects API accepts batch upserts of up to 50 per request. For CSV imports, chunk the rows into batches of 50 and POST sequentially. Stream progress back to the client via a `ReadableStream` response so the merchant sees rows being processed.
- Validate `from` paths server-side: must start with `/`, must not be an absolute URL, must not duplicate an existing redirect. Check for duplicates by fetching all existing redirects before import and building a Set of `from` values.
- CSV parsing: use `papaparse` on the client to preview and validate before POSTing the parsed data to the server route.

**Monorepo fit:** Perfect — no DB deviation. The cleanest possible CF app (pure API proxy + UI).

**Start with:** `lib/services/redirects.ts` — typed wrappers for all four BC Redirects API operations.

---

### 4. Store Health Check

**`apps/health-check/`** | Cloudflare Workers (no D1 needed) | Free forever

**Purpose:** A single-screen diagnostic that audits a merchant's store for common setup gaps — products missing images, missing SEO meta, empty descriptions, broken redirects pointing to 404s, categories with no products, and variants missing prices. Runs on demand. Outputs a prioritised report with one-click links into BC admin to fix each issue.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images,variants&limit=250` — paginated product scan
- `GET /v3/catalog/categories` — category list
- `GET /v3/storefront/redirects` — check for destination 404s (HEAD request each target)
- `GET /v2/store` — store URL for building absolute check URLs

**D1 Schema:** None. Results are computed on demand, never persisted.

**Screens:**
- Run scan button + progress bar (streams partial results as each check completes)
- Results report — grouped by severity (Critical / Warning / Info), count badge per group, expandable rows listing affected items with direct BC admin deep-links

**Webhooks:** None.

**Implementation notes:**
- Scan is read-only. Paginate product fetch until all pages are consumed (`?page=1,2,3…` while `meta.pagination.current_page < meta.pagination.total_pages`).
- Stream results: use a `TransformStream` in the route handler and flush partial JSON lines to the client as each check finishes. The client uses `ReadableStream` to render rows as they arrive.
- Redirect destination check: `HEAD` each `to` URL with a 3-second timeout. Flag any that return 4xx. Rate-limit to 5 concurrent requests to avoid hammering the storefront.
- BC admin deep-links follow the pattern `https://store-{hash}.mybigcommerce.com/manage/products/{id}/edit`.

**Monorepo fit:** Perfect — no DB, no webhooks, no background jobs. Stateless CF app.

**Start with:** `lib/checks/` directory — one file per check type (`missing-images.ts`, `missing-seo.ts`, etc.), each exporting an async function that accepts `{ accessToken, storeHash, storeUrl }` and returns `CheckResult[]`.

---

### 5. Sitemap Manager

**`apps/sitemap/`** | Cloudflare Workers + D1 | Free · $9/mo Pro

**Purpose:** Generate, preview, and submit a custom XML sitemap for the merchant's storefront. BC generates a basic sitemap but offers no control over inclusion rules, priority, or changefreq. This app lets merchants exclude specific products/categories, set per-resource priorities, and ping Google Search Console after every update. Pro adds scheduled auto-regeneration.

**BigCommerce APIs:**
- `GET /v3/catalog/products?limit=250` — all products for sitemap entries
- `GET /v3/catalog/categories` — all categories
- `GET /v2/pages` — static pages
- `GET /v2/blog/posts` — blog posts
- `GET /v2/store` — store URL base

**D1 Schema:**
```sql
CREATE TABLE sitemap_config (
  store_hash TEXT PRIMARY KEY,
  excluded_product_ids TEXT NOT NULL DEFAULT '[]',  -- JSON array
  excluded_category_ids TEXT NOT NULL DEFAULT '[]',
  product_priority REAL NOT NULL DEFAULT 0.8,
  category_priority REAL NOT NULL DEFAULT 0.6,
  page_priority REAL NOT NULL DEFAULT 0.5,
  auto_regenerate INTEGER NOT NULL DEFAULT 0,
  last_generated_at INTEGER,
  last_submitted_at INTEGER
);
```

**Screens:**
- Config panel — priority sliders per resource type, exclusion multi-select for products/categories/pages, auto-regenerate toggle (Pro), Google Search Console ping URL field
- Preview — rendered XML sitemap in a code block with entry count
- Submit — manual "Generate & Submit" button, last-submitted timestamp, submission response log

**Webhooks:** None. Pro auto-regen uses a Cloudflare Cron Trigger (`0 3 * * *` — 3 AM daily).

**Implementation notes:**
- Generate the sitemap XML server-side in `lib/sitemap-generator.ts`. Paginate through all BC resources. Apply exclusion rules from D1 config. Cap at 50,000 URLs (XML Sitemap spec limit).
- The generated sitemap is not stored — it is computed fresh each time and streamed as `Content-Type: application/xml`. Cache it at the CF edge for 1 hour using `Cache-Control: public, max-age=3600`.
- Google Search Console ping: `GET https://www.google.com/ping?sitemap=<encoded-sitemap-url>`. Store the HTTP response code and timestamp in D1.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved.

**Start with:** `lib/sitemap-generator.ts` — function that accepts fetched BC resources + config and returns a valid XML sitemap string.

---

### 6. Permission Auditor

**`apps/permission-auditor/`** | Cloudflare Workers (no D1 needed) | Free forever

**Purpose:** Show a clear, human-readable view of what each BC store sub-user can access. BC's own UI buries permissions in a confusing checkbox tree. This app renders a table: user × permission category, with green/red indicators and a one-click "copy permissions to another user" action. Useful for onboarding staff and compliance reviews.

**BigCommerce APIs:**
- `GET /v2/users` — list all sub-users with their roles
- `GET /v2/users/{id}` — individual user details including permissions array
- `PUT /v2/users/{id}` — copy permissions from one user to another

**D1 Schema:** None. All state lives in BC.

**Screens:**
- User table — name, email, role, last-login, permission summary badge (Full / Limited / Read-only)
- Permission detail drawer — opens on row click; shows all permission categories as a two-column grid (granted / denied), grouped by section (Orders, Products, Customers, etc.)
- Copy permissions modal — select source user, select target user, confirm diff before applying

**Webhooks:** None.

**Implementation notes:**
- BC's permissions API returns a flat array of permission strings (e.g. `"store_manage"`, `"store_orders_read_only"`). Group them into logical categories in `lib/permission-groups.ts` by matching prefixes.
- The copy-permissions action does a `GET` on the source user, extracts `permissions`, then `PUT` on the target user with only the `permissions` field. Diff and display what will change before the merchant confirms.
- Read-only data: this app never modifies permissions unless the merchant explicitly uses the "Copy" action. Make this clear in the UI.

**Monorepo fit:** Perfect — no DB, no webhooks. Simplest possible CF app. No monorepo deviation.

**Start with:** `lib/permission-groups.ts` — map of BC permission string prefixes to human-readable category names.

---

### 7. Bulk Settings Exporter

**`apps/settings-exporter/`** | Cloudflare Workers (no D1 needed) | Free forever

**Purpose:** Export a store's complete configuration — store profile, currencies, tax settings, shipping zones, payment methods, notification templates, checkout settings — as a single structured JSON file. Used for documentation, handoff to agencies, store audits, and as a reference before major migrations. Read-only. Never modifies BC data.

**BigCommerce APIs:**
- `GET /v2/store` — store profile
- `GET /v2/currencies` — currency list
- `GET /v2/tax/classes` — tax classes
- `GET /v2/shipping/zones` — shipping zones + methods (nested GET per zone)
- `GET /v2/payments/methods` — payment methods
- `GET /v2/settings/email-statuses` — notification email toggles
- `GET /v3/settings/storefront/status` — storefront launch status
- `GET /v3/settings/store/locale` — locale + language settings

**D1 Schema:** None.

**Screens:**
- Single export screen — checklist of export sections (all checked by default), "Export as JSON" button, "Export as formatted report" button (Markdown)
- Live preview pane — shows the JSON structure as it is fetched, section by section
- Download — triggers a browser download of the assembled file

**Webhooks:** None.

**Implementation notes:**
- Fetch all sections in parallel (`Promise.all`) on the server; assemble into a single JSON object keyed by section name. Stream partial sections to the client so the preview fills in as data arrives.
- For the Markdown report export, `lib/markdown-formatter.ts` converts the JSON to a human-readable document (headings per section, tables for lists). Useful for non-technical stakeholders.
- Shipping zones require a nested fetch: `GET /v2/shipping/zones` returns zone IDs, then `GET /v2/shipping/zones/{id}/methods` per zone. Run zone method fetches in parallel.

**Monorepo fit:** Perfect. No DB, no webhooks. Stateless CF app.

**Start with:** `lib/exporters/` directory — one file per section exporter (`store-profile.ts`, `currencies.ts`, `shipping.ts`, etc.), each returning a typed object.

---

### 8. FAQ Builder

**`apps/faq/`** | Cloudflare Workers + D1 | Free (10 FAQs) · $9/mo Pro (unlimited + categories)

**Purpose:** Create and manage a structured FAQ page with categories, rich text answers, and search. The FAQ is rendered on the storefront via a BC Widget placed on any page. Merchants write FAQs in the app admin; the widget fetches them from the app's `/api/faq/public` route at setup time and stores them in the widget payload — so the storefront does not call the app at runtime.

**BigCommerce APIs:**
- `POST /v3/content/widget-templates` — register the FAQ widget template
- `POST /v3/content/widgets` — place the widget on a page
- `GET /v2/pages` — list pages for the placement picker

**D1 Schema:**
```sql
CREATE TABLE faq_categories (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE faq_items (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  category_id TEXT REFERENCES faq_categories(id),
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- FAQ admin — category list in sidebar, FAQ items per category with inline edit (question + rich text answer), drag-to-reorder, publish/unpublish toggle
- Widget placement — page picker, "Add to page" button that registers the template and places the widget
- Public endpoint `GET /api/faq/public?store={hash}` — returns published FAQs as JSON (consumed by widget at setup time only, baked into widget payload)

**Webhooks:** None.

**Implementation notes:**
- The widget template uses `{{#each faqs}}` Handlebars to render from the payload. When the merchant clicks "Push to storefront", the app fetches all published FAQs from D1, serialises them into the widget `schema.settings`, and calls the BC widget API to update the widget placement. This means storefront does not call the app at runtime — zero runtime dependency.
- Rich text answers: use `@uiw/react-md-editor` (lightweight). Store as Markdown; the widget template renders as HTML via a tiny client-side MD parser embedded in the widget script.
- Free tier limit: count FAQ items per `store_hash` in D1 before `INSERT`; return 402 if over limit.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved. Widget pattern identical to `apps/widgets/`.

**Start with:** `lib/services/faq.ts` — D1 CRUD helpers for categories and items.

---

### 9. Order Minimum Enforcer

**`apps/order-minimum/`** | Cloudflare Workers + D1 | Free · $9/mo Pro

**Purpose:** Inject a storefront script that blocks checkout and shows a message when the cart total falls below a configurable minimum. Rules can be set globally or per BC customer group. Free tier supports one global minimum. Pro supports per-customer-group minimums and a channel-specific override.

**BigCommerce APIs:**
- `GET /v3/customer-groups` — list groups for rule targeting (Pro)
- `POST /v3/content/scripts` — inject the enforcement script
- `DELETE /v3/content/scripts/{uuid}` — remove script on uninstall or rule delete
- `GET /v3/channels` — channel list for channel-specific rules (Pro)

**D1 Schema:**
```sql
CREATE TABLE minimum_rules (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  channel_id INTEGER,
  customer_group_id INTEGER,
  minimum_amount REAL NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  message TEXT NOT NULL DEFAULT 'A minimum order of {amount} is required.',
  active INTEGER NOT NULL DEFAULT 1,
  script_uuid TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Rules list — table of active rules with minimum amount, target (Global / Group name / Channel), message, active toggle, edit/delete
- Rule form — amount input, currency selector, customer group picker (Pro), channel picker (Pro), message template editor with `{amount}` placeholder
- Script status indicator — shows whether the enforcement script is currently injected in BC

**Webhooks:** None.

**Implementation notes:**
- The injected script reads `window.BCData.cart_data` (available on storefront pages) or hooks into the BC Checkout SDK `onPaymentMethodLoad` event to block the "Place Order" button and inject an inline warning banner if the cart subtotal is below the configured minimum.
- Customer group detection in the storefront script: `fetch('/api/v2/customer/current.jwt')` then decode the JWT to extract `customer_group_id`. Compare against rules in priority order (most specific wins: channel+group > group > channel > global).
- The script payload (`lib/enforcer-script.ts`) is interpolated with the serialised rules array at injection time so the storefront script is self-contained with no runtime call back to the app.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved. Script injection pattern same as `apps/maintenance/`.

**Start with:** `lib/enforcer-script.ts` — self-contained IIFE that accepts a serialised rules config and enforces minimums at checkout.

---

### 10. Cart Expiry Timer

**`apps/cart-timer/`** | Cloudflare Workers + D1 | Free · $9/mo Pro

**Purpose:** Inject an urgency countdown timer into the storefront cart page. When a customer adds items to the cart, a visible timer counts down from a configurable duration (e.g. 20 minutes). If the timer expires, the cart is cleared and the customer is redirected to the homepage with an expiry message. Pro tier adds product-specific timers and A/B timer duration testing.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the cart timer script
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall
- `GET /v3/channels` — channel list for per-channel config (Pro)

**D1 Schema:**
```sql
CREATE TABLE timer_config (
  store_hash TEXT PRIMARY KEY,
  duration_minutes INTEGER NOT NULL DEFAULT 20,
  message TEXT NOT NULL DEFAULT 'Your cart expires in {time}',
  expiry_message TEXT NOT NULL DEFAULT 'Your cart has expired.',
  show_on_product_page INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  script_uuid TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Config panel — duration slider (5–60 minutes), message template with `{time}` placeholder, expiry redirect URL, show-on-product-page toggle (Pro), channel selector (Pro)
- Preview — simulated timer widget mockup showing exactly how it appears in the cart
- Script status — injected / not injected indicator with inject/remove toggle

**Webhooks:** None.

**Implementation notes:**
- The injected script uses `localStorage` to persist `cart_timer_start` with the timestamp of the first cart item addition. On each page load the script reads this value and either renders the remaining countdown or triggers the expiry flow (clear cart via `fetch('/api/storefront/carts/{cartId}', { method: 'DELETE' })` + redirect).
- The countdown timer renders as a fixed-position banner or inline element. Configurable via `data-*` attributes injected into the script at the time of the BC Script Manager POST.
- The timer resets when the cart is emptied naturally (customer removes all items). Detect by listening to the BC Storefront `Cart` events (`cartItemAdded`, `cartUpdated`).

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved. Script injection pattern identical to apps 2 and 9 above. Consider extracting a shared `lib/script-injector.ts` helper into `@arcane/ui` or a new `packages/bc-scripts/` package after building 2–3 script-injection apps.

**Start with:** `lib/cart-timer-script.ts` — self-contained IIFE that reads `localStorage`, manages countdown state, and handles expiry flow.

---

### 11. Announcement Bar

**`apps/announcement-bar/`** | Cloudflare Workers + D1 | Free (1 active bar) · $9/mo Pro (unlimited, scheduling, targeting)

**Purpose:** Schedule and display announcement banners at the top of the storefront — sales, shipping offers, holiday messages. Inject via BC Script Manager. Each banner has a start/end schedule, optional CTA button, and background/text colour. Pro adds customer-group targeting and per-channel overrides.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the banner renderer script
- `DELETE /v3/content/scripts/{uuid}` — remove on deactivation or uninstall
- `GET /v3/customer-groups` — targeting options (Pro)
- `GET /v3/channels` — channel selector (Pro)

**D1 Schema:**
```sql
CREATE TABLE banners (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  message TEXT NOT NULL,
  cta_label TEXT,
  cta_url TEXT,
  bg_colour TEXT NOT NULL DEFAULT '#1a1a1a',
  text_colour TEXT NOT NULL DEFAULT '#ffffff',
  starts_at INTEGER,
  ends_at INTEGER,
  customer_group_id INTEGER,
  channel_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Banner list — sortable cards showing message preview, colour swatch, schedule dates, active toggle, edit/delete
- Banner form — message input, colour pickers, date range pickers, CTA fields, targeting selectors (Pro)
- Preview — inline storefront mockup showing banner at top of page with live colour updates

**Webhooks:** None. Use a Cloudflare Cron Trigger (`*/10 * * * *`) to activate/deactivate banners based on `starts_at` / `ends_at`.

**Implementation notes:**
- One script injection per store (not per banner). The injected script fetches `/api/banners/active?store={hash}` once on storefront load, picks the highest-priority active banner matching the current customer group, and renders it. This keeps script count at 1 regardless of how many banners are configured.
- The `active` field is managed by the Cron Trigger — do not use it as a manual toggle. Instead use a `manually_disabled` column for the toggle so schedule and manual state are separate.
- Close button sets a `sessionStorage` key so the banner does not reappear during the same browser session.

**Monorepo fit:** Historical D1 sketch; default new build should use Workers + Hyperdrive +
Postgres unless D1 is explicitly re-approved. Script injection pattern same as apps 2, 9, 10. After
building this app, extract a shared `packages/bc-script-injector/` package covering
inject/remove/status.

**Start with:** `lib/banner-script.ts` — the storefront IIFE that fetches active banner config and renders the bar.

---

### 12. Product Labels / Badges

**`apps/product-badges/`** | Cloudflare Workers + D1 | Free (3 badge rules) · $14/mo Pro (unlimited rules, custom designs)

**Purpose:** Automatically overlay badges — "New", "Sale", "Best Seller", "Low Stock", "Pre-order" — onto product images in category grids and PDPs. Rules are condition-based: a product is "New" if created within N days, "Sale" if `sale_price < price`, "Low Stock" if `inventory_level < threshold`. Badges are injected via a BC Widget placed on category and product page regions.

**BigCommerce APIs:**
- `POST /v3/content/widget-templates` — register the badge overlay widget
- `POST /v3/content/widgets` — place widget in `category_page_featured_products` and `product_page` regions
- `GET /v3/catalog/products?include=variants` — used server-side at setup to resolve which products match each rule at injection time

**D1 Schema:**
```sql
CREATE TABLE badge_rules (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  label TEXT NOT NULL,
  condition_type TEXT NOT NULL, -- 'new_days' | 'on_sale' | 'low_stock' | 'manual_tag' | 'pre_order'
  condition_value TEXT,         -- JSON: { "days": 30 } or { "threshold": 5 }
  bg_colour TEXT NOT NULL DEFAULT '#e53e3e',
  text_colour TEXT NOT NULL DEFAULT '#ffffff',
  position TEXT NOT NULL DEFAULT 'top-left', -- top-left | top-right | bottom-left | bottom-right
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Rules list — badge preview chips with condition description, position, colour, active toggle, drag-to-reorder (priority matters when multiple rules match)
- Rule form — label input, condition type selector, condition value input, colour pickers, position selector
- Widget placement panel — shows which page regions the widget is placed on; "Place on storefront" button

**Webhooks:** None. The widget script evaluates conditions client-side using `window.BCData.product_attributes` available on storefront pages.

**Implementation notes:**
- The widget fetches badge rules from `/api/badges/rules?store={hash}` once at page load (cacheable for 5 minutes at CF edge), evaluates each rule against the current page's product data, and injects CSS-positioned `<span>` badges over product images.
- For category pages, use `document.querySelectorAll('[data-product-id]')` to find all product cards, then fetch mini-product data in a batch `GET /v3/catalog/products?id:in={ids}&include=variants` via a server-side proxy route.
- Colour and position are stored per rule, not per badge instance, to keep the widget payload small.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved. Widget pattern mirrors `apps/widgets/`.

**Start with:** `lib/badge-rules-evaluator.ts` — pure function that takes a product object and a rules array and returns which badges apply.

---

### 13. Search Synonym Manager

**`apps/search-synonyms/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** A proper UI for managing BC's storefront search synonym groups. BC exposes a full Synonyms API but buries it in a developer endpoint with no admin UI. Merchants need synonyms to map brand names, abbreviations, and common misspellings to correct product terms. This app is a clean CRUD interface on top of that API — nothing more.

**BigCommerce APIs:**
- `GET /v3/catalog/search/synonyms` — paginated synonym group list
- `POST /v3/catalog/search/synonyms` — create a new synonym group
- `PUT /v3/catalog/search/synonyms/{id}` — update
- `DELETE /v3/catalog/search/synonyms/{id}` — delete

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Synonym table — group name (auto-derived from first synonym), synonym list as comma-separated tags, edit/delete actions, search/filter
- Create / edit form — multi-value tag input for synonyms (e.g. "t-shirt, tee, tshirt"), synonym type toggle: one-way (explicit) vs two-way (equivalent)
- Bulk import — paste a CSV (`canonical,synonym1,synonym2,...`) to create multiple groups at once

**Webhooks:** None.

**Implementation notes:**
- BC synonym types: `"explicit"` (one-way: searching "tee" returns "t-shirt" results but not vice versa) vs `"equivalent"` (two-way). Expose this as a labelled radio: "One-way (alias)" vs "Two-way (equivalent)". Most merchants will not know the BC terminology.
- Bulk import: parse the pasted CSV client-side with `papaparse`, preview the groups to be created, then POST each group sequentially (no batch endpoint exists).
- Search/filter is client-side against the full fetched list — synonym groups are rarely more than a few hundred.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app. No monorepo deviations.

**Start with:** `lib/services/synonyms.ts` — typed wrappers for all four BC Synonyms API operations.

---

### 14. Alt Text Bulk Manager

**`apps/alt-text/`** | Cloudflare Workers (no D1) | Free · $9/mo Pro (CSV export/import)

**Purpose:** A focused tool to bulk-view and edit image alt text across all products. Missing or poor alt text is one of the top SEO and accessibility gaps on BC stores. This app surfaces every product image alongside its current alt text in a scannable table with inline editing. Pro adds CSV export (for copywriters) and CSV import (to push bulk-written alt text back).

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&limit=50` — paginated product + images
- `PUT /v3/catalog/products/{id}/images/{imageId}` — update `description` field (BC's alt text field)

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Product image table — product thumbnail, product name, image thumbnail, current alt text (editable inline), "missing" badge if empty, save indicator per row
- Filter toolbar — "Show only missing alt text" toggle, category filter, product name search
- CSV export (Pro) — downloads `product_id, image_id, product_name, current_alt_text` CSV for external copywriting
- CSV import (Pro) — upload edited CSV, preview changes, push updates in batches

**Webhooks:** None.

**Implementation notes:**
- BC uses `description` as the alt text field on the image object — not `alt_text`. This is counterintuitive; make sure to read and write the `description` field.
- Inline edit: debounce the `PUT` call 800ms after the user stops typing so rapid keystrokes do not spam the API. Show a subtle "saving…" / "saved" / "error" state per row.
- Pagination: BC has no "all images across all products" endpoint — you must paginate products and flatten their `images` arrays. Fetch the first page and render immediately; load subsequent pages in the background and append to the table.
- CSV import: match rows by `image_id` (not product name, which can change). Skip rows where alt text is identical to current value.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `app/api/bc/images/route.ts` — authenticated paginated proxy that streams product+image data to the client page by page.

---

### 15. Review Moderation Dashboard

**`apps/reviews/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** A clean, fast UI for moderating all product reviews across the store. BC's native review UI shows reviews per product only — there is no store-wide view. This app aggregates all reviews into a single filterable table: approve, reject, reply, and bulk-delete without navigating product by product.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}/reviews` — reviews per product (must iterate products)
- `PUT /v3/catalog/products/{id}/reviews/{reviewId}` — approve / reject (update `status`)
- `DELETE /v3/catalog/products/{id}/reviews/{reviewId}` — delete
- `POST /v3/catalog/products/{id}/reviews/{reviewId}` — no reply endpoint in BC; replies are not natively supported — surface a "Copy email" action instead

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Review table — reviewer name, star rating (visual stars), review title, review body (truncated), product name, date, status badge (Approved / Pending / Rejected), approve/reject/delete actions
- Filter toolbar — status filter (Pending / Approved / Rejected / All), star rating filter, date range, product search
- Bulk actions — select multiple rows, bulk approve or bulk delete

**Webhooks:** None. Reviews do not have a dedicated BC webhook — poll on page load.

**Implementation notes:**
- BC has no "all reviews" endpoint. You must fetch products first, then fetch reviews per product. Optimise by filtering to products that have `reviews_count > 0` (`GET /v3/catalog/products?reviews_count:min=1`). Fetch reviews in parallel with `Promise.all` over the filtered product list.
- BC does not support review replies natively. Surface a "Reply by email" action that opens `mailto:{reviewer_email}?subject=Re: your review of {product_name}`. Pre-fill the email address from the review object if available.
- Status update: `PUT` the review with `{ "status": "approved" }` or `{ "status": "disapproved" }`. Show optimistic UI — update the row immediately and revert on error.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/reviews.ts` — function that fetches all reviews across all products and returns a flat, sorted array.

---

### 16. Duplicate SKU Detector

**`apps/sku-detector/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** Scan the entire product catalog and surface duplicate SKUs — both at the product level and across variant-level SKUs. Duplicate SKUs break order management, inventory sync, and ERP integrations. This app is a one-click audit tool that groups duplicates and links directly to the affected products in BC admin for fixing.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants&limit=250` — paginated product + variant scan

**D1 Schema:** None. Results are computed on demand, never persisted.

**Screens:**
- Scan screen — "Run Scan" button with product count progress, last-scanned timestamp
- Duplicate groups — grouped table: each group shows the shared SKU, list of products/variants that use it, product thumbnail, direct BC admin edit link per product
- Summary stats — total products scanned, total duplicate groups found, total affected SKUs

**Webhooks:** None.

**Implementation notes:**
- Scan algorithm: paginate all products with `include=variants`, build two Maps — `productSkuMap: Map<sku, productId[]>` and `variantSkuMap: Map<sku, {productId, variantId}[]>`. After all pages are consumed, filter both maps to entries with more than one value and render the results.
- Empty SKUs (`""`) are common and should not be flagged as duplicates — skip any SKU that is null or empty string.
- Variant SKUs that match their own parent product SKU are also valid (BC convention) — only flag when the same SKU appears on two or more distinct products or on two or more variants within different products.
- For large catalogs (1000+ products), stream pages to the client via a `ReadableStream` response so the merchant sees progress rather than a blank screen.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/sku-scanner.ts` — pure function that accepts a flat array of products-with-variants and returns duplicate groups.

---

### 17. Order Notes Manager

**`apps/order-notes/`** | Cloudflare Workers + D1 | Free (BC native notes only) · $9/mo Pro (threaded internal notes, @mentions)

**Purpose:** Enrich BC orders with threaded internal staff notes. BC's native `staff_notes` field is a single unformatted text blob — no history, no authorship, no threading. This app adds a structured notes layer stored in D1, linked to BC order IDs, visible only to staff inside the app. Pro adds @mention notifications (email) and note templates.

**BigCommerce APIs:**
- `GET /v2/orders/{id}` — order header (status, customer, total, date)
- `GET /v2/orders?sort=date_created:desc&limit=50` — recent orders list
- `PUT /v2/orders/{id}` — optionally sync a plain-text summary back to BC `staff_notes`

**D1 Schema:**
```sql
CREATE TABLE order_notes (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  order_id INTEGER NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX idx_order_notes_order ON order_notes (store_hash, order_id);
```

**Screens:**
- Order search — search by order ID or customer name, recent orders list with note count badge
- Order detail — BC order summary at top (status, customer, total), threaded notes below with author avatar initial, timestamp, body; compose box at bottom
- Note templates (Pro) — manage reusable note snippets (e.g. "Flagged for fraud review", "Contacted customer")

**Webhooks:** None required. Notes are always added manually.

**Implementation notes:**
- `author_email` and `author_name` are taken from the BC session JWT at the time of note creation — the logged-in BC admin user identity. Do not allow client-side overrides.
- Optional BC sync: after saving a note, if the Pro setting "Sync to BC staff_notes" is enabled, `PUT /v2/orders/{id}` with `staff_notes` set to the most recent 3 notes concatenated as plain text. This makes notes visible even without the app installed.
- No edit or delete on notes — append-only for audit integrity. Surface this clearly in the UI.

**Monorepo fit:** Historical D1 sketch; default new build should use Hyperdrive + Postgres unless D1 is explicitly re-approved.

**Start with:** `app/api/notes/route.ts` — GET (fetch notes for an order) and POST (create note) handlers, both session-authenticated.

---

### 18. Gift Card Manager

**`apps/gift-cards/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** A better UI for BC's gift certificate (gift card) system. BC's native interface allows creating one certificate at a time with limited filtering. This app adds bulk creation, bulk export, full-catalog search by code or recipient email, and balance history — all on top of the existing BC Gift Certificates API.

**BigCommerce APIs:**
- `GET /v2/gift-certificates` — paginated list with filter support (`?code=`, `?to_email=`)
- `POST /v2/gift-certificates` — create single certificate
- `PUT /v2/gift-certificates/{id}` — update (disable, change amount)
- `DELETE /v2/gift-certificates/{id}` — delete

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Certificate table — code, recipient name/email, balance remaining, original amount, purchase date, status (active/disabled/redeemed), copy-code button
- Search / filter toolbar — search by code or email, filter by status, date range
- Create form — recipient name, recipient email, amount, optional custom message, optional expiry date
- Bulk create (Pro) — quantity input + amount, generates N certificates with random codes and optional CSV export of generated codes
- Detail drawer — full redemption history per certificate

**Webhooks:** None.

**Implementation notes:**
- BC's gift certificate `balance_amount` field shows remaining balance after partial redemptions. Display both `original_amount` and `balance_amount` in the table with a simple progress bar.
- Bulk create: POST certificates one at a time in a sequential loop (no batch endpoint). Show a progress indicator. For large batches (>50), warn the merchant that this will take a moment.
- Bulk export: after creation, download a CSV of `code, recipient_name, recipient_email, amount` for physical distribution (e.g. printing cards, emailing recipients).
- Codes generated by BC follow a specific format — do not generate your own. Use the `POST` endpoint and let BC generate the code; it is returned in the response.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/gift-certificates.ts` — typed wrappers for all BC Gift Certificates API operations.

---

### 19. Color Swatch Customizer

**`apps/colour-swatches/`** | Cloudflare Workers + D1 | Free (default rendering) · $14/mo Pro (custom swatch images, grouped swatches)

**Purpose:** Configure how colour and material swatches render on the storefront for product option sets. BC renders swatches as flat colour squares by default, with no way to upload custom swatch images (fabric textures, pattern images) through the admin. This app adds a per-option management UI and injects a widget that overrides the default swatch rendering.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}/options` — product options list
- `GET /v3/catalog/options` — shared option sets
- `PUT /v3/catalog/options/{id}/values/{valueId}` — update `value_data.colors` array (hex codes)
- `POST /v3/content/widget-templates` — register swatch override widget
- `POST /v3/content/widgets` — place widget on product pages

**D1 Schema:**
```sql
CREATE TABLE swatch_overrides (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  option_value_id INTEGER NOT NULL,
  image_url TEXT,           -- R2 URL for custom swatch image (Pro)
  tooltip_text TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Option browser — list all shared option sets; expand each to see values with current swatch preview
- Swatch editor — per-value hex colour picker, custom image upload (Pro), tooltip text, live preview
- Widget placement — "Apply swatch overrides to storefront" button

**Webhooks:** None.

**Implementation notes:**
- Custom swatch images (Pro) are uploaded to Cloudflare R2 via a signed upload URL. Store the R2 public URL in D1. The storefront widget reads `swatch_overrides` from `/api/swatches/public?store={hash}` at page load and replaces matching `<img>` or `<span>` swatch elements.
- The free tier only manages hex colours, which are stored natively in BC's `value_data.colors` array via the BC API — no D1 needed for free-tier users.
- The widget finds swatch elements via `[data-product-option-value-id]` attributes that BC's theme renders on option selectors.

**Monorepo fit:** Workers + Hyperdrive + Postgres + R2 deviation. R2 upload pattern same as `apps/widgets/` if it uses R2.

**Start with:** `lib/services/options.ts` — typed wrappers for BC option set and option value reads.

---

### 20. Free Shipping Progress Bar

**`apps/shipping-bar/`** | Cloudflare Workers + D1 | Free · $9/mo Pro (per-channel thresholds, animated bar)

**Purpose:** Inject a "You're $X away from free shipping" progress bar into the storefront cart and mini-cart. One of the highest-converting cart widgets in e-commerce. Configurable threshold, message templates, and colour. The bar updates in real time as items are added or removed from the cart. Pro adds per-channel thresholds and an animated fill effect.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the progress bar script
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall
- `GET /v3/channels` — channel list for per-channel thresholds (Pro)

**D1 Schema:**
```sql
CREATE TABLE shipping_bar_config (
  store_hash TEXT PRIMARY KEY,
  threshold REAL NOT NULL DEFAULT 50.00,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  progress_message TEXT NOT NULL DEFAULT 'Add {remaining} more for free shipping!',
  success_message TEXT NOT NULL DEFAULT 'You qualify for free shipping!',
  bar_colour TEXT NOT NULL DEFAULT '#22c55e',
  text_colour TEXT NOT NULL DEFAULT '#1a1a1a',
  show_on_cart INTEGER NOT NULL DEFAULT 1,
  show_on_mini_cart INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  script_uuid TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE channel_thresholds (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  channel_id INTEGER NOT NULL,
  threshold REAL NOT NULL,
  currency_code TEXT NOT NULL
);
```

**Screens:**
- Config panel — threshold amount, currency, message templates with `{remaining}` and `{threshold}` placeholders, colour pickers, placement toggles (cart page / mini-cart)
- Per-channel thresholds (Pro) — add overrides per channel with different amounts
- Live preview — mockup cart with simulated progress bar at different cart totals (0%, 50%, 100%)
- Script status — injected / not injected indicator

**Webhooks:** None.

**Implementation notes:**
- The injected script reads `window.BCData.cart_data.base_amount` for the current cart subtotal and computes the remaining amount. It listens to BC Storefront `cart.itemAdded` and `cart.updated` events to re-render on change.
- The `{remaining}` placeholder should format as a currency string using `Intl.NumberFormat` with the store's locale and currency code, both interpolated into the script at injection time.
- The script injects its own `<style>` block for the bar. Use CSS custom properties (`--shipping-bar-colour`, `--shipping-bar-text`) so the merchant's theme can override them without breaking the script.

**Monorepo fit:** Workers + Hyperdrive + Postgres deviation. Script injection pattern shared with apps 2, 9, 10, 11.

**Start with:** `lib/shipping-bar-script.ts` — the storefront IIFE with cart total reading and progress bar rendering.

---

### 21. Recently Viewed Manager

**`apps/recently-viewed/`** | Cloudflare Workers + D1 | Free · $9/mo Pro (admin reporting, cross-device sync)

**Purpose:** Configure and deploy a "Recently Viewed Products" widget to the storefront. Free tier tracks views in the browser `localStorage` (no server involvement). Pro tier syncs view history server-side per logged-in customer for cross-device continuity and gives the admin a reporting view of most-viewed products.

**BigCommerce APIs:**
- `POST /v3/content/widget-templates` — register the recently viewed widget
- `POST /v3/content/widgets` — place widget on PDP and cart page regions
- `GET /v3/catalog/products?id:in={ids}&include=images` — resolve product data from view history

**D1 Schema (Pro only):**
```sql
CREATE TABLE product_views (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  customer_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  viewed_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX idx_views ON product_views (store_hash, customer_id, viewed_at);
```

**Screens:**
- Widget config — max products to show (2–8), display style (horizontal scroll / grid), show product name toggle, show price toggle
- Placement panel — add to PDP sidebar, cart page, homepage (page region picker)
- Reporting (Pro) — table of most-viewed products in the last 30 days with view count

**Webhooks:** None.

**Implementation notes:**
- Free tier: the widget script manages a `recently_viewed` array in `localStorage`, capped at 10 product IDs, updated on every PDP load. On render, it fetches `/api/bc/products?ids={...}` through the app's CF proxy to get current product data (price, image, URL). This proxy route is public but store-scoped.
- Pro tier: on PDP load, the widget also POSTs `{ customerId, productId }` to `/api/views` if the customer is logged in. The server route inserts into D1. Cross-device sync: on widget render, fetch `/api/views/recent?customerId={id}` instead of relying on `localStorage`.
- Merge strategy for Pro: union `localStorage` list with server-side list, deduplicate, sort by most recent.

**Monorepo fit:** Workers + Hyperdrive + Postgres (Pro). Widget pattern from `apps/widgets/`.

**Start with:** `lib/recently-viewed-script.ts` — widget IIFE covering localStorage management and product data fetching.

---

### 22. 360° Product Viewer

**`apps/product-360/`** | Cloudflare Workers + D1 | Free (up to 5 products) · $19/mo Pro (unlimited)

**Purpose:** Enable merchants to upload ordered sets of product images that render as a 360-degree spin viewer on the PDP. The merchant uploads 12–36 images per product (or pastes a list of existing image URLs), defines the spin order, and the app injects a widget that replaces the default product image with an interactive drag-to-spin viewer.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&limit=250` — product browser
- `POST /v3/content/widget-templates` — register the 360 viewer widget
- `PUT /v3/content/widgets/{uuid}` — update widget payload with product-specific image set
- `GET /v3/catalog/products/{id}/images` — existing images to reuse

**D1 Schema:**
```sql
CREATE TABLE product_360 (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  product_id INTEGER NOT NULL UNIQUE,
  image_urls TEXT NOT NULL,  -- JSON array, ordered for spin sequence
  frame_count INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Product picker — searchable list of products, badge showing which already have 360 configured
- 360 editor — drag-to-reorder image list (reorder defines spin direction), frame count display, live spin preview using the `@egjs/view360` or `@photo-sphere-viewer/core` library
- Upload — either select from existing BC product images or upload new images to R2 and link

**Webhooks:** None.

**Implementation notes:**
- Image upload goes to R2 via a pre-signed URL (`/api/upload/presign`). Store R2 public URLs in D1 `image_urls` JSON array. The widget reads this array at render time.
- The widget script is a lightweight spin viewer. Use `egjs/view360` (MIT licensed) bundled into the widget. It needs the ordered image URLs as a data attribute injected at widget placement time.
- The widget replaces the BC default product image carousel only on products that have a 360 config in D1. All other products continue to use the standard BC image display.
- Pre-signed R2 upload pattern: `app/api/upload/presign/route.ts` generates a signed PUT URL; client uploads directly to R2; client then calls `app/api/upload/confirm/route.ts` to save the URL in D1.

**Monorepo fit:** Workers + Hyperdrive + Postgres + R2. Widget pattern from `apps/widgets/`. R2 upload is a new pattern — document in `knowledge/infra/r2-uploads.md` after building.

**Start with:** `lib/d1.ts` — D1 query helpers for product_360 CRUD, then `lib/spin-viewer-script.ts`.

---

### 23. Variant Image Mapper

**`apps/variant-images/`** | Cloudflare Workers (no D1) | Free · $9/mo Pro (bulk assignment, CSV import)

**Purpose:** Assign specific images to product variants so the correct image displays when a customer selects a size, colour, or option. BC supports variant images via the API but provides no UI for it — merchants must either use a custom theme or edit images manually per variant. This app surfaces all variants with their current image assignments in a visual editor.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}?include=variants,images` — product with all variants and images
- `GET /v3/catalog/products?include=variants,images&limit=50` — product browser
- `POST /v3/catalog/products/{id}/variants/{variantId}/image` — assign image to variant (multipart or URL)
- `PUT /v3/catalog/products/{id}/variants/{variantId}` — update `image_url` on variant

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Product picker — searchable list, show variant count, filter by "has unassigned variants"
- Variant image editor — product images displayed as a thumbnail grid on the left; variant list on the right; drag an image from the grid and drop onto a variant row to assign; or click a variant to open a mini image picker; current assignment shown as a small overlay badge on the image
- Bulk assign by option value (Pro) — "Assign all 'Red' variants to this image" — matches variants by option value label

**Webhooks:** None.

**Implementation notes:**
- Variant image assignment uses `POST /v3/catalog/products/{id}/variants/{variantId}/image` which accepts a `image_url` in the request body — no file upload needed if using an existing BC-hosted image URL. Pull the URL from the product images array.
- The drag-and-drop UI: use `@dnd-kit/core`. Drag source is the image grid (each image is a draggable); drop target is each variant row. On drop, call the BC API immediately and show a success indicator.
- Bulk assign (Pro): fetch all variants, filter to those where an option value label matches (e.g. "Red"), assign the selected image to all matched variants with `Promise.all`.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `app/api/bc/variant-image/route.ts` — POST handler that assigns an image URL to a specific variant.

---

### 24. Product Duplicator

**`apps/product-duplicator/`** | Cloudflare Workers + D1 | Free (10 duplications/mo) · $14/mo Pro (unlimited, cross-channel)

**Purpose:** Clone products — including variants, images, custom fields, metafields, bulk pricing rules, and option modifiers — within the same store. Solves the merchant pain of manually rebuilding seasonal, similar, or wholesale variants of existing products. Pro enables duplicating into a different channel and includes a duplication history log.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}?include=variants,images,custom_fields,bulk_pricing_rules,options,modifiers,videos,metafields` — full product fetch
- `POST /v3/catalog/products` — create cloned product
- `POST /v3/catalog/products/{id}/images` — re-upload images (multipart from CDN URL)
- `POST /v3/catalog/products/{id}/metafields` — copy metafields
- `GET /v3/channels` — channel picker (Pro)

**D1 Schema:**
```sql
CREATE TABLE duplication_log (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  source_product_id INTEGER NOT NULL,
  dest_product_id INTEGER,
  source_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | success | failed
  error_message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Product picker — searchable product list with thumbnails; "Duplicate" button per row
- Duplication options modal — new product name, URL handle, copy toggles (images / metafields / custom fields / bulk pricing), channel selector (Pro)
- History tab (Pro) — log of past duplications with status, source/dest product names, timestamp, "View product" link

**Webhooks:** None.

**Implementation notes:**
- Image copy: BC images are hosted at CDN URLs. Fetch each image as an `ArrayBuffer`, then POST as `multipart/form-data` to `POST /v3/catalog/products/{newId}/images`. Do not reuse the original CDN URL directly — it is tied to the source product.
- Option sets: BC does not automatically copy shared option set associations. After creating the product, `GET /v3/catalog/products/{sourceId}/options` and `POST /v3/catalog/products/{newId}/options` for each option.
- URL handle: auto-generate as `{original-handle}-copy` and increment (`-copy-2`, `-copy-3`) if the handle already exists. Check existence with `GET /v3/catalog/products?url={handle}`.
- This app is structurally identical to `apps/duplicator/` — reuse `lib/services/` patterns. Consider a shared `packages/bc-catalog/` helper package.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Core pattern mirrors `apps/duplicator/` — copy `lib/auth.ts`, `proxy.ts`, `lib/security.ts` directly.

**Start with:** `lib/services/product-clone.ts` — function that accepts a full product object and returns a `CreateProductPayload` ready for POST.

---

### 25. Size Chart Builder

**`apps/size-charts/`** | Cloudflare Workers + D1 | Free (3 charts) · $9/mo Pro (unlimited, per-product assignment)

**Purpose:** Create reusable size charts (tables with measurement rows and column headers) and assign them to products. The chart renders on the PDP as an expandable panel or modal via a BC Widget. Merchants currently manage size charts as HTML blobs inside product descriptions or custom fields — this app gives them a structured editor.

**BigCommerce APIs:**
- `GET /v3/catalog/products?limit=50` — product browser for assignment
- `POST /v3/catalog/products/{id}/metafields` — store chart assignment as metafield
- `GET /v3/catalog/products/{id}/metafields` — read existing assignment
- `POST /v3/content/widget-templates` — register size chart widget
- `POST /v3/content/widgets` — place widget on PDP

**D1 Schema:**
```sql
CREATE TABLE size_charts (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  headers TEXT NOT NULL,   -- JSON: ["Size", "Chest (in)", "Waist (in)", "Hip (in)"]
  rows TEXT NOT NULL,      -- JSON: [["XS", "34", "26", "36"], ...]
  notes TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE chart_assignments (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  chart_id TEXT NOT NULL REFERENCES size_charts(id),
  product_id INTEGER NOT NULL,
  UNIQUE(store_hash, product_id)
);
```

**Screens:**
- Chart library — list of saved charts with row/column count, name, edit/duplicate/delete, "Assign to products" button
- Chart editor — column header inputs, drag-to-reorder rows, add/remove rows and columns, live table preview
- Product assignment — multi-select product picker to assign a chart to multiple products at once
- PDP preview — shows how the chart renders in the widget modal

**Webhooks:** None.

**Implementation notes:**
- Chart assignment is stored both in D1 (`chart_assignments`) and as a BC product metafield (`namespace: "arcanepillar_sizechart"`, `key: "chart_id"`, `value: {chartId}`). The metafield is what the widget reads at storefront time — it calls `/api/charts/{chartId}/public` on the app server to fetch the chart rows. This is the one case where the app is called at storefront render time; use `Cache-Control: public, max-age=300` on that route.
- The widget renders a "Size Guide" link below the product options. On click, opens a modal with the chart table. The widget template is a single Handlebars template; the chart data is fetched client-side by the widget script rather than baked into the widget payload (charts can be large).

**Monorepo fit:** Workers + Hyperdrive + Postgres. Widget pattern from `apps/widgets/`. One storefront runtime route (chart data fetch) — document the caching rule.

**Start with:** `lib/services/charts.ts` — D1 CRUD helpers for size_charts and chart_assignments tables.

---

### 26. Bulk Category Reassignment

**`apps/category-reassign/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** Mass-move or mass-add products to categories. BC's default UI requires editing each product individually. This app lets merchants select multiple products (by filter: category, brand, keyword, SKU range) and add or remove them from one or more categories in a single action. Essential after catalog imports or restructures.

**BigCommerce APIs:**
- `GET /v3/catalog/products?categories:in={id}&limit=50` — products in a category (paginated)
- `GET /v3/catalog/categories?limit=250` — full category tree for picker
- `PUT /v3/catalog/products/{id}` — update `categories` array on each product

**D1 Schema:** None. All state is derived from BC.

**Screens:**
- Source filter — filter products by current category, brand, SKU prefix, or keyword; paginated table with checkboxes; "Select all matching" option
- Action picker — choose "Add to category" or "Remove from category", then pick target category from a tree picker
- Confirmation and progress — shows count of products to update, runs updates in batches of 10 with live progress bar, error log for any failed updates

**Webhooks:** None.

**Implementation notes:**
- BC's `categories` field on a product is an array of category IDs. To add a category, fetch the current `categories` array, append the new ID, and PUT. To remove, filter out the target ID. Never overwrite the whole array without first reading it — other categories would be lost.
- Batch updates: run `PUT` requests 10 at a time with `Promise.all` to stay well below BC's API rate limit. Insert a 200ms delay between batches.
- The category tree picker: render BC categories as an indented tree using the `parent_id` field to build the hierarchy. Use a recursive component. Allow selecting any node (leaf or branch).

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/categories.ts` — fetch and build the full category tree from BC's flat `parent_id` list.

---

### 27. Channel Assignment Manager

**`apps/channel-assign/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** Bulk assign or unassign products to BC sales channels (storefronts). When a merchant adds a new channel, they need to assign their catalog to it — BC provides no bulk tool for this. This app lets merchants select products by category, brand, or filter and assign them to one or more channels in bulk.

**BigCommerce APIs:**
- `GET /v3/channels` — list of channels
- `GET /v3/catalog/products?limit=50` — product browser with filters
- `PUT /v3/catalog/products/{id}/channels` — channel assignment per product (array of channel IDs)
- `GET /v3/catalog/products/{id}/channels` — current channel assignments per product

**D1 Schema:** None.

**Screens:**
- Channel selector — choose target channel(s) from a multi-select (shows channel name and type)
- Product filter — filter by category, brand, keyword; paginated table with checkboxes
- Action — "Assign selected to channels" or "Remove selected from channels" with confirmation modal and progress bar

**Webhooks:** None.

**Implementation notes:**
- The channel assignment endpoint is `PUT /v3/catalog/products/{id}/channels` with body `{ channel_ids: [1, 2, 3] }`. This replaces the full assignment list, so fetch current assignments first and merge. For a "remove" action, filter out the target channel; for "add", append the channel.
- Multi-channel merge: if assigning 100 products to channel 3, fetch current assignments for all 100 in parallel (or in batches of 20), then PUT the merged array for each. This is the most API-intensive part — cache channel assignment reads for 30 seconds per product.
- Show a "currently assigned to" column in the product table so merchants can see existing assignments before acting.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `app/api/bc/channel-assign/route.ts` — POST handler that accepts `{ productIds, channelIds, action: 'add' | 'remove' }` and runs the merge-and-PUT loop.

---

### 28. Shared Option Set Manager

**`apps/option-sets/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** Create, edit, and mass-assign BC shared option sets (reusable product options like size, colour, material) to products. BC's native UI for option sets is buried and clunky — it does not show which products use each set. This app adds a clear option set library with product counts, mass-assignment, and the ability to clone option sets.

**BigCommerce APIs:**
- `GET /v3/catalog/options` — shared option set list
- `POST /v3/catalog/options` — create option set
- `PUT /v3/catalog/options/{id}` — update
- `DELETE /v3/catalog/options/{id}` — delete
- `GET /v3/catalog/options/{id}/values` — option values
- `POST /v3/catalog/options/{id}/values` — add values
- `GET /v3/catalog/products?include=options&limit=50` — find products using an option set
- `POST /v3/catalog/products/{id}/options` — assign option set to product

**D1 Schema:** None.

**Screens:**
- Option set library — list with option name, type (dropdown/radio/swatch), value count, product usage count, edit/clone/delete
- Option set editor — name, display type selector, values list with drag-to-reorder, add/remove values, swatch colour input per value
- Mass assign — select an option set, search/filter products, multi-select products, "Assign to selected" button

**Webhooks:** None.

**Implementation notes:**
- "Product usage count" requires fetching all products with `include=options` and counting how many reference each option set ID. This is a O(products) scan — paginate and count client-side. Cache the result for the session.
- Clone: `POST /v3/catalog/options` with the same fields as the source, then `POST /v3/catalog/options/{newId}/values` for each value from the source. A true deep-copy.
- Mass assign: `POST /v3/catalog/products/{id}/options` with `{ option_id: X }` — this links an existing option set to a product without duplicating it.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/options.ts` — typed wrappers for option set CRUD and value management.

---

### 29. Geolocation Redirector

**`apps/geo-redirect/`** | Cloudflare Workers + D1 (admin app) + separate CF Edge Worker (enforcement) | Free (1 rule) · $14/mo Pro (unlimited rules, bypass cookie)

**Purpose:** Redirect storefront visitors to the correct BC channel based on their country or region. The merchant configures country → channel mappings in a BC-embedded admin app. A separate Cloudflare Worker running on the storefront domain reads the config and applies redirects at the network edge before the page is served.

**BigCommerce APIs:**
- `GET /v3/channels` — list channels and their storefront URLs
- `GET /v2/store` — store default channel info

**D1 Schema:**
```sql
CREATE TABLE geo_rules (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  country_code TEXT NOT NULL,  -- ISO 3166-1 alpha-2
  channel_id INTEGER NOT NULL,
  channel_url TEXT NOT NULL,
  redirect_type TEXT NOT NULL DEFAULT '302',
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
```

**Screens:**
- Rules list — country flag + name, target channel name + URL, redirect type, active toggle, sort order
- Rule form — country picker (searchable by name or ISO code), channel selector (from BC), redirect type (301/302)
- Edge worker setup guide — instructions for deploying the companion edge worker on the storefront domain and providing the config endpoint URL

**Webhooks:** None.

**Implementation notes:**
- **Monorepo deviation:** This app requires two deployments — the BC embedded admin app (standard pattern) and a separate CF Edge Worker that runs on the merchant's storefront domain (outside the monorepo standard). The edge worker is a standalone `workers/geo-redirect-edge/` directory at the monorepo root (outside `apps/`). It is deployed separately with its own `wrangler.toml`.
- The edge worker reads the active rules for the store by calling `/api/geo/rules/public?store={hash}` on the admin app, caches the response in CF KV for 5 minutes, and applies redirects using `request.cf.country` (available in CF Workers runtime natively — no external GeoIP needed).
- Bypass cookie: set `geo_bypass=1` for visitors who manually navigate back to their preferred channel. The edge worker checks for this cookie and skips redirect. Configurable expiry.
- The admin app itself is a standard Workers + Hyperdrive + Postgres embed — only the edge worker is the deviation.

**Start with:** `app/api/geo/rules/public/route.ts` — public (no auth) route that returns active rules for a store hash, used by the edge worker.

---

### 30. Store Changelog

**`apps/store-changelog/`** | Cloudflare Workers + D1 | Free (30-day log) · $9/mo Pro (unlimited history, CSV export, filtering)

**Purpose:** Automatically log meaningful store changes — product price edits, new products, category changes, page edits — by consuming BC webhooks and building a human-readable activity feed. Gives merchant teams an audit trail of "who changed what and when" without needing to dig through BC's sparse event history. The changelog is visible inside the BC admin embed.

**BigCommerce APIs (Webhooks):**
- `store/product/updated` — product edits
- `store/product/created` — new products
- `store/product/deleted` — deleted products
- `store/category/created`, `store/category/updated`, `store/category/deleted`
- `store/page/created`, `store/page/updated`, `store/page/deleted`
- `store/order/statusUpdated` — order status changes

**D1 Schema:**
```sql
CREATE TABLE changelog_events (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  event_type TEXT NOT NULL,       -- 'product.updated' | 'product.created' | etc.
  resource_id TEXT NOT NULL,
  resource_name TEXT,             -- resolved via BC API after webhook receipt
  summary TEXT NOT NULL,          -- human-readable: "Price changed from $49 to $39"
  raw_payload TEXT,               -- JSON of BC webhook payload
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX idx_changelog ON changelog_events (store_hash, created_at DESC);
```

**Screens:**
- Activity feed — reverse-chronological list of events; event icon per type (product/category/page/order), resource name with BC admin deep-link, summary text, timestamp (relative + absolute on hover)
- Filter bar — event type multi-select, date range picker, resource name search
- CSV export (Pro) — download full log as CSV

**Webhooks:** This app is webhook-driven. Register webhooks for all event types above via `POST /v3/hooks` on install. The webhook receiver is `app/api/webhooks/route.ts` — validate BC HMAC signature, then resolve the resource name via a secondary BC API call and insert into D1.

**Implementation notes:**
- BC webhooks do not include the resource's human-readable name — only the ID. After receiving a webhook, make a secondary BC API call to resolve the name (`GET /v3/catalog/products/{id}` → `name`, etc.) and store it in `resource_name`. Do this asynchronously using a CF Worker queue or simply inline (CF Workers have a 30-second execution window — sufficient for one extra API call).
- For `product.updated`: to generate a useful summary ("Price changed from $49 to $39"), you need to store the previous state. Before updating, fetch the current product and compare with the incoming webhook's data. This requires a `previous_state` snapshot approach — store a lightweight product snapshot in D1 keyed by `product_id`.
- Register webhooks on `app/api/load` (after install). Check for existing webhooks before registering to avoid duplicates.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Webhook registration pattern same as Railway apps but running on CF Workers. Webhook HMAC validation lives in `lib/webhook-verify.ts` — same logic as Railway apps, just a different runtime.

**Start with:** `lib/webhook-handlers/` directory — one file per resource type, each accepting a BC webhook payload and returning a `{ summary, resourceName }` string pair.

---

## Difficulty: Medium

---

### 31. Bulk Price Editor

**`apps/bulk-pricing/`** | Cloudflare Workers + D1 | Free (up to 50 products) · $19/mo Pro (unlimited, scheduled runs, CSV import)

**Purpose:** Apply price changes across the catalog in bulk. Merchants select products by category, brand, or filter, then choose a rule — percentage increase/decrease, fixed amount adjustment, or set to a specific price — and preview the changes before applying. Pro adds CSV import for externally-managed pricing and scheduled price runs (e.g. activate sale prices on Friday, revert Sunday).

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants&limit=50` — paginated product browser with current prices
- `PUT /v3/catalog/products/{id}` — update `price`, `sale_price`, `retail_price`
- `PUT /v3/catalog/products/{id}/variants/{variantId}` — update variant-level prices
- `GET /v3/catalog/categories`, `GET /v3/catalog/brands` — filter options

**D1 Schema:**
```sql
CREATE TABLE price_run_log (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  rule_type TEXT NOT NULL,     -- 'percent' | 'fixed' | 'set' | 'csv'
  rule_value TEXT NOT NULL,    -- JSON: { "field": "sale_price", "amount": -10, "unit": "percent" }
  product_count INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_summary TEXT,
  run_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Product selector — filter by category/brand/keyword, paginated table with current price visible, select all / deselect
- Rule builder — price field (base / sale / retail), rule type (% / fixed / set), value input, rounding selector (nearest $1, $0.99, none)
- Preview table — product name, current price → new price diff for every selected product before committing
- Run history — past runs with rule summary, product count, status, timestamp

**Webhooks:** None.

**Implementation notes:**
- Apply updates in batches of 10 with `Promise.all`, insert 200ms delay between batches to respect BC rate limits. Track progress in D1 `price_run_log` and stream progress back to the client.
- For variant-level pricing: if a product has `price_hidden_in_catalog` variants with their own prices, update each variant individually. Only update the base product price if the product has no variant-level overrides (check `overrides_on_variants_for_price` field).
- Rounding: apply after computing the new price. "Nearest $0.99" means `Math.floor(price) + 0.99`. Build this as a pure `roundPrice(value, rule)` utility.
- CSV import (Pro): expect columns `sku, new_price, new_sale_price`. Match by SKU to product/variant IDs before applying.

**Monorepo fit:** Workers + Hyperdrive + Postgres. No webhooks, no background jobs needed — batch updates run synchronously in the route handler within CF's 30-second CPU limit for typical catalog sizes.

**Start with:** `lib/price-rules.ts` — pure functions: `applyRule(currentPrice, rule) → newPrice` and `roundPrice(price, rounding) → price`.

---

### 32. Metafields Manager

**`apps/metafields/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** A unified CRUD interface for BC metafields across all supported resources — products, variants, categories, customers, orders, brands, and pages. BC exposes metafields via a consistent API pattern but provides zero admin UI for them. Developers and technical merchants end up managing metafields via raw API calls. This app replaces that with a browsable namespace/key tree.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}/metafields`
- `POST /v3/catalog/products/{id}/metafields`
- `PUT /v3/catalog/products/{id}/metafields/{id}`
- `DELETE /v3/catalog/products/{id}/metafields/{id}`
- Same pattern for: `/variants/`, `/categories/`, `/brands/`, `/orders/`, `/customers/`, `/pages/`

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Resource browser — tabs per resource type (Products / Categories / Orders / Customers / Brands / Pages); search by ID or name within each
- Metafield table — namespace, key, value (truncated), permission set, edit/delete per row
- Create / edit form — namespace input, key input, value input (auto-detect JSON and render formatted), permission set selector (`app_only` / `read` / `write`)
- Bulk delete — select multiple by namespace, confirm and delete

**Webhooks:** None.

**Implementation notes:**
- The BC metafield API is identical across resource types — only the URL prefix changes. Build a single `lib/services/metafields.ts` that accepts a `resource` enum and `resourceId` and returns typed CRUD functions. This avoids duplicating logic for each resource type.
- `permission_set: "app_only"` metafields are only visible to the app that created them. Surface this distinction clearly — many merchants create metafields for theme use and need `write` permission. Default to `write` in the create form.
- Value display: detect if the value is a valid JSON string and render it as formatted/collapsible JSON in the table. Otherwise render as plain text.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/metafields.ts` — generic CRUD factory that accepts `{ resource, resourceId, accessToken, storeHash }`.

---

### 33. SEO Bulk Editor

**`apps/seo-editor/`** | Cloudflare Workers (no D1) | Free (up to 50 items) · $19/mo Pro (unlimited, find+replace, CSV)

**Purpose:** Mass-edit SEO meta titles, meta descriptions, URL slugs, and Open Graph fields across products, categories, and pages in a single spreadsheet-style UI. Merchants currently edit these fields one product at a time. Pro adds a find-and-replace tool (e.g. replace "Cheap" with "Affordable" across all meta titles) and CSV round-trip export/import.

**BigCommerce APIs:**
- `GET /v3/catalog/products?limit=50` — paginated product list with SEO fields
- `PUT /v3/catalog/products/{id}` — update `page_title`, `meta_description`, `custom_url.url`
- `GET /v3/catalog/categories`, `PUT /v3/catalog/categories/{id}` — category SEO fields
- `GET /v2/pages`, `PUT /v2/pages/{id}` — page SEO fields

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Resource tabs — Products / Categories / Pages with row counts
- Editable table — resource name, current meta title (editable inline), meta description (editable inline), URL slug (editable inline), character count badges (red if over 60/160 limits)
- Find + Replace (Pro) — field selector, search string, replacement string, preview matches, apply
- CSV export / import (Pro) — `id, name, page_title, meta_description, url_slug`

**Webhooks:** None.

**Implementation notes:**
- Inline editing: each cell uses a `contenteditable` div or controlled `<input>`. Dirty-track which rows have unsaved changes. Surface a floating "Save X changes" button that batches all dirty rows into parallel `PUT` requests.
- Character count validation: meta titles over 60 characters and meta descriptions over 160 characters get a red badge. Do not block saving — just warn. This is a recommendation, not a hard rule.
- URL slug edit: BC validates slugs server-side (no spaces, no special characters). Surface BC's validation error message inline on the row rather than in a toast.
- Find+replace preview: highlight matched substrings in the affected cells before the merchant confirms.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/seo.ts` — typed fetch/update helpers for products, categories, and pages that return a normalised `SeoResource` type.

---

### 34. Script Manager

**`apps/script-manager/`** | Cloudflare Workers + D1 | Free (read-only) · $14/mo Pro (create/edit/delete, categories, enable/disable)

**Purpose:** A proper management UI for all BC storefront scripts. BC's Script Manager in the admin panel shows scripts in a plain list with no categorisation, no enable/disable toggle, and no version history. This app adds categorisation (Analytics / Marketing / Support / Custom), enable/disable without deletion, code editor with syntax highlighting, and a description field per script.

**BigCommerce APIs:**
- `GET /v3/content/scripts` — list all scripts with metadata
- `POST /v3/content/scripts` — create new script
- `PUT /v3/content/scripts/{uuid}` — update (Pro)
- `DELETE /v3/content/scripts/{uuid}` — delete (Pro)

**D1 Schema:**
```sql
CREATE TABLE script_metadata (
  script_uuid TEXT NOT NULL,
  store_hash TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'custom',  -- 'analytics' | 'marketing' | 'support' | 'custom'
  description TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  PRIMARY KEY (script_uuid, store_hash)
);
```

**Screens:**
- Script list — name, category badge, location (head/footer/all pages), load method (async/defer), enabled toggle, edit/delete actions, last-modified date
- Script editor (Pro) — name input, category selector, location/load method selectors, Monaco or CodeMirror code editor with JS syntax highlighting, description textarea
- Filter bar — category filter, location filter, search by name

**Webhooks:** None.

**Implementation notes:**
- The "enabled" toggle does not exist in BC's Script API. Simulate it: when disabled, `PUT` the script with an empty `src` or wrap the script body in a comment block. On re-enable, restore the original. Store the original body in D1 `script_metadata` so it can be restored. Alternatively, store the original `html` and on disable set `html` to `<!-- disabled -->`.
- D1 stores supplementary metadata only. The source of truth for script existence is BC. On app load, sync D1 by fetching all BC scripts and upserting their UUIDs into D1 with defaults for any missing metadata rows.
- Code editor: use `@monaco-editor/react` (lazy-loaded). It adds ~2MB to the bundle — code-split it behind the edit modal.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Partial sync pattern (BC is source of truth, D1 stores enrichment) — document this pattern in `knowledge/platform/` if reused elsewhere.

**Start with:** `lib/services/scripts.ts` — typed wrappers for the BC Scripts API plus D1 metadata sync logic.

---

### 35. Blog Post Scheduler

**`apps/blog-scheduler/`** | Cloudflare Workers + D1 | Free (3 scheduled posts) · $9/mo Pro (unlimited, recurring schedule)

**Purpose:** Schedule BC blog posts to publish and unpublish at specific times. BC has no native scheduling — posts are either published or draft with no time-based automation. This app stores a schedule in D1 and uses a Cloudflare Cron Trigger to flip post visibility at the configured time.

**BigCommerce APIs:**
- `GET /v2/blog/posts` — list all posts with current status
- `PUT /v2/blog/posts/{id}` — update `is_published` to publish or unpublish

**D1 Schema:**
```sql
CREATE TABLE post_schedules (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  post_title TEXT NOT NULL,
  action TEXT NOT NULL,       -- 'publish' | 'unpublish'
  scheduled_at INTEGER NOT NULL,
  executed_at INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'done' | 'failed'
  error_message TEXT
);
```

**Screens:**
- Post browser — all blog posts with status (Published / Draft), schedule count badge, "Schedule" button per post
- Schedule form — action toggle (Publish / Unpublish), date + time picker (respects store timezone), recurring option (Pro: daily/weekly/monthly)
- Schedule list — upcoming schedules sorted by time, past executions with status, cancel pending schedule

**Webhooks:** None. Cron Trigger runs every 5 minutes (`*/5 * * * *`) to execute due schedules.

**Implementation notes:**
- The Cron Trigger handler: `SELECT * FROM post_schedules WHERE status = 'pending' AND scheduled_at <= unixepoch()`. For each result, call `PUT /v2/blog/posts/{id}` with the appropriate `is_published` value, then update `status = 'done'` and `executed_at`. On API error, set `status = 'failed'` and store the error message.
- Store timezone: fetch `GET /v2/store` for `timezone.name` and use it to display scheduled times in the merchant's local time. Store `scheduled_at` as UTC epoch in D1.
- BC Blog API returns all posts regardless of published status — use `?is_published=false` to filter to drafts for the "schedule to publish" action.

**Monorepo fit:** Workers + Hyperdrive + Postgres + Cron Trigger. Same Cron pattern as apps 2 and 11.

**Start with:** `app/api/cron/route.ts` — the Cron Trigger handler that queries pending schedules and executes them.

---

### 36. Theme Settings Manager

**`apps/theme-settings/`** | Railway + Postgres | Free (3 snapshots) · $14/mo Pro (unlimited, diff view, restore)

**Purpose:** Save, compare, and restore BC theme configuration snapshots. When merchants change theme settings (fonts, colours, spacing) and break their storefront, they have no way to roll back without manual notes. This app takes named snapshots of all theme settings and allows one-click restore. Pro adds a visual diff between two snapshots.

**BigCommerce APIs:**
- `GET /v3/themes` — list installed themes
- `GET /v3/themes/{uuid}/configurations` — get all theme config variations
- `GET /v3/themes/{uuid}/configurations/active` — current active theme settings
- `POST /v3/themes/{uuid}/configurations` — create a new configuration (restore)
- `POST /v3/themes/actions/activate` — activate a configuration

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ThemeSnapshot {
  id          String   @id @default(cuid())
  storeHash   String
  themeUuid   String
  themeName   String
  label       String
  payload     Json
  createdAt   DateTime @default(now())
}
```

**Screens:**
- Snapshot list — theme name, snapshot label, date/time, "Restore" button, "Diff" button (Pro), delete
- Create snapshot — name input, one-click capture of current active theme settings
- Diff view (Pro) — side-by-side JSON diff of two snapshots with changed keys highlighted
- Restore confirmation — shows what will change before applying

**Webhooks:** None.

**Implementation notes:**
- Theme configurations in BC are versioned — `POST /v3/themes/{uuid}/configurations` creates a new version; `POST /v3/themes/actions/activate` with `{ variation_id }` activates it. Do not overwrite the current configuration — always create a new one.
- Snapshot payload is the full JSON response from `GET /v3/themes/{uuid}/configurations/active` — store it in a Postgres `Json` column through Drizzle.
- Diff view: use `jsondiffpatch` library to generate a structured diff. Render added keys in green, removed in red, changed in yellow. Flatten nested theme setting keys for readability.
- Railway is chosen over CF here because snapshots can be large (50–200 KB of JSON per theme) and Postgres handles `Json` columns with efficient querying.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. `lib/auth.ts`, `proxy.ts`, `lib/db-runtime.ts` from duplicator.

**Start with:** `lib/services/theme-snapshots.ts` — BC API helpers for fetching current theme config and activating a saved snapshot.

---

### 37. Order Export

**`apps/order-export/`** | Cloudflare Workers + D1 | Free (last 30 days, default fields) · $14/mo Pro (custom date range, custom field mapping, scheduled exports)

**Purpose:** Export orders as CSV or XLSX with full control over which fields are included and how they are named. BC's built-in order export has a fixed set of fields and no scheduling. This app adds a configurable field mapper, saved export profiles, and Pro scheduled exports (daily/weekly CSV delivered to an email or SFTP endpoint).

**BigCommerce APIs:**
- `GET /v2/orders?min_date_created={}&max_date_created={}&limit=50` — paginated orders
- `GET /v2/orders/{id}/products` — line items per order
- `GET /v2/orders/{id}/shipping_addresses` — shipping address per order
- `GET /v2/orders/{id}/coupons` — coupon usage per order

**D1 Schema:**
```sql
CREATE TABLE export_profiles (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  fields TEXT NOT NULL,           -- JSON array of { source_field, column_name }
  date_range_days INTEGER,
  delivery_email TEXT,
  schedule_cron TEXT,             -- null = manual only
  last_exported_at INTEGER
);
```

**Screens:**
- Export profiles — list of saved profiles with name, field count, schedule status, "Run now" button, edit/delete
- Profile editor — field multi-select with drag-to-reorder and custom column name override, date range selector, output format (CSV / XLSX), optional scheduled delivery config (Pro)
- Export history — past export runs with timestamp, row count, download link (file stored in CF R2 for 24h), status

**Webhooks:** None. Scheduled exports use a Cron Trigger (`0 6 * * *` for daily).

**Implementation notes:**
- The BC Orders API requires a separate request for line items, shipping, and coupons per order. For large exports, this means N×3 extra requests. Batch these: group 10 orders at a time and fetch their detail in parallel, then move to the next batch.
- Streaming: for exports over 500 orders, stream the CSV row by row as a `TransformStream` response so the browser triggers a download without waiting for the full generation.
- XLSX output: use `xlsx` (SheetJS community edition). Generate the workbook server-side, return as `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
- Field mapping: source fields are normalised BC order/line-item keys. Column names are merchant-configurable (e.g. rename `billing_address.first_name` to `Customer First Name` for their 3PL).

**Monorepo fit:** Workers + Hyperdrive + Postgres + R2 + optional Cron Trigger.

**Start with:** `lib/exporters/orders.ts` — function that accepts a date range and field map, fetches all orders with detail, and returns an array of flat row objects.

---

### 38. Order Tagger

**`apps/order-tagger/`** | Railway + Postgres | Free (3 rules) · $19/mo Pro (unlimited rules, multi-tag, tag history)

**Purpose:** Automatically tag orders by writing structured data to BC order metafields based on configurable rules — order value thresholds, specific SKUs, customer group, payment method, or shipping zone. Tags make orders filterable and searchable in the order list and are readable by other tools (3PLs, ERPs) via BC metafields.

**BigCommerce APIs:**
- `store/order/statusUpdated` webhook — trigger rule evaluation on new/updated orders
- `GET /v2/orders/{id}` — full order details for rule evaluation
- `GET /v2/orders/{id}/products` — line items for SKU-based rules
- `POST /v2/orders/{id}/metafields` — write tag values
- `GET /v2/orders/{id}/metafields` — read existing tags

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model TagRule {
  id          String   @id @default(cuid())
  storeHash   String
  name        String
  tag         String
  conditions  Json     // [{ field, operator, value }]
  active      Boolean  @default(true)
  createdAt   DateTime @default(now())
}

model TagEvent {
  id        String   @id @default(cuid())
  storeHash String
  orderId   Int
  tag       String
  ruleId    String
  appliedAt DateTime @default(now())
}
```

**Screens:**
- Rule builder — rule name, tag string to apply, condition rows (`order_total > 200`, `sku contains "BULK"`, `customer_group = "Wholesale"`), active toggle
- Rule list — rule name, tag, condition summary, match count (from TagEvent), active toggle, edit/delete
- Tag history — searchable log of which orders received which tags and which rule triggered it

**Webhooks:** `store/order/statusUpdated` — evaluate all active rules against the new/updated order and write tags to order metafields.

**Implementation notes:**
- Condition evaluation: build a rule engine in `lib/rule-engine.ts`. Each condition is `{ field: string, operator: 'gt'|'lt'|'eq'|'contains'|'in', value: string|number }`. Evaluate all conditions in a rule with AND logic (all must match). Multiple rules apply independently (each can tag the same order).
- Metafield namespace: `arcanepillar_ordertags`. Write one metafield per tag (not one metafield with all tags) so each tag can be removed independently.
- Railway is chosen over CF because rule evaluation runs inside a webhook handler that may need to make multiple downstream BC API calls (order detail + line items) before writing — Railway's long-lived process handles this cleanly.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Add webhook registration to `app/api/load/route.ts`.

**Start with:** `lib/rule-engine.ts` — pure function `evaluateRule(rule, order) → boolean`.

---

### 39. Custom Order Statuses

**`apps/order-statuses/`** | Railway + Postgres | Free (read-only view) · $19/mo Pro (create custom statuses, webhook automation)

**Purpose:** Extend BC's fixed order status list with custom internal statuses stored in metafields, and build an automation layer that transitions orders through a visual pipeline. BC has ~16 fixed statuses and no ability to add custom ones. This app adds a Kanban-style order pipeline where merchants define stages (e.g. "Awaiting Artwork", "In Production", "Quality Check") on top of BC's standard flow.

**BigCommerce APIs:**
- `GET /v2/orders?status_id={}&limit=50` — orders in a BC status
- `GET /v2/orders/{id}` — order detail
- `PUT /v2/orders/{id}` — update BC status when transitioning to a terminal BC stage
- `GET /v2/orders/{id}/metafields`, `POST /v2/orders/{id}/metafields`, `PUT /v2/orders/{id}/metafields/{id}` — store custom stage

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model CustomStage {
  id            String   @id @default(cuid())
  storeHash     String
  name          String
  colour        String   @default("#6366f1")
  sortOrder     Int
  mapsToStatus  Int?     // BC status_id to set when order enters this stage
  active        Boolean  @default(true)
}

model StageTransition {
  id         String   @id @default(cuid())
  storeHash  String
  orderId    Int
  fromStage  String?
  toStage    String
  movedAt    DateTime @default(now())
  movedBy    String
}
```

**Screens:**
- Pipeline builder — drag-to-reorder custom stages, colour picker per stage, optional BC status mapping, add/remove stages
- Kanban board — columns per custom stage, order cards showing order number, customer name, total, age in stage; drag cards between columns to transition
- Transition log — per-order audit of all stage transitions with timestamps and user identity

**Webhooks:** `store/order/created` — auto-place new orders into the first custom stage.

**Implementation notes:**
- Custom stage is stored as BC order metafield (`namespace: "arcanepillar_pipeline"`, `key: "stage_id"`). The Kanban board fetches orders for each BC status bucket, then reads their metafields to group them by custom stage client-side.
- When dragging an order to a stage that has a `mapsToStatus` BC mapping, also `PUT /v2/orders/{id}` to update the native BC status. This keeps BC reporting accurate.
- Drag-and-drop: use `@dnd-kit/core` — same library as Variant Image Mapper. Add this as a shared `@arcane/ui` dependency if not already there.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/pipeline.ts` — fetch all orders for a store and enrich with custom stage data from metafields.

---

### 40. Tax Exemption Manager

**`apps/tax-exemption/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (manual lookup) · $29/mo Pro (certificate upload, auto-apply, bulk import)

**Purpose:** Manage tax-exempt B2B customers. Merchants collect exemption certificates, verify them, and need a reliable way to apply zero-rate tax to those customers at checkout. This app stores exemption records, links them to BC customer accounts, and injects a checkout script that applies a zero-rate tax class or coupon to qualifying customers.

**BigCommerce APIs:**
- `GET /v3/customers?email:in={email}` — look up customer by email
- `PUT /v3/customers/{id}` — update customer to set exempt tax class
- `GET /v2/tax/classes` — available tax classes to map exemptions
- `POST /v3/content/scripts` — inject checkout exemption script

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model TaxExemption {
  id              String    @id @default(cuid())
  storeHash       String
  customerId      Int
  customerEmail   String
  exemptionType   String    // 'resale' | 'nonprofit' | 'government' | 'other'
  certificateUrl  String?   // R2 URL
  validFrom       DateTime
  validUntil      DateTime?
  status          String    @default("pending")  // pending | approved | expired | revoked
  notes           String?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
}
```

**Screens:**
- Exemption list — customer name/email, exemption type, certificate status badge, valid date range, approve/revoke actions
- Exemption form — customer lookup by email, exemption type, certificate upload (PDF/image → R2), validity dates, notes
- Bulk import (Pro) — CSV `customer_email, exemption_type, valid_until` for importing existing records
- Customer lookup — search customers and view their exemption status before an order

**Webhooks:** None.

**Implementation notes:**
- Tax application strategy: when a record is approved, set the customer's `tax_exempt_category` in BC via `PUT /v3/customers/{id}` with the appropriate tax class ID from BC's tax classes list. This is the cleanest approach — it works without checkout script injection.
- Certificate upload: pre-signed R2 upload (same pattern as apps 19 and 40). Store the R2 public URL in `certificateUrl`.
- Expiry enforcement: a daily Railway cron job (`0 1 * * *`) checks for exemptions where `validUntil < now()` and sets `status = 'expired'`, then removes the tax class override on the BC customer record.
- R2 is chosen for certificate storage because PDFs are binary assets that should not be stored in Postgres.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. Certificate upload pattern same as app 19.

**Start with:** `lib/services/exemptions.ts` — CRUD helpers plus `applyExemption(customerId)` and `revokeExemption(customerId)` that update the BC customer tax class.

---

### 41. Customer Importer

**`apps/customer-importer/`** | Railway + Postgres | Free (up to 50 customers) · $19/mo Pro (unlimited, field mapping, customer groups)

**Purpose:** Bulk create BC customer accounts from a CSV file. Common after migrating from another platform or after collecting customer data in an external system. The app validates the CSV, maps columns to BC fields, previews the import, and processes creation in the background with a progress log.

**BigCommerce APIs:**
- `POST /v3/customers` — create customers (accepts array of up to 10)
- `GET /v3/customer-groups` — group list for group assignment (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ImportJob {
  id           String   @id @default(cuid())
  storeHash    String
  filename     String
  totalRows    Int
  processed    Int      @default(0)
  succeeded    Int      @default(0)
  failed       Int      @default(0)
  status       String   @default("pending")  // pending | running | done | failed
  errorLog     Json?    // array of { row, email, error }
  createdAt    DateTime @default(now())
  completedAt  DateTime?
}
```

**Screens:**
- Upload — CSV file picker, column detection preview showing first 5 rows
- Column mapper — map detected CSV columns to BC fields (`email`, `first_name`, `last_name`, `phone`, `company`, `password`, `customer_group_id`). Required: `email`. Mark unmapped columns as "Skip".
- Preview — validation summary: valid row count, error rows (duplicate emails, malformed data), option to skip errors and import valid rows only
- Progress — live progress bar showing processed/total, succeeded/failed counts, real-time error log table
- History — past import jobs with filename, row counts, status, download error log

**Webhooks:** None.

**Implementation notes:**
- Background processing: for imports over 50 rows, kick off a background job using Railway's long-lived process. The route handler starts the job, stores the `ImportJob` ID in Postgres, and returns immediately. The client polls `GET /api/import/{jobId}/status` every 2 seconds.
- BC `POST /v3/customers` accepts batches of up to 10 customers. Chunk the validated rows into groups of 10 and POST each group. Partial failures: BC returns a 207 with per-record results — parse this and log individual failures.
- Duplicate detection: before importing, build a Set of existing customer emails via `GET /v3/customers?email:in={batch}` per 10-email batch. Flag duplicates in the preview step.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/customer-import.ts` — `validateRow(row, fieldMap)` and `importBatch(customers[], accessToken)` functions.

---

### 42. Inventory Alerts

**`apps/inventory-alerts/`** | Railway + Postgres | Free (1 threshold rule, email) · $19/mo Pro (unlimited rules, Slack/webhook delivery, per-SKU overrides)

**Purpose:** Send low-stock and out-of-stock notifications to the merchant or their team when inventory levels cross a threshold. Driven by BC inventory webhooks. Supports global thresholds, per-product overrides (Pro), and multiple delivery channels (email, Slack webhook, custom HTTP webhook).

**BigCommerce APIs:**
- `store/product/inventory/updated` webhook — fires when any product inventory changes
- `store/product/inventory/order/updated` — fires when order causes inventory change
- `GET /v3/catalog/products/{id}` — resolve product name, current inventory for alert message
- `GET /v3/catalog/products/{id}/variants/{variantId}` — variant-level inventory

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model AlertRule {
  id             String  @id @default(cuid())
  storeHash      String
  productId      Int?    // null = global rule
  threshold      Int     @default(5)
  deliveryType   String  // 'email' | 'slack' | 'webhook'
  deliveryTarget String  // email address, Slack webhook URL, or HTTP URL
  active         Boolean @default(true)
}

model AlertEvent {
  id          String   @id @default(cuid())
  storeHash   String
  productId   Int
  variantId   Int?
  productName String
  sku         String?
  oldLevel    Int
  newLevel    Int
  threshold   Int
  sentAt      DateTime @default(now())
}
```

**Screens:**
- Alert rules — list of rules with threshold, delivery target (masked), scope (global / specific product), active toggle, edit/delete
- Add rule — threshold input, delivery type selector, delivery target input, product picker for per-product rules (Pro)
- Alert history — table of sent alerts: product name, SKU, old level → new level, threshold that triggered it, when sent

**Webhooks:** `store/product/inventory/updated` and `store/product/inventory/order/updated`.

**Implementation notes:**
- The webhook payload includes `inventory_level` and `product_id`. Load all active rules for the store from Postgres, find rules matching the product (product-specific rules override global), and evaluate `newLevel <= threshold`. If true and no alert was sent in the last 30 minutes for this product, send the alert and log to `AlertEvent`.
- The 30-minute deduplication window prevents alert spam when inventory bounces around a threshold.
- Slack delivery: POST to the merchant's incoming webhook URL with a JSON payload `{ text: "Low stock: {product} — {level} remaining" }`.
- Email delivery: use `nodemailer` or a transactional email service (Resend/Postmark). Add an `EMAIL_FROM` env var.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Add webhook registration on install.

**Start with:** `lib/webhook-handlers/inventory-updated.ts` — handler that evaluates rules and dispatches alerts.

---

### 43. Restock Notifications

**`apps/restock-notify/`** | Railway + Postgres | Free (up to 100 subscribers) · $19/mo Pro (unlimited, custom email branding, analytics)

**Purpose:** Let customers subscribe to "notify me when back in stock" alerts on out-of-stock products. When inventory is restored, the app automatically sends personalised restock emails to all subscribers for that product. The subscription widget is injected on the PDP when `inventory_level = 0`.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject "Notify me" widget on PDP
- `store/product/inventory/updated` webhook — detect when a product restocks
- `GET /v3/catalog/products/{id}` — product name and image for the email
- `GET /v3/catalog/products/{id}/images` — product image for email

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model StockSubscription {
  id          String    @id @default(cuid())
  storeHash   String
  productId   Int
  variantId   Int?
  email       String
  name        String?
  subscribedAt DateTime @default(now())
  notifiedAt  DateTime?
  active      Boolean   @default(true)
}
```

**Screens:**
- Subscription list — product name, subscriber email, subscribed date, notified date (or "Pending"), unsubscribe action
- Product filter — filter subscriptions by product, show total pending subscribers per product
- Email template (Pro) — customise subject, body with `{product_name}` and `{product_url}` placeholders, from-name override
- Analytics (Pro) — subscription count per product, notification open rate (via tracking pixel)

**Webhooks:** `store/product/inventory/updated` — when `inventory_level` transitions from `0` to `> 0`, query all active subscriptions for that product and send emails.

**Implementation notes:**
- The PDP widget script: check `window.BCData.product_attributes.stock_level === 0`. If yes, replace the "Add to Cart" button with a subscription form (email input + "Notify me" button). The form POSTs to `/api/subscribe` on the app server.
- `/api/subscribe` is a public route (no BC admin session) — it accepts `{ storeHash, productId, variantId, email }`. Rate-limit by IP using Upstash Redis or a D1 counter to prevent subscription spam.
- Email send on restock: find all `active = true` subscriptions for the product, send emails (Resend/Postmark), update `notifiedAt`, set `active = false` to prevent duplicate sends.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The `/api/subscribe` public route is a pattern deviation — document it in `docs/public-routes.md`.

**Start with:** `lib/services/subscriptions.ts` — CRUD for `StockSubscription` plus `notifySubscribers(productId, storeHash)`.

---

### 44. Pre-order Manager

**`apps/preorder/`** | Railway + Postgres | Free (3 pre-order products) · $19/mo Pro (unlimited, estimated date display, auto-publish)

**Purpose:** Mark products as available for pre-order with an estimated availability date. Injects a PDP widget showing "Pre-order — ships by {date}" and allows checkout. When inventory is restocked, the app can automatically unmark the product and notify pre-order customers. Prevents merchants from manually toggling product visibility and availability settings.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants` — product browser
- `PUT /v3/catalog/products/{id}` — set `availability` to `preorder`, update `preorder_release_date`, `preorder_message`
- `POST /v3/content/scripts` — inject PDP pre-order badge widget
- `store/product/inventory/updated` webhook — auto-unmark when inventory restored (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PreorderProduct {
  id             String    @id @default(cuid())
  storeHash      String
  productId      Int       @unique
  releaseDate    DateTime?
  customMessage  String?
  autoPublish    Boolean   @default(false)
  createdAt      DateTime  @default(now())
}
```

**Screens:**
- Pre-order product list — product name, thumbnail, release date, "In Pre-order" status badge, edit/remove
- Add pre-order — product picker (filter to `availability: disabled` or in-stock products), release date picker, custom message, auto-publish toggle (Pro)
- Dashboard stats — total products in pre-order, total pre-orders placed (from BC orders with pre-order products), upcoming release dates

**Webhooks:** `store/product/inventory/updated` — if `auto_publish = true` and inventory crosses 0→positive, call `PUT /v3/catalog/products/{id}` to set `availability: "available"` and delete the `PreorderProduct` record.

**Implementation notes:**
- BC's `availability: "preorder"` allows the product to be purchased. Set `preorder_release_date` to an ISO 8601 string and `preorder_message` to a merchant-configured string like "Ships by {date}". The app populates these from the `PreorderProduct` record.
- The PDP badge widget renders a "Pre-order" chip with the estimated date using `window.BCData.product_attributes.availability`. This is a display enhancement only — BC already handles the checkout flow for pre-order products.
- Auto-publish requires the inventory webhook. Register it on install, deregister if no products have `auto_publish = true`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/preorder.ts` — `enablePreorder(productId, config)` and `disablePreorder(productId)` functions that call BC and sync through Drizzle repositories.

---

### 45. Promotion Scheduler

**`apps/promo-scheduler/`** | Railway + Postgres | Free (3 scheduled promotions) · $19/mo Pro (unlimited, recurring, conflict detection)

**Purpose:** Schedule BC promotions and coupons to automatically activate and deactivate at specific times. Merchants currently enable promotions manually — leading to sales running too long or starting late. This app stores a schedule in Postgres and uses a Railway cron job to toggle promotion status at the configured times.

**BigCommerce APIs:**
- `GET /v3/promotions` — list all promotions with current status
- `PUT /v3/promotions/{id}` — update `status` to `enabled` or `disabled`
- `GET /v3/coupons` — coupon list
- `PUT /v3/coupons/{id}` — update coupon `enabled` flag

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PromoSchedule {
  id            String    @id @default(cuid())
  storeHash     String
  resourceType  String    // 'promotion' | 'coupon'
  resourceId    Int
  resourceName  String
  enableAt      DateTime?
  disableAt     DateTime?
  timezone      String    @default("UTC")
  status        String    @default("pending")
  lastRunAt     DateTime?
}
```

**Screens:**
- Schedule list — promotion/coupon name, enable time, disable time, current status, next action indicator (e.g. "Disables in 2h"), edit/delete
- Schedule form — promotion picker (from BC), enable datetime, disable datetime (optional), repeat rules (Pro: weekly/monthly)
- Conflict detector (Pro) — flags overlapping schedules for the same promotion or promotions affecting the same products

**Webhooks:** None. Railway cron job runs every 5 minutes.

**Implementation notes:**
- The cron job: query `PromoSchedule` records where `enableAt <= now() AND status = 'pending'` or `disableAt <= now() AND status = 'active'`. For each, call the appropriate BC API. Update `status` and `lastRunAt` after each action.
- Conflict detection (Pro): when creating a new schedule, query existing schedules for the same `resourceId` and check if their `enableAt`–`disableAt` windows overlap with the new schedule's window. Surface a warning (not a block) in the UI.
- BC `PUT /v3/promotions/{id}` requires the full promotion body — fetch current state first, then merge `{ status: 'enabled' }`. Do not use partial updates to avoid wiping other fields.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Cron via `node-cron` in a Railway background service, or a separate Railway worker process.

**Start with:** `lib/cron/promo-scheduler.ts` — the cron handler that queries and executes due schedule actions.

---

### 46. Checkout Custom Fields

**`apps/checkout-fields/`** | Cloudflare Workers + D1 | Free (1 field) · $14/mo Pro (unlimited fields, conditional display, order metafield storage)

**Purpose:** Add custom fields to BC checkout — PO numbers, delivery instructions, gift messages, VAT IDs, project codes. The fields appear in the checkout UI via the BC Checkout SDK, and submitted values are stored on the order as metafields. Merchants then see the custom field values in the Order Notes Manager app or in BC's order detail.

**BigCommerce APIs:**
- BC Checkout SDK (client-side JS) — inject field into checkout steps
- `POST /v2/orders/{id}/metafields` — store submitted field value on order
- `GET /v2/orders/{id}/metafields` — read stored values
- `POST /v3/content/scripts` — inject the Checkout SDK extension script

**D1 Schema:**
```sql
CREATE TABLE checkout_fields (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text',  -- 'text' | 'textarea' | 'checkbox' | 'select'
  placeholder TEXT,
  options TEXT,             -- JSON array for 'select' type
  required INTEGER NOT NULL DEFAULT 0,
  checkout_step TEXT NOT NULL DEFAULT 'shipping',  -- 'shipping' | 'billing' | 'payment'
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
```

**Screens:**
- Field list — label, type, required badge, checkout step, active toggle, drag-to-reorder, edit/delete
- Field form — label, type selector, placeholder, options (for select type), required toggle, step selector
- Script status — shows whether the Checkout SDK script is injected

**Webhooks:** `store/order/created` — read submitted field values from the BC order's embedded data and store in order metafields.

**Implementation notes:**
- The Checkout SDK script injects the fields into BC's React-based checkout using the `checkoutService` API. It fetches the active field config from `/api/checkout-fields/config?store={hash}` (public, cached 5 minutes) on load.
- On form submission, the Checkout SDK captures field values and stores them temporarily in `sessionStorage`. When `store/order/created` fires, the webhook handler reads the order and writes the field values as order metafields — but the timing mismatch (webhook fires after checkout completes, not immediately) means you may need a second approach: write via a post-checkout storefront script that calls `/api/checkout-fields/submit` directly.
- BC Checkout SDK requires merchant to have "Optimised One-Page Checkout" enabled. Surface this as a prerequisite check in the app's setup flow.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Checkout SDK pattern — document in `knowledge/bigcommerce/checkout-sdk.md` as this is a new BC pattern not yet covered.

**Start with:** `lib/checkout-sdk-script.ts` — the Checkout SDK extension that reads field config and injects fields into the appropriate checkout step.

---

### 47. Checkout Branding Editor

**`apps/checkout-branding/`** | Cloudflare Workers (no D1) | Free (preview only) · $14/mo Pro (apply to live checkout)

**Purpose:** A visual editor for BC checkout branding — background colours, button colours, font choices, logo display, input border radius. BC exposes a Checkout Settings API but merchants have to edit raw JSON or use a developer. This app renders a live preview panel alongside simple controls and applies the settings via the API with one click.

**BigCommerce APIs:**
- `GET /v3/settings/checkout` — current checkout branding config
- `PUT /v3/settings/checkout` — update branding settings
- `GET /v3/themes` — list themes for font inheritance info

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Visual editor — left panel: colour pickers (background, button, link, error, banner), font selector, logo upload toggle, input style sliders; right panel: live checkout iframe preview at realistic width showing changes in real time
- Apply button — "Save to live checkout" (Pro only; free shows preview but not apply)
- Reset — restore to BC defaults

**Webhooks:** None.

**Implementation notes:**
- The preview panel uses a sandboxed `<iframe>` pointing at the store's checkout URL. As the merchant tweaks settings, apply changes to a local CSS override injected into the iframe via `postMessage`. Do not call the BC API on every change — only call it when the merchant hits "Save".
- BC `PUT /v3/settings/checkout` accepts a flat JSON object of brand settings. Fetch current settings first, merge changed keys, then PUT. Never send partial updates that might wipe unrelated settings.
- Font choices: BC checkout supports a limited set of Google Fonts and system fonts. Hardcode the allowed list from BC's documentation.
- Free tier gating: the editor is fully functional in free tier for previewing, but the "Apply" button is disabled and shows an upgrade prompt.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/checkout-branding.ts` — typed fetch/update wrappers for `GET/PUT /v3/settings/checkout`.

---

### 48. Channel Content Sync

**`apps/channel-sync/`** | Railway + Postgres | Free (manual sync, 2 channels) · $29/mo Pro (automated sync, unlimited channels, conflict resolution)

**Purpose:** Sync pages and blog posts across BC channels. When a merchant adds a new storefront channel, they need to replicate all existing content — pages and blog posts — to the new channel. This app provides a mapping UI and sync engine with conflict detection and a merge strategy.

**BigCommerce APIs:**
- `GET /v3/channels` — list channels
- `GET /v2/pages`, `POST /v2/pages`, `PUT /v2/pages/{id}` — page CRUD
- `GET /v2/blog/posts`, `POST /v2/blog/posts`, `PUT /v2/blog/posts/{id}` — blog CRUD
- Channel-scoped versions of the above where BC supports `?channel_id={id}`

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SyncMapping {
  id            String   @id @default(cuid())
  storeHash     String
  sourceChannel Int
  targetChannel Int
  resourceType  String   // 'page' | 'blog_post'
  syncMode      String   @default("manual")  // 'manual' | 'auto'
  lastSyncAt    DateTime?
}

model SyncConflict {
  id            String   @id @default(cuid())
  storeHash     String
  resourceType  String
  resourceId    Int
  sourceChannel Int
  targetChannel Int
  resolution    String?  // 'source_wins' | 'target_wins' | 'skip'
  resolvedAt    DateTime?
}
```

**Screens:**
- Channel mapping setup — source channel selector, target channel(s) multi-select, resource type toggles (pages / blog posts), auto-sync toggle (Pro)
- Sync preview — list of resources to sync with status per item (New / Updated / Conflict / Unchanged)
- Conflict resolver — side-by-side diff for conflicting resources, choose which version wins
- Sync history — past sync runs with timestamp, resource counts, conflict counts

**Webhooks:** `store/page/updated`, `store/page/created` — trigger auto-sync for Pro tier when source channel content changes.

**Implementation notes:**
- "Conflict" is defined as: a resource with the same `name` (for pages) or `title` (for blog posts) exists in the target channel with different content than the source. Track content hashes in Postgres `SyncMapping` to detect changes.
- BC page/blog APIs are not fully channel-scoped in all BC versions. Check the specific BC API docs for `channel_id` support; fall back to creating a copy in the target store if channel-scoped creation is not available.
- Railway is chosen because sync runs can take multiple minutes for large stores (hundreds of pages) and need persistent state for conflict resolution.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/content-sync.ts` — function that diffs source and target channel content and returns a `SyncPlan` with per-resource actions.

---

### 49. Channel-Specific Pricing

**`apps/channel-pricing/`** | Railway + Postgres | Free (read-only view) · $29/mo Pro (create/edit price lists, bulk import)

**Purpose:** Manage BC Price Lists — the mechanism for setting different prices per storefront channel — through a proper bulk-edit UI. BC's native price list UI is per-product and unworkable for large catalogs. This app provides a spreadsheet-style bulk editor for price lists with CSV import/export.

**BigCommerce APIs:**
- `GET /v3/pricelists` — list all price lists
- `POST /v3/pricelists` — create price list
- `GET /v3/pricelists/{id}/records` — all price records in a list (paginated)
- `PUT /v3/pricelists/{id}/records` — bulk upsert price records (accepts up to 1000)
- `GET /v3/catalog/products?include=variants` — product/variant browser
- `GET /v3/channels` — channel assignments for price lists

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PriceListSync {
  id           String   @id @default(cuid())
  storeHash    String
  priceListId  Int
  filename     String?
  rowCount     Int
  status       String   @default("pending")
  errorLog     Json?
  syncedAt     DateTime @default(now())
}
```

**Screens:**
- Price list browser — list of BC price lists with channel assignments, record count, last modified
- Price list editor — spreadsheet table: product name, SKU, variant name, current price list price (editable), base catalog price (read-only as reference), currency column; bulk-edit by percentage
- CSV import (Pro) — `sku, price, sale_price, currency` CSV; preview and upsert
- Channel assignment — link a price list to one or more BC channels

**Webhooks:** None.

**Implementation notes:**
- BC `PUT /v3/pricelists/{id}/records` accepts up to 1000 records at once — use this for bulk CSV import to minimise API calls. Each record needs `{ sku, price, currency, price_list_id }`.
- The editor table fetches the full price list records and the full product catalog, then left-joins by SKU client-side to show product names alongside prices.
- Percentage bulk edit: allow the merchant to select a set of rows and apply "+10%" or "-5%" to their price list prices. Apply rounding rules (same as Bulk Price Editor app).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/price-lists.ts` — typed wrappers for BC Price List CRUD and record upsert.

---

### 50. Reorder Scheduler

**`apps/reorder/`** | Railway + Postgres | Free (manual reorder) · $19/mo Pro (automatic scheduled reorders, email reminders)

**Purpose:** Let B2B customers save a past order as a recurring reorder template — "reorder this every 4 weeks". On the scheduled date, the app creates a BC cart pre-populated with the saved items and emails the customer a direct checkout link. The customer reviews and pays; the app does not auto-charge.

**BigCommerce APIs:**
- `GET /v2/orders?customer_id={id}` — customer's order history
- `GET /v2/orders/{id}/products` — line items to reorder
- `POST /v3/carts` — create a new cart with the saved items
- `POST /v3/carts/{id}/redirect_urls` — generate a checkout URL
- `GET /v3/customers/{id}` — customer name/email for notification

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ReorderTemplate {
  id           String   @id @default(cuid())
  storeHash    String
  customerId   Int
  customerEmail String
  sourceOrderId Int
  items        Json     // [{ product_id, variant_id, quantity }]
  intervalDays Int
  nextRunAt    DateTime
  active       Boolean  @default(true)
  createdAt    DateTime @default(now())
}

model ReorderRun {
  id         String   @id @default(cuid())
  templateId String
  cartId     String?
  checkoutUrl String?
  status     String   @default("pending")
  runAt      DateTime @default(now())
}
```

**Screens:**
- Customer order history view — list of past orders with "Save as Reorder Template" button per order
- Template list — source order number, item count, interval, next scheduled run, active toggle, edit/delete
- Reorder log — past runs with cart link, customer notified timestamp, checkout status (pending/completed)

**Webhooks:** None. Railway cron job (`0 8 * * *`) checks for templates where `nextRunAt <= now()`.

**Implementation notes:**
- Cart creation uses `POST /v3/carts` with `{ line_items: [{ product_id, variant_id, quantity }] }`. Some variants may be out of stock or discontinued since the original order — catch 422 errors per line item and surface them in the reorder log.
- Checkout link: `POST /v3/carts/{id}/redirect_urls` returns a `checkout_url` valid for 24 hours. Send this in the email. After 24 hours the link expires; the app will re-generate on the next cron run if the customer has not checked out.
- This app is customer-facing only in the sense that it emails checkout links. The admin UI is entirely for the merchant to configure templates on behalf of their B2B accounts.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Email send via Resend/Postmark — add `RESEND_API_KEY` to required env.

**Start with:** `lib/cron/reorder-runner.ts` — cron handler that queries due templates, creates carts, generates checkout URLs, and sends emails.

---

### 51. Subscription Analytics

**`apps/subscription-analytics/`** | Railway + Postgres | Free (last 30 days) · $29/mo Pro (full history, cohort analysis, CSV export)

**Purpose:** Track Monthly Recurring Revenue, churn rate, and customer lifetime value for merchants running subscription products (via BC or a third-party subscription app). Ingests order history from BC, identifies recurring order patterns by customer+SKU, and builds MRR/churn charts. Works independently of any specific subscription app.

**BigCommerce APIs:**
- `GET /v2/orders?limit=250&min_date_created={}` — historical order pull
- `GET /v2/orders/{id}/products` — line items per order
- `GET /v3/customers/{id}` — customer details

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model OrderSnapshot {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int      @unique
  customerId  Int
  total       Float
  currency    String
  orderDate   DateTime
  lineItems   Json
  importedAt  DateTime @default(now())
}

model MrrSnapshot {
  id          String   @id @default(cuid())
  storeHash   String
  month       String   // 'YYYY-MM'
  mrr         Float
  newMrr      Float
  churnedMrr  Float
  activeCount Int
  snapshottedAt DateTime @default(now())
}
```

**Screens:**
- MRR chart — monthly bar/line chart of MRR, new MRR, and churned MRR
- Churn table — customers who ordered in month N but not in month N+1, with LTV shown
- Cohort grid (Pro) — retention cohort table: rows = acquisition month, columns = months since, value = % still active
- Data sync — "Sync from BC" button that imports/refreshes order history, last-synced timestamp

**Webhooks:** `store/order/statusUpdated` — append new completed orders to `OrderSnapshot` for near-real-time MRR updates.

**Implementation notes:**
- "Subscription" detection heuristic: a customer who places orders for the same SKU or product category at regular intervals (within ±7 days of an N-day period). This is approximate — surface it as "recurring purchase analysis" rather than claiming integration with a specific subscription platform.
- MRR calculation: for each month, sum `total` across all customers who had at least one order that month. New MRR = customers whose first order was that month. Churned MRR = customers active last month but not this month.
- Initial order import: paginate all historical orders on first sync. For stores with years of history this could be thousands of orders — run in a Railway background job.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/analytics/mrr.ts` — pure functions to compute MRR, new MRR, and churn from a flat array of `OrderSnapshot` records.

---

### 52. Review Request Automation

**`apps/review-requests/`** | Railway + Postgres | Free (up to 50 emails/mo) · $19/mo Pro (unlimited, timing rules, A/B subject lines)

**Purpose:** Automatically send review request emails to customers N days after order fulfilment. Drives review volume without manual follow-up. Tracks which customers have been contacted to prevent duplicate sends. Pro adds configurable timing rules per product category, A/B subject line testing, and opt-out management.

**BigCommerce APIs:**
- `store/order/statusUpdated` webhook — detect when order status becomes "Shipped" or "Completed"
- `GET /v2/orders/{id}` — order detail: customer email, products
- `GET /v2/orders/{id}/products` — line items for product name/image in the email
- `GET /v3/catalog/products/{id}` — product review URL for the CTA

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ReviewRequestConfig {
  id            String  @id @default(cuid())
  storeHash     String  @unique
  delayDays     Int     @default(7)
  subjectLine   String  @default("How was your order?")
  active        Boolean @default(true)
}

model ReviewRequestLog {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int      @unique
  customerEmail String
  scheduledFor DateTime
  sentAt      DateTime?
  status      String   @default("scheduled")  // scheduled | sent | failed | opted_out
}
```

**Screens:**
- Config panel — delay days slider (1–30), email subject, from-name, email preview, activate/deactivate
- Send log — table of upcoming and sent requests; order number, customer email, scheduled date, status
- Opt-out list — emails that unsubscribed; add/remove manually

**Webhooks:** `store/order/statusUpdated` — on status change to `Shipped` (status 2) or `Completed` (status 10), create a `ReviewRequestLog` entry with `scheduledFor = now() + delayDays`.

**Implementation notes:**
- A Railway cron job (`0 9 * * *`) queries `ReviewRequestLog` records where `scheduledFor <= now() AND status = 'scheduled'`. For each, send the email, update `status = 'sent'`, set `sentAt`.
- Email unsubscribe: include an unsubscribe link in every email pointing to `/api/optout?token={jwt}` where the JWT encodes `{ email, storeHash }`. On click, add to the opt-out list and never send to that email again.
- BC's product review URL: `{storeUrl}/reviews/{product_handle}/add`. Include this as the CTA in the email.
- Use Resend or Postmark for transactional email. Add `RESEND_API_KEY` / `POSTMARK_API_TOKEN` to env.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Cron job via `node-cron`.

**Start with:** `lib/cron/review-sender.ts` — cron handler that queries due requests and dispatches emails.

---

### 53. Photo Review Collector

**`apps/photo-reviews/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (up to 20 photo reviews) · $29/mo Pro (unlimited, moderation queue, widget display)

**Purpose:** Collect customer-submitted photo reviews — images uploaded alongside a text review — and display them in a widget on the PDP after merchant approval. BC's built-in review system accepts text only. This app adds an image upload layer with an admin moderation queue and a storefront display widget.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject photo review submission form on PDP (replaces or supplements BC's native review form)
- `POST /v3/content/widget-templates` — register the photo review display widget
- `POST /v3/content/widgets` — place display widget on PDP
- `GET /v3/catalog/products/{id}` — product name for review context

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PhotoReview {
  id           String    @id @default(cuid())
  storeHash    String
  productId    Int
  customerName String
  customerEmail String?
  rating       Int
  title        String?
  body         String?
  photoUrls    String[]  // R2 URLs, up to 5
  status       String    @default("pending")  // pending | approved | rejected
  submittedAt  DateTime  @default(now())
  approvedAt   DateTime?
}
```

**Screens:**
- Moderation queue — pending reviews with photo thumbnails, rating, reviewer name, product name, approve/reject buttons, reason-for-rejection dropdown
- Approved reviews list — all approved reviews per product with view/remove actions
- Widget config — max photos per review, display layout (grid / carousel), show ratings, show reviewer name

**Webhooks:** None.

**Implementation notes:**
- Photo upload flow: the PDP submission form POSTs photos directly to R2 via a pre-signed URL from `/api/upload/presign` (public route, rate-limited by IP). After all photos are uploaded, the form POSTs the review data (text, rating, R2 URLs) to `/api/reviews/submit` (public, rate-limited).
- The widget fetches approved reviews from `/api/reviews/public?productId={id}&store={hash}` (cached at CF edge for 5 minutes). The review data is not baked into the widget payload (unlike FAQ Builder) because reviews are user-generated and update frequently.
- Image moderation: consider adding a NSFW image check via Cloudflare Images or a third-party API before storing in R2. Flag for manual review if the check fails.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. Pre-signed R2 upload pattern documented from app 22. Two public routes — document in `docs/public-routes.md`.

**Start with:** `lib/services/photo-reviews.ts` — CRUD helpers plus `approveReview(id)` and `rejectReview(id, reason)`.

---

### 54. Product Q&A Manager

**`apps/product-qa/`** | Railway + Postgres | Free (up to 50 Q&As) · $14/mo Pro (unlimited, email notifications, moderation)

**Purpose:** Add a customer Q&A section to PDPs. Customers submit questions; the merchant answers via the app admin; answers are displayed publicly on the PDP via a widget. Answered Q&As are searchable and filterable. Drives SEO via long-tail keyword content and reduces pre-purchase friction.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject Q&A submission widget on PDP
- `POST /v3/content/widget-templates` — register Q&A display widget
- `POST /v3/content/widgets` — place display widget on PDP
- `GET /v3/catalog/products/{id}` — product context

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ProductQuestion {
  id           String    @id @default(cuid())
  storeHash    String
  productId    Int
  askerName    String
  askerEmail   String?
  question     String
  answer       String?
  answeredAt   DateTime?
  published    Boolean   @default(false)
  createdAt    DateTime  @default(now())
}
```

**Screens:**
- Question inbox — unanswered questions with product name, asker name, question text, "Answer" button
- Answer form — question text, answer textarea, publish toggle, "Save & Notify asker" button
- Published Q&As — per-product list of published Q&A pairs, unpublish/delete actions
- Widget config — max Q&As shown per product, "Ask a question" form visibility toggle

**Webhooks:** None.

**Implementation notes:**
- The PDP submission widget is a simple form (name, email optional, question textarea) that POSTs to `/api/qa/submit` (public, rate-limited). The merchant receives an email notification on each new question (Resend/Postmark).
- The display widget fetches published Q&As from `/api/qa/public?productId={id}&store={hash}` (public, cached 10 minutes at CF edge). This is a storefront runtime call — keep the payload small (question + answer text, no HTML).
- Publishing: the merchant must explicitly publish an answer before it appears on the storefront. The `published` flag is only true after the merchant reviews and publishes, not on submission.
- SEO value: published Q&As optionally include `FAQPage` JSON-LD structured data in the widget. Add this as a Pro toggle.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Two public routes.

**Start with:** `lib/services/qa.ts` — CRUD for `ProductQuestion` plus `answerQuestion(id, answer)`.

---

### 55. Pick List Generator

**`apps/pick-list/`** | Railway + Postgres | Free · $9/mo Pro (saved templates, location-based sorting, barcode support)

**Purpose:** Generate warehouse pick lists from open BC orders. A pick list groups all items to be picked across multiple orders, sorted by SKU or warehouse location, so pickers can fulfill in a single walk. Merchants currently assemble these manually by opening orders one by one.

**BigCommerce APIs:**
- `GET /v2/orders?status_id=11&limit=100` — awaiting fulfillment orders (status 11 = Awaiting Fulfillment)
- `GET /v2/orders/{id}/products` — line items per order
- `GET /v3/catalog/products/{id}` — product name and location/bin metafield

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PickList {
  id          String   @id @default(cuid())
  storeHash   String
  generatedAt DateTime @default(now())
  orderIds    Int[]
  totalItems  Int
  status      String   @default("open")  // open | completed
}

model PickListItem {
  id          String  @id @default(cuid())
  pickListId  String
  productId   Int
  variantId   Int?
  sku         String?
  productName String
  variantName String?
  quantity    Int
  orderIds    Int[]   // which orders need this item
  picked      Boolean @default(false)
}
```

**Screens:**
- Generate view — date range filter, order status filter, "Generate pick list" button showing order count and item count
- Pick list view — grouped by SKU (default) or bin location (Pro); each row: SKU, product name, quantity to pick, order count, checkbox to mark picked; print-friendly CSS layout
- Completed lists — archive of past pick lists with order IDs and completion timestamp

**Webhooks:** None.

**Implementation notes:**
- Pick list generation: fetch all open orders in the date range, fetch line items for each (in parallel, batches of 10), group items by SKU/variant, sum quantities per SKU, attach order IDs that need each item.
- Bin location (Pro): read from a product metafield (`namespace: "warehouse"`, `key: "bin_location"`). Sort the pick list by bin location string for single-pass picking efficiency.
- Print layout: the pick list view has a `@media print` CSS stylesheet that hides nav and renders a clean printable table. Add a "Print" button that calls `window.print()`.
- Mark-as-picked: update `PickListItem.picked = true` in Postgres. When all items in a list are picked, auto-set `PickList.status = 'completed'`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/pick-list-generator.ts` — function that accepts an array of BC orders-with-items and returns a grouped `PickListItem[]`.

---

### 56. Dimensional Weight Rules

**`apps/dim-weight/`** | Cloudflare Workers + D1 | Free · $9/mo Pro (per-carrier factor, bulk override)

**Purpose:** Configure dimensional weight factors per product or category. Carriers charge by dimensional weight (L×W×H / divisor) for large, lightweight packages. BC stores physical weight but does not calculate dim weight natively. This app stores dim weight factors as product metafields and surfaces them in a UI, making it easy for merchants to ensure their shipping rates reflect the true billable weight.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants` — product list with physical dimensions
- `GET /v3/catalog/products/{id}/metafields`, `POST`, `PUT` — store dim weight factor and calculated dim weight
- `GET /v3/catalog/categories` — category filter

**D1 Schema:**
```sql
CREATE TABLE dim_weight_config (
  store_hash TEXT PRIMARY KEY,
  default_divisor REAL NOT NULL DEFAULT 139,  -- inches (UPS/FedEx domestic)
  apply_greater_of INTEGER NOT NULL DEFAULT 1  -- use whichever is greater: actual vs dim
);

CREATE TABLE product_overrides (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  custom_divisor REAL,
  UNIQUE(store_hash, product_id)
);
```

**Screens:**
- Global config — default divisor input (common values: 139 for domestic UPS/FedEx, 166 for DHL, 5000 for metric), "apply greater of" toggle
- Product table — product name, physical dimensions (L×W×H), actual weight, calculated dim weight, billable weight (highlighted if dim > actual), custom divisor override per product (Pro)
- Bulk calculator — enter a custom divisor and see which products would change their billable weight

**Webhooks:** None.

**Implementation notes:**
- Dim weight formula: `(L × W × H) / divisor`. Compare with actual `weight`. Billable weight is `max(actual, dim_weight)`. All in the same unit (inches/lbs or cm/kg).
- Store the calculated billable weight as a product metafield so external systems (3PLs, shipping integrations) can read it without needing to recalculate.
- BC product dimensions are in inches (`depth`, `width`, `height`). If any dimension is 0, dim weight cannot be calculated — surface a "missing dimensions" warning for affected products.

**Monorepo fit:** Workers + Hyperdrive + Postgres.

**Start with:** `lib/dim-weight-calculator.ts` — pure function `calculateDimWeight(length, width, height, divisor) → number`.

---

### 57. Shipping Zone Visualizer

**`apps/shipping-zones/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** A map-based visual view of a merchant's configured BC shipping zones. BC's native shipping zone UI is a text table with country/state codes — merchants cannot easily verify coverage, find gaps, or see which customers fall into which zone. This app renders zones on an interactive world map with colour coding and shows the shipping methods and rates per zone on click.

**BigCommerce APIs:**
- `GET /v2/shipping/zones` — all shipping zones with country/state list
- `GET /v2/shipping/zones/{id}/methods` — shipping methods per zone with rates

**D1 Schema:** None. All state lives in BC.

**Screens:**
- World map — countries colour-coded by zone (each zone gets a distinct colour); countries with no zone coverage shown in grey; hover shows zone name
- Zone sidebar — list of zones with coverage summary (country count, state count), expand to see shipping methods and rates
- Gap report — list of countries not covered by any zone (potential missed revenue)

**Webhooks:** None.

**Implementation notes:**
- Map rendering: use `react-simple-maps` (lightweight SVG world map, ~150KB gzipped). It accepts country ISO codes for colour mapping. BC returns countries as ISO codes — map them directly.
- Zone colour assignment: generate a distinct colour per zone from a predefined palette (avoid red/green for accessibility). Store colour assignments in `sessionStorage` so they are stable across interactions.
- State-level zones: some US merchants configure per-state zones. BC returns these as `states: [{ id, code }]`. Render state-level detail only when the US is zoomed in (add a US state breakdown map).
- This app is read-only — always links to BC admin for editing zones.

**Monorepo fit:** Perfect — no DB, no webhooks. Stateless CF app.

**Start with:** `lib/services/shipping-zones.ts` — typed wrappers for zone and method fetching, plus `buildZoneCountryMap(zones) → Map<countryCode, zoneName>`.

---

### 58. Carrier Rate Comparator

**`apps/rate-comparator/`** | Railway + Postgres | Free (3 lookups/day) · $29/mo Pro (unlimited, order-level comparison, rate history)

**Purpose:** Compare live shipping rates from multiple carriers (UPS, FedEx, USPS, DHL) for a given order's dimensions and destination, displayed inside BC admin alongside the order. Helps ops teams choose the cheapest or fastest carrier per shipment without leaving the BC admin iframe.

**BigCommerce APIs:**
- `GET /v2/orders/{id}` — order dimensions summary (via line item weights), destination address
- `GET /v2/orders/{id}/products` — line items for weight accumulation
- `GET /v2/orders/{id}/shipping_addresses` — destination for rate lookup

**External APIs:**
- EasyPost API — `POST /v2/shipments` to get rates from all connected carriers in one call

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model RateLookup {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int
  totalWeight Float
  destination Json
  rates       Json     // array of { carrier, service, rate, delivery_days }
  lookedUpAt  DateTime @default(now())
}
```

**Screens:**
- Order search — search by order ID or recent orders list
- Rate comparison table — carrier name, service level, rate (cost), estimated delivery days, "Select" action; sorted by price by default; toggle to sort by speed
- Rate history — past comparisons per order with selected carrier logged

**Webhooks:** None.

**Implementation notes:**
- Weight calculation: sum `weight × quantity` across all line items in the order to get total shipment weight. Use BC's weight units (typically lbs or kg — read from `GET /v2/store`).
- EasyPost integration: `POST /v2/shipments` with `{ from_address, to_address, parcel: { weight, length, width, height } }`. Returns a list of rates across all carriers connected to the EasyPost account. Add `EASYPOST_API_KEY` to env.
- Railway is chosen over CF because EasyPost API calls can take 3–8 seconds (multiple carrier responses) and Railway handles long-running requests better than CF's 30-second CPU limit on free tier.
- Cache lookup results in Postgres by `orderId` for 15 minutes to avoid redundant API calls if the merchant opens the app multiple times.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Add `EASYPOST_API_KEY` to `.env.example`.

**Start with:** `lib/services/easypost.ts` — wrapper for EasyPost `/v2/shipments` that returns a normalised `Rate[]` array.

---

### 59. Related Products Curator

**`apps/related-products/`** | Railway + Postgres | Free (up to 50 relationships) · $14/mo Pro (unlimited, widget placement, import from CSV)

**Purpose:** Manually curate "You may also like" and "Frequently bought together" product relationships, overriding BC's automatic algorithm. Merchants with curated catalogs — apparel, furniture, specialised equipment — need control over which products appear as recommendations. Relationships are stored as product metafields and rendered via a BC Widget.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&limit=50` — product browser
- `POST /v3/catalog/products/{id}/metafields` — store related product IDs
- `PUT /v3/catalog/products/{id}/metafields/{id}` — update relationships
- `POST /v3/content/widget-templates` — register related products widget
- `POST /v3/content/widgets` — place widget on PDP

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ProductRelationship {
  id              String   @id @default(cuid())
  storeHash       String
  sourceProductId Int
  targetProductId Int
  relationshipType String  @default("related")  // 'related' | 'frequently_bought_together' | 'upsell'
  sortOrder       Int      @default(0)
  createdAt       DateTime @default(now())

  @@unique([storeHash, sourceProductId, targetProductId, relationshipType])
}
```

**Screens:**
- Product browser — search and select a product to manage its relationships
- Relationship editor — three tabs (Related / Frequently Bought / Upsell); each tab shows currently linked products as draggable cards with remove buttons; "Add product" search to add more
- Bulk import (Pro) — CSV `source_sku, target_sku, relationship_type` for importing a large relationship map
- Widget placement — "Apply to storefront" button that pushes relationships to BC metafields and places the widget

**Webhooks:** None.

**Implementation notes:**
- Relationships are stored in Postgres for the admin UI and sync'd to BC product metafields (`namespace: "arcanepillar_related"`, `key: "related_ids"`, `value: JSON.stringify([id1, id2, ...])`) when the merchant clicks "Apply to storefront". The widget reads from the metafield at runtime.
- The widget fetches related product data (name, price, image, URL) from BC's storefront API client-side. It does not call the app server at runtime — the metafield gives it the product IDs, and it fetches the BC catalog data directly.
- Sort order is preserved in the metafield JSON array. Drag-to-reorder in the admin updates the order in Postgres and re-syncs the metafield.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Widget pattern from `apps/widgets/`.

**Start with:** `lib/services/relationships.ts` — Drizzle repository CRUD plus `syncToMetafield(sourceProductId, storeHash, accessToken)`.

---

### 60. Saved Searches

**`apps/saved-searches/`** | Railway + Postgres | Free (up to 5 saved searches) · $14/mo Pro (unlimited, search folders, shareable links)

**Purpose:** Let logged-in B2B customers save and name their frequently-used search and filter combinations in the storefront — e.g. "My Stainless Parts", "Q4 Reorder Items". A storefront widget adds a "Save this search" button to search results pages. Saved searches persist server-side per customer for cross-device access.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject "Save search" button widget on search results pages
- `GET /v3/customers/{id}` — verify customer identity (customer ID passed via storefront customer JWT)
- `GET /v2/store` — store URL for building absolute search links

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SavedSearch {
  id          String   @id @default(cuid())
  storeHash   String
  customerId  Int
  name        String
  searchUrl   String   // full relative URL including query string
  folderId    String?
  sortOrder   Int      @default(0)
  createdAt   DateTime @default(now())
}

model SearchFolder {
  id        String @id @default(cuid())
  storeHash String
  customerId Int
  name      String
}
```

**Screens (admin):**
- Usage dashboard — total saved searches per store, top search queries saved, most active customers
- Per-customer view — look up a customer's saved searches by email; useful for support

**Storefront widget (customer-facing):**
- "Save this search" button on search results pages — opens a modal to name the search
- "My saved searches" panel (accessible from a floating button or header injection) — lists saved searches as clickable links grouped by folder (Pro)

**Webhooks:** None.

**Implementation notes:**
- The storefront widget POSTs to `/api/saved-searches/save` with `{ customerId, searchUrl, name }`. The `customerId` is read from `window.BCData.customer.id` — available on storefront pages for logged-in customers. Validate it server-side by checking it against a BC storefront customer JWT.
- The "My saved searches" panel script fetches `GET /api/saved-searches?customerId={id}&store={hash}` — a public but customer-scoped endpoint that requires the storefront customer JWT for authentication (passed as a bearer token from `window.BCData.customer.token`).
- Shareable search links (Pro): generate a short link (store the URL in Postgres, return a short ID) that any team member can use, not just the original customer.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Storefront customer JWT validation is a new pattern — document in `knowledge/bigcommerce/storefront-customer-auth.md`.

**Start with:** `lib/services/saved-searches.ts` — Drizzle repository CRUD for `SavedSearch` and `SearchFolder`.

---

### 61. Product Comparison Tool

**`apps/product-compare/`** | Cloudflare Workers + D1 | Free · $9/mo Pro (custom attribute sets, persistent compare lists)

**Purpose:** Let storefront customers compare up to 4 products side-by-side in a structured attribute table. BC has no native comparison feature. Merchants configure which product attributes appear in the comparison (dimensions, materials, warranty, custom metafields). The compare widget is injected via BC Scripts and a floating compare tray is rendered on category pages.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the compare tray and comparison page script
- `GET /v3/catalog/products/{id}?include=images,variants,custom_fields,metafields` — product detail for comparison
- `GET /v3/catalog/products?include=images&limit=50` — product browser for admin attribute config

**D1 Schema:**
```sql
CREATE TABLE compare_config (
  store_hash TEXT PRIMARY KEY,
  attribute_keys TEXT NOT NULL DEFAULT '[]',  -- JSON: ["weight","dimensions","material"]
  max_products INTEGER NOT NULL DEFAULT 4,
  show_differences_only INTEGER NOT NULL DEFAULT 0,
  script_uuid TEXT
);
```

**Screens:**
- Attribute config — list of attributes to show in comparison table; drag-to-reorder; source selector (BC built-in field / custom field / metafield namespace+key)
- Script status — inject/remove the compare widget
- Preview — simulated comparison table showing 2 sample products with the configured attributes

**Webhooks:** None.

**Implementation notes:**
- The storefront script renders a floating "Compare" tray at the bottom of the page. Each product card gets a "Compare" checkbox injected via `data-product-id` selectors. When 2+ products are selected, a "Compare now" button appears in the tray.
- The comparison page is a full-screen overlay (not a separate URL) that fetches product detail for each selected ID from `/api/compare/products?ids={}&store={}` — a public CF route that proxies `GET /v3/catalog/products?id:in={}`. Cache responses at the CF edge for 5 minutes.
- "Show differences only" toggle: compare attribute values across all products; hide rows where all products have identical values.

**Monorepo fit:** Workers + Hyperdrive + Postgres.

**Start with:** `lib/compare-script.ts` — storefront IIFE that manages the compare tray state and renders the comparison overlay.

---

### 62. Cookie Consent Manager

**`apps/cookie-consent/`** | Cloudflare Workers + D1 | Free (basic banner) · $14/mo Pro (granular categories, consent log, geo-targeting)

**Purpose:** GDPR/CCPA-compliant cookie consent banner with configurable categories (Necessary / Analytics / Marketing / Preferences), consent logging per visitor, and geo-based enforcement (only show in EU/CA). Injected via BC Script Manager. Pro logs consent decisions server-side for compliance audit trails.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the consent banner script
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall

**D1 Schema:**
```sql
CREATE TABLE consent_config (
  store_hash TEXT PRIMARY KEY,
  categories TEXT NOT NULL DEFAULT '["necessary","analytics","marketing"]',
  banner_text TEXT NOT NULL DEFAULT 'We use cookies to improve your experience.',
  accept_label TEXT NOT NULL DEFAULT 'Accept All',
  decline_label TEXT NOT NULL DEFAULT 'Reject All',
  manage_label TEXT NOT NULL DEFAULT 'Manage Preferences',
  position TEXT NOT NULL DEFAULT 'bottom',
  geo_restrict INTEGER NOT NULL DEFAULT 0,
  script_uuid TEXT
);

CREATE TABLE consent_log (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  decision TEXT NOT NULL,   -- JSON: { analytics: true, marketing: false }
  country TEXT,
  logged_at INTEGER NOT NULL DEFAULT (unixepoch())
);
```

**Screens:**
- Banner designer — text fields, button labels, colour pickers, position (top/bottom bar or corner popup), category toggles with descriptions
- Geo-targeting (Pro) — toggle to show only to visitors in EU/EEA or California
- Consent log (Pro) — table of recent consent decisions: visitor ID (hashed), country, categories accepted, timestamp
- Preview — live iframe preview of the banner with current settings

**Webhooks:** None.

**Implementation notes:**
- The injected script checks `localStorage` for an existing consent decision. If none, renders the banner. On decision, stores `{ categories, timestamp }` in `localStorage` and POSTs to `/api/consent/log` (public route) for the server-side log.
- Geo-targeting: the script reads `document.cookie` for a `cf-ipcountry` header that CF Workers can inject. If geo restriction is enabled, only render the banner for EU/EEA country codes.
- The consent decision object is available to other scripts via a `window.ArcaneConsent` global so marketing tags (GA, Meta Pixel) can check consent before firing.
- Consent log entries use a hashed visitor ID (SHA-256 of IP + user agent) — never store raw PII.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Script injection pattern shared with apps 2, 9–11.

**Start with:** `lib/consent-script.ts` — the banner IIFE with category management and `window.ArcaneConsent` API.

---

### 63. Age Verification Gate

**`apps/age-verify/`** | Cloudflare Workers + D1 | Free · $9/mo Pro (product-level gating, session persistence, soft/hard modes)

**Purpose:** Gate access to age-restricted products or the entire storefront behind an age verification prompt. Free tier gates the full storefront with a simple "I am over 18" button. Pro adds product-level gating (only shows the gate on restricted product pages), two modes (soft = honour button click / hard = require date-of-birth entry), and session-based bypass.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the age gate script
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall
- `GET /v3/catalog/products/{id}/metafields` — read `age_restricted` metafield for product-level gating (Pro)

**D1 Schema:**
```sql
CREATE TABLE age_gate_config (
  store_hash TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'soft',     -- 'soft' | 'hard'
  minimum_age INTEGER NOT NULL DEFAULT 18,
  gate_type TEXT NOT NULL DEFAULT 'full', -- 'full' | 'product'
  heading TEXT NOT NULL DEFAULT 'Age Verification Required',
  body_text TEXT NOT NULL DEFAULT 'You must be {age}+ to enter this site.',
  logo_url TEXT,
  bg_colour TEXT NOT NULL DEFAULT '#1a1a1a',
  text_colour TEXT NOT NULL DEFAULT '#ffffff',
  session_hours INTEGER NOT NULL DEFAULT 24,
  script_uuid TEXT
);
```

**Screens:**
- Gate config — mode selector, minimum age, gate type (full site / product-level), text fields, colour pickers, session duration (how long before asking again), logo upload
- Preview — full-screen mockup of the gate modal with current settings
- Script status — inject/remove toggle

**Webhooks:** None.

**Implementation notes:**
- Soft mode: displays a simple confirm button ("I am {age}+"). On click, sets a `sessionStorage` or cookie flag and hides the gate. Hard mode: date-of-birth input with server-side age calculation via `/api/age-verify/check` (public route) — never calculate client-side only as it can be bypassed.
- Product-level gating (Pro): the script checks `window.BCData.product_attributes` on PDP pages and fetches the `age_restricted` metafield from the app's proxy route. Only renders the gate if the metafield is set to `true`.
- The gate overlay uses `position: fixed; z-index: 999999` and `pointer-events: none` on the body to prevent interaction with the page before verification.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Script injection pattern.

**Start with:** `lib/age-gate-script.ts` — gate IIFE with soft/hard mode logic and session persistence.

---

### 64. T&C Acceptance Gater

**`apps/terms-gate/`** | Railway + Postgres | Free (checkout-only) · $14/mo Pro (versioned T&C, per-customer acceptance log, B2B bulk acceptance)

**Purpose:** Require customers to explicitly accept Terms & Conditions before completing checkout. Store the T&C version accepted, timestamp, and customer identity server-side for legal compliance. Pro adds versioned T&C documents (when T&C change, require re-acceptance), a per-customer acceptance log queryable by the merchant, and bulk-import acceptance records for existing B2B customers.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject T&C checkbox into checkout via Checkout SDK
- `store/order/created` webhook — record acceptance against the order
- `GET /v3/customers/{id}` — resolve customer identity from order

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model TermsVersion {
  id          String   @id @default(cuid())
  storeHash   String
  version     String
  documentUrl String?  -- R2 URL to PDF
  content     String?  -- inline markdown
  effectiveAt DateTime
  active      Boolean  @default(true)
  createdAt   DateTime @default(now())
}

model TermsAcceptance {
  id         String   @id @default(cuid())
  storeHash  String
  versionId  String
  customerId Int?
  guestEmail String?
  orderId    Int?
  ipAddress  String?
  acceptedAt DateTime @default(now())
}
```

**Screens:**
- T&C editor — rich text or Markdown editor for T&C content, version label, effective date, publish button; PDF upload option (→ R2)
- Version history — list of T&C versions with effective dates, acceptance counts, active indicator
- Acceptance log — searchable by customer email or order ID; shows version accepted, timestamp, IP
- Script status — Checkout SDK injection toggle

**Webhooks:** `store/order/created` — create `TermsAcceptance` record linking the order to the active T&C version.

**Implementation notes:**
- The Checkout SDK script adds a required checkbox to the Payment step: "I agree to the [Terms & Conditions]" (link opens T&C in a modal or new tab). The checkbox state is stored in `sessionStorage`. On order creation, the webhook handler reads the order's customer ID and logs acceptance.
- The timing gap between checkout and webhook: store a `pending_acceptance` record in a D1 or Postgres table keyed by cart ID when the customer ticks the checkbox. The webhook handler reads this and promotes it to a full `TermsAcceptance` record.
- Railway is chosen for the persistent acceptance log — this is compliance data that must not be lost.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern + R2 for PDF T&C documents.

**Start with:** `lib/services/terms.ts` — CRUD for `TermsVersion` and `TermsAcceptance` plus `getActiveVersion(storeHash)`.

---

### 65. GDPR Data Exporter

**`apps/gdpr-export/`** | Railway + Postgres | Free · $19/mo Pro (automated request workflow, erasure requests, audit trail)

**Purpose:** Export all personal data held for a specific customer on request (GDPR Article 17 / CCPA). Aggregates data from BC orders, customer records, and any Arcane app metafields into a single structured JSON or PDF report. Pro adds a merchant-facing workflow for managing incoming data requests with SLA tracking and automated customer notification.

**BigCommerce APIs:**
- `GET /v3/customers?email:in={email}` — locate customer
- `GET /v2/orders?customer_id={id}` — all orders
- `GET /v2/orders/{id}/products`, `/shipping_addresses`, `/coupons` — order detail
- `GET /v3/customers/{id}/metafields` — any stored app data
- `DELETE /v3/customers/{id}` — erasure request (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model DataRequest {
  id             String    @id @default(cuid())
  storeHash      String
  requestType    String    // 'export' | 'erasure'
  customerEmail  String
  customerId     Int?
  status         String    @default("pending")
  reportUrl      String?   -- R2 URL for generated export
  requestedAt    DateTime  @default(now())
  completedAt    DateTime?
  dueAt          DateTime  -- requestedAt + 30 days (GDPR SLA)
}
```

**Screens:**
- Request intake — email input, request type (Export / Erasure), submit; shows SLA deadline
- Request queue (Pro) — pending requests with days remaining to deadline, status badges, complete/reject actions
- Export viewer — structured JSON breakdown of all customer data: profile, addresses, orders, metafields, consents
- Erasure confirmation (Pro) — checklist of data to be deleted, irreversible confirmation dialog

**Webhooks:** None.

**Implementation notes:**
- The export collects: customer profile, all addresses, all orders (with line items and shipping), all order metafields written by Arcane apps (using the `arcanepillar_*` namespace), consent log entries from the Cookie Consent app. Bundle into a single JSON object.
- PDF generation (Pro): convert the JSON to a styled HTML document and use `@playwright/browser` or a headless PDF service (Browserless) to render it. Store the PDF in R2 and include a time-limited download link.
- Erasure: BC's `DELETE /v3/customers/{id}` is irreversible. Gate with a multi-step confirmation (type "DELETE" to confirm). Log the erasure event through Drizzle permanently even after the BC record is gone.
- Railway is required — erasure operations are too sensitive to run in a stateless CF Worker.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern + R2 for report storage.

**Start with:** `lib/services/data-export.ts` — function that collects all customer data from BC and returns a structured `CustomerDataReport` object.

---

### 66. Webhook Inspector

**`apps/webhook-inspector/`** | Railway + Postgres | Free (last 50 events, 24h retention) · $14/mo Pro (unlimited history, 30-day retention, filtering, replay)

**Purpose:** A live viewer for all BC webhook events hitting the store. Merchants and developers use this to debug integrations, verify webhook delivery, and understand what events fire and when. The app registers a catch-all set of BC webhooks pointing to itself and logs every event with full payload.

**BigCommerce APIs:**
- `POST /v3/hooks` — register webhooks for all event types on install
- `DELETE /v3/hooks/{id}` — deregister on uninstall
- `GET /v3/hooks` — list registered webhooks

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model WebhookEvent {
  id          String   @id @default(cuid())
  storeHash   String
  scope       String   -- e.g. 'store/order/created'
  producerId  String?
  payload     Json
  headers     Json?
  receivedAt  DateTime @default(now())
}
```

**Screens:**
- Live feed — real-time list of incoming events (auto-refreshes via SWR polling every 3s); event scope badge, producer ID, time-ago timestamp, expand to see full JSON payload
- Filter bar (Pro) — filter by event scope, date range, producer ID search
- Event detail — full JSON payload in a formatted, collapsible tree; copy-to-clipboard button
- Replay (Pro) — resend a stored event payload to a custom URL for testing downstream integrations

**Webhooks:** All BC event scopes registered on install — `store/order/*`, `store/product/*`, `store/customer/*`, `store/category/*`, `store/page/*`, `store/cart/*`, `store/shipment/*`.

**Implementation notes:**
- The webhook receiver `app/api/webhooks/route.ts` validates the BC HMAC signature, then inserts the event into Postgres and returns `200 OK` within 200ms (BC retries if it doesn't get a 200 quickly).
- Live feed polling: client calls `GET /api/events?after={lastId}` every 3 seconds and appends new rows. Use cursor-based pagination (not offset) to avoid missing events during rapid-fire periods.
- Auto-cleanup: a Railway cron job deletes events older than 24h (free) or 30 days (Pro) to control Postgres size.
- Register webhooks in bulk using `POST /v3/hooks` for each scope on `app/api/load`. Check for existing registrations first to avoid duplicates.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `app/api/webhooks/route.ts` — HMAC-validated receiver that inserts to Postgres and returns `200` immediately.

---

### 67. API Usage Monitor

**`apps/api-monitor/`** | Railway + Postgres | Free · $9/mo Pro (alerts, historical charts, per-app breakdown)

**Purpose:** Track BC API call consumption against rate limits. BC enforces a per-store API rate limit (typically 150 requests/30s) and returns rate limit headers on every response. Apps that do bulk operations can inadvertently throttle the store. This app reads rate limit headers from BC API responses, stores snapshots, and alerts when consumption is high.

**BigCommerce APIs:**
- Any BC API endpoint — the app reads `X-Rate-Limit-Requests-Left` and `X-Rate-Limit-Time-Reset-Ms` response headers
- `GET /v2/store` — store info for context

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model RateLimitSnapshot {
  id            String   @id @default(cuid())
  storeHash     String
  requestsLeft  Int
  requestsQuota Int
  resetMs       Int
  recordedAt    DateTime @default(now())
}

model RateLimitAlert {
  id          String   @id @default(cuid())
  storeHash   String
  threshold   Int      @default(20)  -- alert when requestsLeft < threshold
  deliveryType String  -- 'email' | 'slack'
  target      String
  active      Boolean  @default(true)
}
```

**Screens:**
- Dashboard — current requests remaining / quota gauge, last-reset time, today's alert count
- Usage chart (Pro) — time-series chart of `requestsLeft` snapshots over the last 24h; dip patterns show which time windows are hotspots
- Alert config (Pro) — threshold slider, delivery type, target input, active toggle
- Per-app breakdown (Pro) — if multiple Arcane apps are installed, show which app generated the most API calls (requires the app to tag its requests with a custom header)

**Webhooks:** None.

**Implementation notes:**
- Rate limit headers are available on every BC API response. The monitor app makes a lightweight probe call (`GET /v2/store`) every 60 seconds, reads the headers from the response, and stores the snapshot.
- `X-Rate-Limit-Requests-Left` is per-store, not per-app — it reflects all API calls from all installed apps combined. Make this clear in the UI.
- Alert trigger: after each snapshot insert, check if `requestsLeft < alertThreshold`. If yes and no alert was sent in the last 5 minutes, dispatch the alert.
- Railway cron (`* * * * *` — every minute) runs the probe for all active stores.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Probe runner as a Railway cron service.

**Start with:** `lib/cron/rate-probe.ts` — fetches `GET /v2/store` for each active store, reads rate limit headers, inserts snapshot.

---

### 68. Staff Task Manager

**`apps/staff-tasks/`** | Railway + Postgres | Free (up to 3 staff) · $19/mo Pro (unlimited staff, due dates, order-linked tasks, Slack notifications)

**Purpose:** Create and assign internal tasks to store staff members — review flagged order, contact customer, update product copy, investigate complaint. Tasks can be linked to BC orders or customers. Built for small merchant teams that do not want a full project management tool for day-to-day store operations.

**BigCommerce APIs:**
- `GET /v2/orders?limit=10` — recent orders for task linking
- `GET /v3/customers?email:in={}` — customer lookup for task linking
- `GET /v2/store` — store name for email notifications

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model StaffTask {
  id           String    @id @default(cuid())
  storeHash    String
  title        String
  description  String?
  assignedTo   String    -- BC sub-user email
  assignedBy   String    -- BC sub-user email
  priority     String    @default("normal")  -- 'low' | 'normal' | 'high' | 'urgent'
  status       String    @default("open")    -- 'open' | 'in_progress' | 'done'
  linkedType   String?   -- 'order' | 'customer'
  linkedId     String?   -- BC order ID or customer ID
  dueAt        DateTime?
  completedAt  DateTime?
  createdAt    DateTime  @default(now())
}

model TaskComment {
  id        String   @id @default(cuid())
  taskId    String
  author    String
  body      String
  createdAt DateTime @default(now())
}
```

**Screens:**
- My tasks — tasks assigned to the logged-in BC user; grouped by status (Open / In Progress / Done); overdue tasks highlighted
- All tasks — full team view filterable by assignee, priority, linked type
- Create task — title, description, assignee picker (from BC sub-users list), priority, due date, optional order/customer link
- Task detail — full description, comment thread, status transition buttons, linked BC entity with deep-link

**Webhooks:** `store/order/statusUpdated` — optionally auto-create a task when an order enters a specific status (e.g. "Refund requested" → create task for support team).

**Implementation notes:**
- Assignee identity comes from `GET /v2/users` (BC sub-users list). On task creation, validate the assignee email against this list. The logged-in user identity comes from the BC session JWT.
- Email notification on assignment: send via Resend. Include task title, description, due date, and a deep-link back into the app.
- Slack notification (Pro): POST to a configured Slack incoming webhook when a task is assigned or overdue.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/tasks.ts` — Drizzle repository CRUD for `StaffTask` and `TaskComment`.

---

### 69. Translations / i18n Manager

**`apps/translations/`** | Railway + Postgres | Free (view only) · $29/mo Pro (edit, export, import, multi-language channels)

**Purpose:** Manage storefront language strings for BC multi-language channel setups. BC multi-language storefronts use channel-specific content, but managing translations for product names, descriptions, page content, and category names across channels is painful. This app provides a side-by-side translation editor: source language on the left, target language on the right.

**BigCommerce APIs:**
- `GET /v3/channels` — list channels with their locales
- `GET /v3/catalog/products?limit=50` — products in source channel
- `PUT /v3/catalog/products/{id}` — update product name/description in target channel context
- `GET /v2/pages`, `PUT /v2/pages/{id}` — page content per channel
- `GET /v2/blog/posts`, `PUT /v2/blog/posts/{id}` — blog content

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model TranslationEntry {
  id           String   @id @default(cuid())
  storeHash    String
  resourceType String   -- 'product' | 'category' | 'page' | 'blog_post'
  resourceId   Int
  field        String   -- 'name' | 'description' | 'page_title' | 'meta_description'
  sourceLocale String
  targetLocale String
  sourceValue  String
  targetValue  String?
  status       String   @default("untranslated")  -- 'untranslated' | 'draft' | 'published'
  updatedAt    DateTime @updatedAt
}
```

**Screens:**
- Language pair selector — source channel + locale, target channel + locale
- Translation table — resource type tabs (Products / Pages / Blog); each row: resource name, field, source text, target text (editable inline), status badge
- Filter bar — filter by translation status (Untranslated / Draft / Published)
- CSV export/import (Pro) — `resource_type, resource_id, field, source_value, target_value` for working with external translators
- Progress summary — count of untranslated / draft / published per resource type

**Webhooks:** `store/product/created` — auto-create `untranslated` entries for new products.

**Implementation notes:**
- BC handles multi-language by serving different content per channel. Update the target channel's resource by making BC API calls with a channel-scoped request. Not all BC API endpoints are channel-scoped — check BC docs per resource type.
- The translation table fetches source channel content and target channel content in parallel, then diffs by `resourceId` to identify which strings are untranslated (target value is null or empty).
- CSV import: match rows by `resource_type + resource_id + field`. For each matched row, update the target channel's resource via BC API, then update `TranslationEntry` status to `published`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/translation-sync.ts` — fetches source and target channel content and returns a diffed `TranslationEntry[]`.

---

### 70. Audit Log

**`apps/audit-log/`** | Railway + Postgres | Free (7-day retention) · $19/mo Pro (90-day retention, user attribution, export, alerts)

**Purpose:** Immutable, append-only log of all meaningful store changes driven by BC webhooks — product edits, price changes, order status changes, category changes, customer updates. Gives merchant teams and compliance officers an audit trail of who changed what and when. Unlike Store Changelog (app 30), this app targets compliance and ops teams with richer filtering, user attribution, and CSV export.

**BigCommerce APIs (Webhooks):**
- `store/product/updated`, `store/product/created`, `store/product/deleted`
- `store/category/*`, `store/page/*`, `store/order/statusUpdated`
- `store/customer/created`, `store/customer/updated`
- `GET /v2/users` — map BC user ID to name for attribution

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model AuditEntry {
  id           String   @id @default(cuid())
  storeHash    String
  eventScope   String
  resourceType String
  resourceId   String
  resourceName String?
  summary      String
  payload      Json
  bcUserId     Int?
  bcUserName   String?
  ipAddress    String?
  createdAt    DateTime @default(now())
}
```

**Screens:**
- Audit feed — reverse-chronological log with event icon, resource name + admin link, summary, user attribution, timestamp; paginated with infinite scroll
- Advanced filters (Pro) — event type multi-select, resource name search, user filter, date range, IP address filter
- Entry detail — full BC webhook payload in formatted JSON tree, related entries for the same resource
- CSV export (Pro) — date-range bounded export of all matching entries

**Webhooks:** All scopes listed above. Register on install, deregister on uninstall.

**Implementation notes:**
- User attribution is not in BC webhook payloads. Approximate it by checking BC's `store/user/loggedin` event (if available) and correlating timestamps. For product/category changes, check if the edit timestamp matches a recent user login. This is best-effort — document the limitation clearly.
- `summary` generation: same approach as Store Changelog (app 30) — compare incoming payload against a stored previous-state snapshot. Store a lightweight snapshot in a separate Postgres table keyed by `resourceType + resourceId`.
- Immutability: no `UPDATE` or `DELETE` on `AuditEntry` records. Auto-cleanup via a cron job that deletes records older than 7 days (free) or 90 days (Pro) — but log the cleanup action itself.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Previous-state snapshot pattern shared with app 30 — extract to `lib/snapshot-store.ts`.

**Start with:** `lib/webhook-handlers/index.ts` — dispatch incoming BC webhook payloads to resource-specific handlers that return `{ summary, resourceName }`.

---

### 71. Price History Logger

**`apps/price-history/`** | Railway + Postgres | Free (90-day history) · $14/mo Pro (unlimited history, price change alerts, CSV export)

**Purpose:** Log every price change for every product and render a price history chart per product. Driven by `store/product/updated` webhooks. Useful for competitive analysis, detecting accidental pricing errors, and providing price transparency to customers (optional public widget). Pro adds email alerts when a product's price changes by more than a configured percentage.

**BigCommerce APIs (Webhooks):**
- `store/product/updated` — detect price changes; fetch new and compare to stored previous price
- `GET /v3/catalog/products/{id}` — resolve current price after webhook fires

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PriceEntry {
  id          String   @id @default(cuid())
  storeHash   String
  productId   Int
  productName String
  sku         String?
  price       Float
  salePrice   Float?
  retailPrice Float?
  recordedAt  DateTime @default(now())
}

model PriceAlert {
  id             String  @id @default(cuid())
  storeHash      String
  productId      Int?    -- null = global rule
  thresholdPct   Float   @default(10)
  deliveryType   String
  target         String
  active         Boolean @default(true)
}
```

**Screens:**
- Product browser — searchable list; each product shows last price, price 30 days ago, change % with up/down arrow
- Price history chart — line chart of price over time per product; toggle base price / sale price / retail price series; date range slider
- Price change log — table of all changes: old price → new price, change amount/%, timestamp
- Alert config (Pro) — threshold % input, delivery target, per-product or global scope

**Webhooks:** `store/product/updated` — on receipt, fetch current product price, compare to last `PriceEntry` for that product, insert a new entry if price changed.

**Implementation notes:**
- On webhook receipt, the price in the webhook payload is not always included — always fetch `GET /v3/catalog/products/{id}` to get the definitive current price before logging.
- Chart rendering: use `recharts` (already likely in `@arcane/ui` if other apps use it). Render a `<LineChart>` with a `<Tooltip>` showing the exact price and date on hover.
- Optional public widget: render a small "Price history" section on the PDP showing a sparkline of the last 30 days. Fetch from `/api/price-history/public?productId={id}&store={hash}` (public, cached 1 hour).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/webhook-handlers/product-updated.ts` — handler that diffs current vs previous price and inserts a `PriceEntry` if changed.

---

### 72. Visual Category Manager

**`apps/category-manager/`** | Cloudflare Workers + D1 | Free · $14/mo Pro (drag-to-reorder, bulk edit, SEO fields)

**Purpose:** A visual, tree-structured UI for managing BC categories. BC's native category UI is a flat table — merchants cannot see parent-child relationships at a glance or drag to reorder. This app renders the full category tree as a collapsible hierarchy with inline name editing, sort-order drag-and-drop, and at-a-glance product counts.

**BigCommerce APIs:**
- `GET /v3/catalog/categories?limit=250` — full flat category list (build tree from `parent_id`)
- `PUT /v3/catalog/categories/{id}` — update name, sort order, parent, SEO fields
- `DELETE /v3/catalog/categories/{id}` — delete (with confirmation)
- `GET /v3/catalog/products?categories:in={id}&limit=1` — product count per category

**D1 Schema:** None. All state lives in BC.

**Screens:**
- Category tree — collapsible indented tree; each node shows name (editable inline), product count badge, drag handle (Pro), edit icon, delete icon; expand/collapse all toggle
- Inline rename — click a category name to edit in place; press Enter to save via `PUT`
- Sort order (Pro) — drag-and-drop to reorder within a parent; saves updated `sort_order` values on drop
- Bulk SEO edit (Pro) — select multiple categories, set `page_title` and `meta_description` pattern with `{category_name}` placeholder

**Webhooks:** None.

**Implementation notes:**
- Tree construction: BC returns a flat array with `parent_id`. Build the tree client-side with a single-pass O(n) algorithm: create a `Map<id, node>`, then iterate and attach each node to its parent. Nodes with `parent_id = 0` are root categories.
- Drag-to-reorder (Pro): use `@dnd-kit/sortable`. On drop, compute new `sort_order` values for siblings (increment by 10 to leave room) and `PUT` each changed sibling. Do not renumber all categories — only the moved item and its neighbors.
- Product count: fetch product counts in parallel for all categories using `GET /v3/catalog/products?categories:in={id}&limit=1&include_fields=id` — the response `meta.pagination.total` gives the count without fetching full product data.

**Monorepo fit:** CF — no DB needed, all state in BC.

**Start with:** `lib/category-tree.ts` — pure function `buildTree(flatCategories[]) → CategoryNode[]`.

---

### 73. Bulk Variant Generator

**`apps/variant-gen/`** | Railway + Postgres | Free (up to 50 variants/product) · $19/mo Pro (unlimited, pricing rules per variant, image assignment)

**Purpose:** Generate all variant combinations for a product from its option sets automatically. When a merchant has a product with 3 colours × 4 sizes = 12 variants, BC can create them — but the UI requires selecting each combination manually. This app generates all combinations from selected options, previews them, lets the merchant set per-variant prices and SKUs in bulk, then creates them all in one action.

**BigCommerce APIs:**
- `GET /v3/catalog/products/{id}/options` — product options and their values
- `GET /v3/catalog/products/{id}/variants` — existing variants (to avoid duplicates)
- `POST /v3/catalog/products/{id}/variants` — create variants (one at a time or batch)
- `PUT /v3/catalog/products/{id}/variants/{id}` — update SKU/price after creation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model GenerationJob {
  id          String   @id @default(cuid())
  storeHash   String
  productId   Int
  totalCount  Int
  created     Int      @default(0)
  failed      Int      @default(0)
  status      String   @default("pending")
  errorLog    Json?
  startedAt   DateTime @default(now())
  completedAt DateTime?
}
```

**Screens:**
- Product picker — browse/search products; shows existing variant count per product
- Option selector — list the product's options; multi-select which options to include in the generation; shows how many combinations will be created (`n₁ × n₂ × n₃`)
- Preview table — all combinations as rows; columns: each option value, SKU (editable, auto-generated as `{product-sku}-{value1}-{value2}`), price (editable), image assignment (Pro)
- Generation progress — live progress bar: created / total, error log for any failed variants

**Webhooks:** None.

**Implementation notes:**
- Combination algorithm: cartesian product of option value arrays. Implement as a recursive generator in `lib/cartesian.ts`. For 5 options × 5 values = 3125 combinations — warn the merchant and paginate the preview.
- Duplicate detection: fetch existing variants before generation. Skip any combination where the option value IDs already match an existing variant.
- BC variant creation: `POST /v3/catalog/products/{id}/variants` one at a time (no batch endpoint for creation). Use `Promise.all` in groups of 5 to parallelise. Insert 100ms delay between groups to respect rate limits. Store progress in Postgres.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern — background job needed for large catalogs.

**Start with:** `lib/cartesian.ts` — pure cartesian product function `cartesian(...arrays) → array[][]`.

---

### 74. Product Completeness Scorer

**`apps/completeness/`** | Cloudflare Workers (no D1) | Free forever

**Purpose:** Score every product on data completeness — images, description, SEO meta, weight, dimensions, custom fields, variants with prices — and surface a prioritised list of gaps. Helps merchants systematically improve catalog quality before a launch or migration. All scores are computed live from BC data on demand, no storage needed.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images,variants,custom_fields,metafields&limit=50` — paginated full product fetch

**D1 Schema:** None. Results computed on demand.

**Screens:**
- Completeness dashboard — average score across all products, distribution histogram (0–100%), count of products in each band (0–25% / 25–50% / 50–75% / 75–100%)
- Product table — product name, score percentage, score bar, per-dimension breakdown (images ✓/✗, description ✓/✗, SEO ✓/✗, etc.), "Fix" link to BC admin
- Filter — show only products below a threshold (e.g. under 70%), filter by category or brand
- Export — download the full score table as CSV for prioritised remediation work

**Webhooks:** None.

**Implementation notes:**
- Scoring rubric (configurable weights): has ≥1 image (20 pts), has description >100 chars (20 pts), has page title (10 pts), has meta description (10 pts), has weight (10 pts), has dimensions (10 pts), all variants have prices (10 pts), has custom URL (5 pts), has ≥3 images (5 pts). Total: 100 pts.
- Scoring is a pure function in `lib/scorer.ts` — takes a product object, returns a `ScoreResult` with per-dimension breakdown. No side effects, no API calls.
- The BC API `include=images,variants,custom_fields` in one call minimises request count. Paginate through all products (load first page, render, continue in background).

**Monorepo fit:** CF — stateless, no DB. Pure read.

**Start with:** `lib/scorer.ts` — `scoreProduct(product: BCProduct) → ScoreResult`.

---

### 75. Cost & Margin Tracker

**`apps/margins/`** | Railway + Postgres | Free (view only) · $19/mo Pro (edit cost prices, margin targets, alerts)

**Purpose:** Store cost prices for products and variants (not exposed in BC's catalog), calculate gross margin per product and per order, and surface a margin dashboard. Merchants currently track cost prices in spreadsheets. This app creates a structured cost database linked to BC product IDs and shows margin at both the product and order level.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants&limit=50` — product browser with sale prices
- `GET /v2/orders?limit=100` — recent orders for margin-by-order reporting
- `GET /v2/orders/{id}/products` — line items with quantity and price for margin calculation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ProductCost {
  id          String   @id @default(cuid())
  storeHash   String
  productId   Int
  variantId   Int?
  sku         String?
  costPrice   Float
  currency    String   @default("USD")
  updatedAt   DateTime @updatedAt

  @@unique([storeHash, productId, variantId])
}

model MarginAlert {
  id             String  @id @default(cuid())
  storeHash      String
  targetMarginPct Float
  deliveryType   String
  target         String
  active         Boolean @default(true)
}
```

**Screens:**
- Product margin table — product name, SKU, sale price, cost price (editable inline, Pro), gross margin %, margin amount; sortable; highlight negative margin in red
- Order margin report — recent orders with total revenue, total COGS (sum of cost × qty for each line item), gross profit, margin %
- Margin alerts (Pro) — configure minimum margin % threshold; alert when any product falls below
- CSV import (Pro) — `sku, cost_price, currency` for bulk cost price upload

**Webhooks:** `store/product/updated` — check if price changed; recalculate and log margin; trigger alert if below threshold.

**Implementation notes:**
- Cost prices are sensitive — store them in Postgres, not in BC metafields (which are accessible to other apps). The app is the sole source of truth for cost data.
- COGS calculation per order: join BC line items (product_id, variant_id, quantity, price) against `ProductCost` records. If no cost record exists for a product, flag it as "cost unknown" rather than computing a misleading margin.
- Gross margin = `(revenue - COGS) / revenue × 100`. Always use the actual line item price (not the catalog price) for revenue, as orders may have discounts applied.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/costs.ts` — Drizzle repository CRUD for `ProductCost` plus `calculateMargin(price, cost) → MarginResult`.

---

### 76. Tax Report Generator

**`apps/tax-reports/`** | Railway + Postgres | Free (last 30 days) · $19/mo Pro (custom date range, by jurisdiction, CSV/PDF, scheduled delivery)

**Purpose:** Export a structured tax report from BC order data — tax collected per rate, per jurisdiction, and per period. Merchants need this for tax filing but BC's built-in export is a flat order CSV with no tax summarisation. This app aggregates tax data by rate and jurisdiction and generates a report ready for an accountant or tax filing service.

**BigCommerce APIs:**
- `GET /v2/orders?min_date_created={}&max_date_created={}&limit=250` — paginated orders in period
- `GET /v2/orders/{id}/taxes` — per-order tax breakdown (rate, amount, name, class)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model TaxReportRun {
  id          String   @id @default(cuid())
  storeHash   String
  periodStart DateTime
  periodEnd   DateTime
  reportData  Json
  fileUrl     String?  -- R2 URL for PDF/CSV
  generatedAt DateTime @default(now())
}
```

**Screens:**
- Report builder — date range picker, grouping options (by tax name / by jurisdiction / by rate), output format (summary table / CSV / PDF)
- Report preview — summary table: tax name/rate, total taxable amount, total tax collected, order count; subtotals per jurisdiction
- Report history — past generated reports with date range, row count, download link (R2 URL)
- Scheduled delivery (Pro) — monthly report emailed on the 1st of each month to a configured email address

**Webhooks:** None.

**Implementation notes:**
- `GET /v2/orders/{id}/taxes` returns an array of `{ name, rate, amount, tax_class_id }` per order. Aggregate these across all orders in the period: group by `name + rate`, sum `amount`, count orders.
- For large date ranges (annual report), this requires fetching potentially thousands of orders and their tax detail — run as a Railway background job, poll for completion, store result in Postgres and PDF in R2.
- PDF generation: render the summary table as styled HTML, convert with a headless browser or `puppeteer` on Railway. Store in R2 with a 30-day TTL link.
- Jurisdiction breakdown: BC tax names often encode the jurisdiction (e.g. "CA State Tax 8.25%"). Parse the name string to extract jurisdiction if no structured jurisdiction field is available.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern + R2 for report files.

**Start with:** `lib/tax-aggregator.ts` — pure function that accepts an array of order tax records and returns a grouped `TaxSummary[]`.

---

### 77. Transactional Email Designer

**`apps/email-designer/`** | Railway + Postgres | Free (view only) · $29/mo Pro (edit, custom branding, template preview)

**Purpose:** Edit and manage BC's transactional email templates — order confirmation, shipping notification, account creation, password reset — through a visual editor. BC's native interface requires editing raw HTML in a small textarea with no preview. This app adds a structured editor with live preview, brand token insertion, and version history.

**BigCommerce APIs:**
- `GET /v3/settings/email-statuses` — which automated emails are enabled
- `GET /v2/settings/email-statuses` — legacy email template settings
- BC Email Templates API (`/v3/marketing/email-templates`) — read/write template HTML per email type

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model EmailTemplateVersion {
  id           String   @id @default(cuid())
  storeHash    String
  templateType String   -- 'order_confirmation' | 'shipping' | 'account_created' | etc.
  subject      String
  htmlBody     String
  savedAt      DateTime @default(now())
  label        String?
}
```

**Screens:**
- Template browser — list of BC email types with enabled/disabled status, last edited, "Edit" button
- Template editor — split view: left = HTML/MJML source editor (Monaco), right = live rendered preview in `<iframe srcdoc>`; brand token sidebar with drag-in tokens like `{{order.total}}`, `{{store.name}}`
- Version history — list of saved versions per template type; restore button
- Send test (Pro) — send a test email to a configured address with sample data substituted

**Webhooks:** None.

**Implementation notes:**
- BC's email template API (`/v3/marketing/email-templates`) returns the raw HTML for each email type. Fetch, edit, and PUT back. The API uses a `template_id` per email type — fetch the list first to get available IDs.
- Live preview: render the HTML in a sandboxed `<iframe srcdoc={html}>`. Substitute `{{variable}}` tokens with sample values defined in `lib/email-preview-data.ts`.
- MJML support (Pro): if the template is written in MJML, compile it to HTML server-side using the `mjml` npm package before saving to BC. Store the MJML source in Postgres; store the compiled HTML in BC.
- Version restore: `PUT /v3/marketing/email-templates/{id}` with the stored HTML body. Always save the current version to Postgres before overwriting.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/email-templates.ts` — typed wrappers for BC email template read/write.

---

### 78. Popup / Overlay Manager

**`apps/popups/`** | Railway + Postgres | Free (1 active popup) · $19/mo Pro (unlimited, targeting rules, A/B, analytics)

**Purpose:** Create and manage storefront popups — exit-intent, time-delay, scroll-trigger, and page-load overlays for promotions, email capture, and announcements. Distinct from the Announcement Bar (app 11): these are full-screen or centred modal overlays with richer content, not a top bar. Pro adds customer-group targeting, A/B variants, and impression/conversion analytics.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the popup manager script
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall
- `GET /v3/customer-groups` — for customer-group targeting (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Popup {
  id              String    @id @default(cuid())
  storeHash       String
  name            String
  triggerType     String    -- 'exit_intent' | 'delay' | 'scroll' | 'page_load'
  triggerValue    Int?      -- delay seconds or scroll %
  content         String    -- HTML/Markdown body
  ctaLabel        String?
  ctaUrl          String?
  emailCapture    Boolean   @default(false)
  displayFrequency String   @default("once_per_session")
  customerGroupId Int?
  active          Boolean   @default(true)
  startsAt        DateTime?
  endsAt          DateTime?
  createdAt       DateTime  @default(now())
}

model PopupImpression {
  id        String   @id @default(cuid())
  storeHash String
  popupId   String
  converted Boolean  @default(false)
  recordedAt DateTime @default(now())
}
```

**Screens:**
- Popup list — name, trigger type badge, display frequency, active dates, impression count (Pro), active toggle, edit/delete
- Popup builder — content editor (rich text), trigger selector, display frequency, scheduling, customer group selector (Pro), CTA config, email capture toggle
- Analytics (Pro) — impressions, conversions (CTA click or email capture), conversion rate per popup over time

**Webhooks:** None.

**Implementation notes:**
- The injected script fetches active popups from `/api/popups/active?store={}` (public, cached 60s) and manages trigger logic client-side. Exit-intent: `mouseleave` event on `document`. Scroll: `window.scroll` event checking `scrollY / document.body.scrollHeight`. Delay: `setTimeout`.
- Display frequency: `once_per_session` uses `sessionStorage`; `once_per_day` uses a dated cookie. Never show the same popup twice in the configured window.
- Email capture: the popup form POSTs to `/api/popups/capture` (public, rate-limited) which stores the email through Drizzle and optionally POSTs to a Mailchimp/Klaviyo list via a configured webhook URL.
- Impression logging: the script fires a beacon `navigator.sendBeacon('/api/popups/impression', JSON.stringify({ popupId, converted: false }))` on show and `{ converted: true }` on CTA click.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Script injection pattern.

**Start with:** `lib/popup-script.ts` — the storefront IIFE with trigger logic, display frequency management, and beacon firing.

---

### 79. Schema Markup Manager

**`apps/schema-markup/`** | Cloudflare Workers + D1 | Free (Product + BreadcrumbList) · $14/mo Pro (FAQ, Review, Organization, custom types)

**Purpose:** Inject and manage JSON-LD structured data on the storefront. BC themes often include basic Product schema but it is incomplete, hardcoded, and cannot be customised without theme editing. This app provides an admin UI to configure schema templates per page type and injects them via BC Script Manager — no theme edits required.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the schema script
- `GET /v3/catalog/products?include=images,variants,reviews_rating_sum,reviews_count` — product data for schema
- `GET /v3/catalog/categories` — breadcrumb data
- `GET /v2/store` — store name and URL for Organization schema

**D1 Schema:**
```sql
CREATE TABLE schema_config (
  store_hash TEXT PRIMARY KEY,
  enable_product INTEGER NOT NULL DEFAULT 1,
  enable_breadcrumb INTEGER NOT NULL DEFAULT 1,
  enable_faq INTEGER NOT NULL DEFAULT 0,
  enable_review INTEGER NOT NULL DEFAULT 0,
  enable_organization INTEGER NOT NULL DEFAULT 0,
  script_uuid TEXT
);
```

**Screens:**
- Schema type toggles — enable/disable each schema type with description of what it provides and its SEO benefit
- Preview — select a product or page and show the rendered JSON-LD that would be injected
- Validation — link to Google Rich Results Test for the store's PDP URL
- Script status — inject/remove toggle

**Webhooks:** None.

**Implementation notes:**
- The injected script reads `window.BCData` on each page type and constructs JSON-LD dynamically. Product schema uses `BCData.product_attributes` for name, price, availability, images. Breadcrumb schema uses `BCData.category_chain`. This avoids any server call at runtime.
- FAQ schema (Pro): reads Q&A pairs from the Product Q&A Manager app (app 54) if installed, by fetching `/api/qa/public?productId={}&store={}` and appending a `FAQPage` block to the JSON-LD.
- Review schema (Pro): uses `BCData.product_attributes.rating` and `reviews_rating_sum / reviews_count` to construct `AggregateRating`. Only inject if `reviews_count > 0`.
- Inject as a single `<script type="application/ld+json">` block. Remove any duplicate Product schema that BC themes already inject by querying and removing conflicting existing script tags.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Script injection pattern.

**Start with:** `lib/schema-builders/product.ts` — function that accepts `BCData.product_attributes` and returns a valid `Product` JSON-LD object.

---

### 80. Customer Notification Prefs

**`apps/notif-prefs/`** | Railway + Postgres | Free · $14/mo Pro (custom preference categories, double opt-in)

**Purpose:** Let customers manage their own email and SMS notification opt-in preferences from a self-service portal accessible from the storefront. Merchants link to this portal from order confirmation emails or account pages. Preferences are stored per customer and used by other Arcane apps (Review Request Automation, Restock Notifications) to honour opt-outs.

**BigCommerce APIs:**
- `GET /v3/customers/{id}` — verify customer identity
- `PUT /v3/customers/{id}` — update `accepts_marketing_emails` flag
- `POST /v3/content/scripts` — inject "Manage notifications" link into account pages

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model NotificationPrefs {
  id              String   @id @default(cuid())
  storeHash       String
  customerId      Int
  customerEmail   String
  marketingEmail  Boolean  @default(true)
  orderEmail      Boolean  @default(true)
  restockEmail    Boolean  @default(true)
  reviewReqEmail  Boolean  @default(true)
  sms             Boolean  @default(false)
  updatedAt       DateTime @updatedAt

  @@unique([storeHash, customerId])
}
```

**Screens (merchant admin):**
- Preference overview — count of opted-in vs opted-out customers per category
- Customer lookup — search by email, view and override their preferences
- Category config (Pro) — add/remove notification categories; rename categories

**Screens (customer-facing portal at `/prefs/{token}`):**
- Toggle list — each notification category with a labelled toggle; customer can turn each on/off
- Save button — POSTs updates to `/api/prefs/update` (public route, authenticated via token in URL)
- Unsubscribe all — single-click global opt-out

**Webhooks:** None.

**Implementation notes:**
- The portal URL contains a signed JWT token encoding `{ customerId, storeHash, exp }`. The customer receives this link in transactional emails — no separate login required.
- When preferences are saved, sync `accepts_marketing_emails` back to BC via `PUT /v3/customers/{id}` so BC's own email sending respects the opt-out.
- Other Arcane apps (Review Request, Restock Notify) should call `GET /api/prefs?customerId={}&storeHash={}` before sending any email to check opt-in status. Document this as a cross-app contract.
- Double opt-in (Pro): when `marketingEmail` is toggled to `true`, send a confirmation email. Only set `marketingEmail = true` through Drizzle after the customer clicks the confirmation link.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Customer-facing portal is a public route — document in `docs/public-routes.md`. Cross-app API contract — document in `knowledge/apps/notification-prefs.md`.

**Start with:** `lib/services/prefs.ts` — Drizzle repository CRUD plus `generatePortalToken(customerId, storeHash) → string` and `verifyPortalToken(token) → { customerId, storeHash }`.

---

### 81. Food Menu Manager

**`apps/food-menu/`** | Cloudflare Workers + D1 | Free (1 menu) · $14/mo Pro (multiple menus, allergen icons, nutritional info)

**Purpose:** For food and restaurant merchants selling on BC — create structured menus with categories (Starters / Mains / Desserts), items with descriptions, prices, allergen tags, and dietary labels. Render the menu on a BC page via a Widget. BC's product catalog is not well-suited to menus (no allergen fields, no course structure); this app adds a purpose-built menu layer on top.

**BigCommerce APIs:**
- `POST /v3/content/widget-templates` — register menu widget
- `POST /v3/content/widgets` — place widget on page
- `GET /v2/pages` — page picker for placement

**D1 Schema:**
```sql
CREATE TABLE menus (
  id TEXT PRIMARY KEY,
  store_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE menu_sections (
  id TEXT PRIMARY KEY,
  menu_id TEXT NOT NULL REFERENCES menus(id),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE menu_items (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES menu_sections(id),
  name TEXT NOT NULL,
  description TEXT,
  price REAL,
  allergens TEXT NOT NULL DEFAULT '[]',   -- JSON: ["gluten","dairy","nuts"]
  dietary_labels TEXT NOT NULL DEFAULT '[]',  -- JSON: ["vegan","gf"]
  available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
```

**Screens:**
- Menu editor — section list in sidebar; items per section as cards with name, price, allergen chips, drag-to-reorder; add section and add item buttons
- Item form — name, description, price, allergen multi-select (from predefined list: gluten/dairy/eggs/nuts/shellfish/soy/fish), dietary label toggles (Vegan / Vegetarian / GF / Dairy-Free), available toggle
- Widget placement — page picker, "Publish to storefront" button

**Webhooks:** None.

**Implementation notes:**
- The widget fetches the active menu from `/api/menu/public?store={hash}` (public, cached 5 minutes). Unlike Size Chart Builder, the menu data is fetched at runtime by the widget (not baked into the payload) because menus change frequently (daily specials, availability toggles).
- Allergen icons: map the allergen strings to SVG icons in the widget template. Keep the icon set small and inline the SVGs in the widget script to avoid external dependencies.
- "Available" toggle: items with `available = false` render greyed out with a "Not available today" label rather than being hidden, so the full menu structure is always visible.

**Monorepo fit:** Workers + Hyperdrive + Postgres. Widget pattern. One public runtime route — document caching rule.

**Start with:** `lib/services/menu.ts` — D1 CRUD for menus, sections, and items with a `getPublicMenu(storeHash) → MenuPayload` function.

---

### 82. Influencer Code Tracker

**`apps/influencer-codes/`** | Railway + Postgres | Free (up to 5 codes) · $14/mo Pro (unlimited, commission calculations, CSV export)

**Purpose:** Create dedicated discount codes for influencers and track revenue and order volume per code. Each influencer gets a unique BC coupon code; the app logs all orders that used each code, calculates attributed revenue, and shows a per-influencer performance dashboard. Distinct from a full affiliate system — no payout automation, just tracking.

**BigCommerce APIs:**
- `POST /v3/coupons` — create a coupon for each influencer
- `GET /v3/coupons/{id}` — read coupon details including redemption count
- `store/order/created` webhook — capture orders with coupon codes applied
- `GET /v2/orders/{id}` — read order total and coupon used

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model InfluencerCode {
  id           String   @id @default(cuid())
  storeHash    String
  name         String   -- influencer name
  handle       String?  -- social handle
  couponId     Int      -- BC coupon ID
  couponCode   String
  discountType String   -- 'percentage' | 'fixed'
  discountValue Float
  commissionPct Float   @default(0)
  active        Boolean @default(true)
  createdAt    DateTime @default(now())
}

model InfluencerOrder {
  id              String   @id @default(cuid())
  storeHash       String
  influencerCodeId String
  orderId         Int      @unique
  orderTotal      Float
  discountAmount  Float
  commissionAmount Float
  orderedAt       DateTime
}
```

**Screens:**
- Influencer list — name, handle, code, discount, orders attributed, revenue attributed, commission earned (Pro), active toggle
- Create influencer — name, handle, discount type + value, commission % (Pro), code (auto-suggested from handle)
- Per-influencer detail — order list with totals, attributed revenue chart over time, commission summary
- CSV export (Pro) — `influencer, code, orders, revenue, commission` for payment processing

**Webhooks:** `store/order/created` — check if `coupon_code` on the order matches any active influencer code; if yes, create an `InfluencerOrder` record.

**Implementation notes:**
- BC `store/order/created` webhook payload includes `coupon_code` if a coupon was used. Match this against `InfluencerCode.couponCode` to attribute the order.
- Commission calculation: `commissionAmount = (orderTotal - discountAmount) × commissionPct / 100`. Store as a field — do not recalculate on display as the commission rate may change over time.
- Coupon creation via BC API: `POST /v3/coupons` with `{ code, type: "percentage_discount", amount: X, applies_to: { entity: "products", ids: [] } }` — use `applies_to.entity = "order"` for a store-wide discount.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/webhook-handlers/order-created.ts` — handler that extracts `coupon_code` and creates an `InfluencerOrder` if matched.

---

### 83. Staff Notification Center

**`apps/staff-notifs/`** | Railway + Postgres | Free (email only) · $19/mo Pro (Slack, webhook, routing rules)

**Purpose:** Route BC webhook events to the right staff members based on configurable rules. Centralise all store alerts — new order, low stock, failed payment, new customer — into a single notification hub with per-staff routing. Unlike basic inventory alert emails, this app covers all event types and lets each staff member configure which events they receive.

**BigCommerce APIs (Webhooks):**
- `store/order/created`, `store/order/statusUpdated`
- `store/product/inventory/updated`
- `store/customer/created`
- `store/payment/*/failed` (if available)
- `GET /v2/users` — list staff for routing config

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model NotifRoute {
  id           String   @id @default(cuid())
  storeHash    String
  staffEmail   String
  staffName    String
  eventScopes  String[] -- e.g. ['store/order/created', 'store/product/inventory/updated']
  deliveryType String   -- 'email' | 'slack' | 'webhook'
  target       String   -- email address, Slack webhook URL, or HTTP URL
  active       Boolean  @default(true)
}

model NotifLog {
  id          String   @id @default(cuid())
  storeHash   String
  routeId     String
  eventScope  String
  summary     String
  deliveredAt DateTime @default(now())
  status      String   -- 'sent' | 'failed'
}
```

**Screens:**
- Routing rules — list of rules: staff name, events subscribed (as badge chips), delivery channel, active toggle, edit/delete
- Add route — staff picker (from BC sub-users), event scope multi-select (grouped by resource type), delivery type and target, test button
- Notification log — recent notifications sent per route with scope, summary, status, timestamp

**Webhooks:** All listed scopes. On receipt, look up matching routes in Postgres and dispatch.

**Implementation notes:**
- Event scope matching: a route with `eventScopes = ['store/order/created']` should fire on any `store/order/created` event. Support wildcard matching (`store/order/*`) for Pro — match using a simple prefix check.
- Notification summary: generate a human-readable summary per event type: "New order #1234 from John Smith — $149.00" for `store/order/created`. Keep a summary template per scope in `lib/notification-summaries.ts`.
- Deduplication: if the same event triggers multiple routes for the same staff member within 1 minute, batch them into a single notification to avoid flooding.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/notification-summaries.ts` — map of BC webhook scope → template function `(payload) → string`.

---

### 84. Quote-to-Order Converter

**`apps/quote-convert/`** | Railway + Postgres | Free · $19/mo Pro (quote PDF, approval workflow, expiry)

**Purpose:** Convert an approved B2B quote into a payable BC order by creating a pre-populated cart and generating a checkout link for the customer. Acts as the execution layer for quotes created in the Quote/RFQ Manager app (high difficulty, app 125). Can also be used standalone: merchant manually builds a quote in this app, sends the link, customer pays.

**BigCommerce APIs:**
- `POST /v3/carts` — create cart with quoted line items
- `PUT /v3/carts/{id}/items` — update quantities
- `POST /v3/carts/{id}/redirect_urls` — generate checkout URL
- `GET /v3/customers?email:in={}` — link quote to existing customer
- `GET /v3/catalog/products/{id}/variants` — validate product/variant IDs before cart creation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Quote {
  id           String    @id @default(cuid())
  storeHash    String
  reference    String    -- human-readable: Q-2026-0042
  customerEmail String
  customerId   Int?
  items        Json      -- [{ productId, variantId, quantity, agreedPrice }]
  notes        String?
  validUntil   DateTime?
  status       String    @default("draft")  -- 'draft' | 'sent' | 'approved' | 'converted' | 'expired'
  cartId       String?
  checkoutUrl  String?
  createdAt    DateTime  @default(now())
}
```

**Screens:**
- Quote list — reference number, customer email, line item count, total value, status badge, expiry date, actions (Send / Convert / View)
- Quote builder — customer email lookup, add product lines (product picker, variant, quantity, agreed price override), notes, valid-until date
- Convert to order — validates all products still exist and are purchasable, creates BC cart with agreed prices applied (via custom line items or coupon), generates checkout URL, emails it to the customer
- Quote PDF (Pro) — renders a branded PDF of the quote for formal B2B use; stored in R2

**Webhooks:** `store/order/created` — when an order is placed via the generated checkout URL, mark the quote as `converted`.

**Implementation notes:**
- Agreed price override: BC does not allow custom prices on normal products via the cart API. To apply a quoted price that differs from the catalog price, either: (a) create a temporary coupon for the difference, (b) use BC's custom line items (`custom_items` in the cart payload), or (c) temporarily update the product's `sale_price` and revert after checkout. Approach (b) is cleanest — custom line items bypass catalog pricing.
- Cart link expiry: `POST /v3/carts/{id}/redirect_urls` returns a URL valid for 24 hours. If the quote is sent and the customer doesn't act, the cron job re-generates the URL when they request it again.
- Reference number: auto-generate as `Q-{YYYY}-{zero-padded sequence}`. Store and increment the sequence in a dedicated Drizzle table.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/quotes.ts` — Drizzle repository CRUD plus `convertToCart(quote, accessToken) → { cartId, checkoutUrl }`.

---

### 85. Account Statement Generator

**`apps/account-statements/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (on-demand) · $19/mo Pro (automated monthly, custom branding, email delivery)

**Purpose:** Generate branded PDF account statements for B2B customers showing their order history, amounts due, payments made, and net terms balance for a given period. B2B merchants extending credit need to send periodic statements; doing this manually from BC is time-consuming. Pro automates monthly statement generation and email delivery.

**BigCommerce APIs:**
- `GET /v2/orders?customer_id={id}&min_date_created={}&max_date_created={}` — customer orders in period
- `GET /v2/orders/{id}` — order totals and payment status
- `GET /v3/customers/{id}` — customer name, company, address

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Statement {
  id            String    @id @default(cuid())
  storeHash     String
  customerId    Int
  periodStart   DateTime
  periodEnd     DateTime
  totalOrders   Float
  totalPaid     Float
  balanceDue    Float
  pdfUrl        String?
  sentAt        DateTime?
  generatedAt   DateTime  @default(now())
}
```

**Screens:**
- Customer picker — search by name or company name, show last statement date and current balance due
- Statement generator — date range picker, preview of order list before generating, "Generate PDF" button
- Statement history — past statements per customer with period, total, PDF download link
- Auto-send config (Pro) — monthly schedule toggle, from-name, email subject template, logo upload

**Webhooks:** None. Pro automated statements run on a Railway cron (`0 7 1 * *` — 7 AM on 1st of each month).

**Implementation notes:**
- PDF layout: customer header (name, company, address), store logo, statement period, table of orders (date, order number, amount, status), summary row (total orders, total paid, balance due). Use `puppeteer` on Railway to render HTML → PDF. Store in R2.
- Balance due calculation: BC does not have a native "amount paid vs invoiced" concept for B2B credit. Approximate: mark an order as "paid" if its status is `Completed` or `Shipped` with a `payment_method` that is not "Net Terms". This is a simplification — document the caveat.
- If using the Net Terms / PO Manager app (high difficulty, app 113), integrate directly to get accurate balance data.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2 + Puppeteer. Add `puppeteer` as a Railway dependency.

**Start with:** `lib/pdf/statement-renderer.ts` — function that accepts a `StatementData` object and returns a PDF `Buffer` via Puppeteer.

---

### 86. Custom PDF Invoice Builder

**`apps/pdf-invoices/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (basic template) · $19/mo Pro (custom branding, per-customer templates, auto-attach to order email)

**Purpose:** Generate branded PDF invoices for BC orders with full line-item detail, tax breakdown, PO number, payment terms, and company branding. BC's native order emails contain plain text summaries — no proper invoice PDF. This app auto-generates invoices on order creation and makes them downloadable from BC admin and optionally attaches them to order confirmation emails.

**BigCommerce APIs:**
- `store/order/created` webhook — trigger invoice generation
- `GET /v2/orders/{id}` — order header, billing address, payment method
- `GET /v2/orders/{id}/products` — line items
- `GET /v2/orders/{id}/taxes` — tax breakdown
- `GET /v2/orders/{id}/coupons` — applied discounts
- `GET /v2/store` — store name, address, logo

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Invoice {
  id          String    @id @default(cuid())
  storeHash   String
  orderId     Int       @unique
  invoiceNum  String    -- INV-2026-0042
  pdfUrl      String
  generatedAt DateTime  @default(now())
}

model InvoiceConfig {
  storeHash     String @id
  logoUrl       String?
  companyName   String?
  addressLine1  String?
  addressLine2  String?
  footerNote    String?
  paymentTerms  String @default("Due on receipt")
  invoicePrefix String @default("INV")
  nextNumber    Int    @default(1)
}
```

**Screens:**
- Invoice list — order number, invoice number, customer name, order total, PDF download link, regenerate button
- Invoice config — logo upload (→ R2), company name and address, footer note, payment terms text, invoice number prefix and start number
- Per-order invoice panel — summary + download PDF (accessible from order detail)

**Webhooks:** `store/order/created` — auto-generate invoice PDF, store in R2, log through Drizzle.

**Implementation notes:**
- Invoice number: increment `InvoiceConfig.nextNumber` in a Postgres transaction when generating a new invoice to prevent race conditions on concurrent webhook delivery.
- PDF layout: header with logo + company address; "Bill To" section (customer billing address); order summary table (description, qty, unit price, subtotal); tax lines; coupon/discount lines; grand total; footer with payment terms and invoice number. Render as HTML → PDF via Puppeteer.
- Auto-attach to order email (Pro): BC does not have a native email attachment API. Instead, include the R2 PDF URL as a download link in a BC `staff_notes` update (`PUT /v2/orders/{id}`) and optionally send a separate email with the PDF link via Resend.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2 + Puppeteer. Shares PDF generation infrastructure with Account Statement Generator (app 85) — extract to `packages/pdf-renderer/`.

**Start with:** `lib/pdf/invoice-renderer.ts` — function that accepts order detail and config and returns a PDF `Buffer`.

---

### 87. Storefront Backup

**`apps/backup/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (manual backup, 3 snapshots) · $19/mo Pro (scheduled, unlimited snapshots, selective restore)

**Purpose:** Snapshot a store's content — products, categories, pages, blog posts, redirects, and theme settings — to R2 as structured JSON. On demand restore of individual resources or full sections. Protects against accidental bulk deletes, bad imports, or botched theme edits. Pro adds scheduled daily backups and selective per-resource restore.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants,images,custom_fields,metafields&limit=250` — product snapshot
- `GET /v3/catalog/categories` — category snapshot
- `GET /v2/pages` — page snapshot
- `GET /v2/blog/posts` — blog snapshot
- `GET /v3/storefront/redirects` — redirect snapshot
- `GET /v3/themes/{uuid}/configurations/active` — theme config snapshot
- All corresponding `POST/PUT` endpoints — for restore

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model BackupSnapshot {
  id           String   @id @default(cuid())
  storeHash    String
  label        String
  sections     String[] -- ['products', 'categories', 'pages', ...]
  r2Key        String   -- path in R2 bucket
  sizeBytes    Int?
  status       String   @default("pending")
  createdAt    DateTime @default(now())
}

model RestoreJob {
  id          String   @id @default(cuid())
  snapshotId  String
  section     String
  status      String   @default("pending")
  restored    Int      @default(0)
  failed      Int      @default(0)
  startedAt   DateTime @default(now())
  completedAt DateTime?
}
```

**Screens:**
- Snapshot list — label, date, sections included, size, status (complete/in-progress/failed), download (raw JSON), restore button (Pro)
- Create backup — section checkboxes (select which resources to include), label input, "Start backup" button
- Restore (Pro) — select a snapshot; select section to restore; diff preview showing what will change; confirm
- Schedule (Pro) — daily backup time, retention count (keep last N snapshots)

**Webhooks:** None. Scheduled backups use a Railway cron job.

**Implementation notes:**
- Backup is a paginated crawl — paginate through all products (potentially thousands) with 250-per-page requests, accumulate in memory, write to R2 as a single gzipped JSON file. For large catalogs, stream to R2 incrementally using R2's multipart upload API.
- The R2 key structure: `backups/{storeHash}/{snapshotId}/{section}.json.gz`.
- Restore strategy: for each resource in the snapshot, attempt `PUT` first (update existing), fall back to `POST` (create new). Match by `id` for existing resources. Log failures to `RestoreJob`.
- Selective restore (Pro): let the merchant select specific products/pages from the snapshot diff — not just whole sections. This requires parsing the snapshot and rendering a selectable diff table.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. Multipart R2 upload pattern — document in `knowledge/infra/r2-uploads.md`.

**Start with:** `lib/backup-runner.ts` — orchestrates paginated BC fetches per section and writes to R2.

---

### 88. Wishlist Manager

**`apps/wishlists/`** | Railway + Postgres | Free · $14/mo Pro (admin visibility, sharing, email reminders)

**Purpose:** Enhanced wishlist management for BC stores. BC has a native Wishlists API but no merchant-facing visibility into what customers are wishing for. This app adds an admin dashboard showing most-wishlisted products (demand signal), per-customer wishlist views for CS teams, and Pro features including shareable wishlist links and automated "still on your wishlist?" email reminders.

**BigCommerce APIs:**
- `GET /v3/wishlists` — all wishlists across all customers
- `GET /v3/wishlists/{id}/items` — items in a wishlist
- `GET /v3/customers/{id}` — customer detail
- `GET /v3/catalog/products/{id}?include=images` — product detail for admin display
- `POST /v3/content/scripts` — inject "Share wishlist" button (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model WishlistSnapshot {
  id          String   @id @default(cuid())
  storeHash   String
  month       String   -- 'YYYY-MM'
  topProducts Json     -- [{ productId, wishCount }] top 20
  totalItems  Int
  snapshottedAt DateTime @default(now())
}

model WishlistReminder {
  id          String   @id @default(cuid())
  storeHash   String
  customerId  Int
  wishlistId  Int
  sentAt      DateTime @default(now())
}
```

**Screens:**
- Demand dashboard — top 10 most-wishlisted products with wish count, product image, current inventory level, "Low stock" flag if wishlisted > stocked
- Customer wishlists — searchable by customer email; shows their wishlist items with product names, prices, availability
- Reminder config (Pro) — days-since-add threshold (e.g. reminder if item in wishlist for 30+ days), email template, send frequency
- Share widget status (Pro) — shows whether the "Share wishlist" script is injected

**Webhooks:** None. Wishlist data is polled on demand from BC.

**Implementation notes:**
- BC's Wishlists API returns all wishlists with `GET /v3/wishlists?limit=250` — paginate through all. Fetch items per wishlist in parallel (batches of 20) to build the demand aggregation.
- Demand aggregation: count how many wishlists contain each product ID. This is O(wishlists × items) — cache the result in Postgres as a `WishlistSnapshot` updated once per day via a Railway cron job.
- "Low stock but high demand" flag: cross-reference top-wishlisted products with their current BC `inventory_level`. Products with more wish-listers than inventory units are flagged — these should be restocked first.
- Share wishlist (Pro): inject a "Share" button that generates a public URL at `/wishlist/{token}` showing the customer's public wishlist items.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/wishlists.ts` — typed wrappers for BC Wishlists API plus `aggregateDemand(wishlists) → Map<productId, count>`.

---

### 89. Saved Cart Manager

**`apps/saved-carts/`** | Railway + Postgres | Free (up to 5 saved carts) · $19/mo Pro (unlimited, shared carts, named cart templates)

**Purpose:** Let B2B customers save and name their active BC carts for later retrieval. Common scenario: a purchasing manager builds a cart for a regular reorder, saves it, and comes back next month to place the same order without rebuilding. Pro adds shared carts (multiple users in a company accessing the same saved cart) and named cart templates for recurring order patterns.

**BigCommerce APIs:**
- `GET /v3/carts/{id}` — snapshot the current cart
- `POST /v3/carts` — restore a saved cart (create new cart from saved line items)
- `GET /v3/catalog/products/{id}/variants` — validate products still exist before restore
- `POST /v3/content/scripts` — inject "Save cart" button into the storefront cart page

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SavedCart {
  id           String   @id @default(cuid())
  storeHash    String
  customerId   Int
  name         String
  items        Json     -- [{ productId, variantId, quantity }]
  totalValue   Float?
  sharedWithIds Int[]   -- customer IDs that can access this cart (Pro)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}
```

**Screens (admin):**
- Cart overview — total saved carts, most-saved products (demand signal), customer activity log
- Customer lookup — search by email, view their saved carts with item count and value

**Storefront widget (customer-facing):**
- "Save this cart" button injected into the cart page — opens a name input modal; POSTs to `/api/saved-carts/save` with the current `cartId` and customer ID
- "My saved carts" panel — accessible from account nav or a floating button; lists saved carts with name, item count, "Load" button that creates a new BC cart from saved items

**Webhooks:** None.

**Implementation notes:**
- Cart snapshot: when the customer saves a cart, fetch `GET /v3/carts/{cartId}` from BC to get current line items, then store `[{ productId, variantId, quantity }]` through Drizzle. Do not store the BC `cartId` — carts expire after 30 days.
- Cart restore: create a new BC cart via `POST /v3/carts` with the saved line items. Validate each product/variant still exists and is available before attempting. Unavailable items are skipped with a warning message.
- The "Save this cart" button reads the BC cart ID from `window.BCData.cart_id` (available on storefront cart pages for logged-in customers). Send this to `/api/saved-carts/save` which then fetches the cart server-side.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Two public storefront routes.

**Start with:** `lib/services/saved-carts.ts` — Drizzle repository CRUD plus `restoreCart(savedCart, accessToken) → { cartId, checkoutUrl }`.

---

### 90. Customer Welcome Flow

**`apps/welcome-flow/`** | Railway + Postgres | Free (1 welcome email) · $14/mo Pro (multi-step sequence, delay rules, personalisation)

**Purpose:** Send a configurable onboarding email sequence to new customer accounts — welcome email on day 0, "did you know?" on day 3, first-order incentive on day 7. Driven by `store/customer/created` webhook. Pro adds a visual sequence builder with delay rules, conditional steps (skip if customer placed an order), and personalisation tokens.

**BigCommerce APIs:**
- `store/customer/created` webhook — trigger sequence on new account creation
- `GET /v3/customers/{id}` — customer name, email, group
- `GET /v2/orders?customer_id={id}&limit=1` — check if customer has placed an order (for conditional steps)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model WelcomeSequence {
  id        String  @id @default(cuid())
  storeHash String  @unique
  steps     Json    -- [{ delayDays, subject, body, skipIfOrdered }]
  active    Boolean @default(true)
}

model WelcomeQueueItem {
  id          String    @id @default(cuid())
  storeHash   String
  customerId  Int
  customerEmail String
  stepIndex   Int       @default(0)
  nextSendAt  DateTime
  status      String    @default("pending")  -- 'pending' | 'sent' | 'skipped' | 'unsubscribed'
}
```

**Screens:**
- Sequence builder — drag-to-reorder step list; each step has delay (days after previous), email subject, email body (rich text with `{first_name}`, `{store_name}` tokens), "Skip if ordered" toggle (Pro)
- Queue view — upcoming sends per customer with scheduled time, step number, status
- Analytics — sent count, open rate (if tracking pixel enabled), unsubscribe count

**Webhooks:** `store/customer/created` — insert `WelcomeQueueItem` records for each step in the sequence, with `nextSendAt` calculated from the trigger date and each step's `delayDays`.

**Implementation notes:**
- A Railway cron job (`0 9 * * *`) queries `WelcomeQueueItem` records where `nextSendAt <= now() AND status = 'pending'`. For each, check the "skip if ordered" condition via BC API, then send the email (Resend/Postmark) and update status.
- Unsubscribe: include an unsubscribe link in every email (same JWT-signed mechanism as Review Request app). On click, set all remaining `WelcomeQueueItem` records for that customer to `status = 'unsubscribed'`.
- The first step (`delayDays: 0`) fires immediately on registration — the webhook handler sends it inline (not deferred to cron) to ensure the welcome email arrives promptly.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Email infrastructure shared with Review Request (app 52) and Restock Notifications (app 43) — consider a shared `packages/email-sender/` once three apps use it.

**Start with:** `lib/cron/welcome-sender.ts` — cron handler that queries due queue items and dispatches emails with condition checks.

---

### 91. Bulk Image Uploader

**`apps/bulk-images/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (up to 100 images/run) · $19/mo Pro (unlimited, ZIP upload, auto-match by SKU)

**Purpose:** Mass-upload images to BC products from a ZIP file or URL list. After importing a catalog via CSV, merchants are left with products that have no images — they must add images one by one in BC's UI. This app accepts a ZIP of images, extracts them, attempts to match each file to a product by SKU or filename convention, and uploads to BC.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&limit=50` — product list for matching
- `POST /v3/catalog/products/{id}/images` — upload image (multipart)
- `PUT /v3/catalog/products/{id}/images/{imageId}` — set `is_thumbnail`, `sort_order`

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model UploadJob {
  id            String   @id @default(cuid())
  storeHash     String
  sourceType    String   -- 'zip' | 'urls'
  totalFiles    Int
  matched       Int      @default(0)
  unmatched     Int      @default(0)
  uploaded      Int      @default(0)
  failed        Int      @default(0)
  status        String   @default("pending")
  unmatchedLog  Json?    -- filenames that had no matching product
  startedAt     DateTime @default(now())
  completedAt   DateTime?
}
```

**Screens:**
- Upload — ZIP file picker (→ R2 staging) or URL list textarea; matching strategy selector (filename = SKU / filename = product name / custom regex)
- Match preview — table of detected filenames alongside matched product names; unmatched files highlighted; allow manual override per row
- Progress — live upload counter: matched / uploaded / failed; unmatched file list for review
- Job history — past upload jobs with counts and unmatched log download

**Webhooks:** None.

**Implementation notes:**
- ZIP handling: upload the ZIP to R2 as staging, then extract server-side using the `yauzl` streaming unzip library. Do not load the entire ZIP into memory — stream each file entry, upload to BC immediately, discard.
- Filename matching: try SKU match first (`image.jpg` where `image` equals a product or variant SKU). Fall back to product name normalisation (lowercase, spaces → hyphens). Log any filename that matches nothing to `unmatchedLog`.
- BC image upload is multipart — pass the image `Buffer` as a `FormData` field. Set `is_thumbnail: true` on the first image per product if the product currently has zero images.
- Run in a Railway background job — large ZIPs can take minutes.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. ZIP staging in R2 then stream-extract pattern — document in `knowledge/infra/r2-uploads.md`.

**Start with:** `lib/image-matcher.ts` — pure function `matchFilename(filename, products[]) → { productId, variantId } | null`.

---

### 92. Image Optimizer

**`apps/image-optimizer/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (up to 50 images) · $19/mo Pro (unlimited, scheduled runs, WebP conversion)

**Purpose:** Compress and resize product images to reduce page load times and CDN costs. BC does not compress images on upload. Merchants with large catalogs often have 5–10 MB product images that slow their storefront. This app fetches product images from BC, runs them through Sharp, re-uploads optimised versions, and reports the size savings.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&limit=50` — product + image list
- `POST /v3/catalog/products/{id}/images` — re-upload optimised image
- `DELETE /v3/catalog/products/{id}/images/{imageId}` — remove original after confirming optimised upload succeeded

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model OptimizationRun {
  id              String   @id @default(cuid())
  storeHash       String
  totalImages     Int
  optimized       Int      @default(0)
  skipped         Int      @default(0)
  failed          Int      @default(0)
  originalBytes   BigInt   @default(0)
  optimizedBytes  BigInt   @default(0)
  status          String   @default("pending")
  startedAt       DateTime @default(now())
  completedAt     DateTime?
}

model ImageOptLog {
  id             String   @id @default(cuid())
  runId          String
  productId      Int
  imageId        Int
  originalBytes  Int
  optimizedBytes Int
  format         String
}
```

**Screens:**
- Scan — "Scan catalog" button fetches image metadata and estimates savings before committing; shows total images, estimated savings %, average current file size
- Config — max width (default 1200px), quality (default 85), convert to WebP toggle (Pro), skip already-optimised threshold (skip images under N KB)
- Run progress — optimised / skipped / failed counters, live savings total (MB saved so far)
- History — past runs with date, images processed, total MB saved, savings %

**Webhooks:** None. Scheduled runs (Pro) via Railway cron.

**Implementation notes:**
- Sharp processing: `sharp(buffer).resize({ width: maxWidth, withoutEnlargement: true }).jpeg({ quality }).toBuffer()`. For WebP: `.webp({ quality })`. Choose the format that produces the smaller file — compare JPEG and WebP outputs and use whichever is smaller.
- Do not delete the original until the re-upload succeeds and the new image ID is confirmed. Store the original BC image URL in `ImageOptLog` so it can be restored if needed.
- Skip threshold: if an image is already under 100 KB, skip it to avoid unnecessary processing and API calls.
- Download original: fetch the BC CDN URL as an `ArrayBuffer`. BC CDN URLs do not require authentication.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2 (temporary staging). Add `sharp` to package dependencies (native module — Railway handles this fine).

**Start with:** `lib/image-processor.ts` — function that accepts an image `Buffer` + config and returns an optimised `Buffer` + format + size stats.

---

### 93. Digital Asset Manager

**`apps/dam/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (500 MB storage) · $29/mo Pro (unlimited storage, team sharing, tagging, version history)

**Purpose:** A central repository for store marketing assets — product photos, brand logos, banners, campaign images, style guides. Staff upload assets once; everyone on the team can find and download them without rummaging through shared drives. Assets are stored in R2 and catalogued in Postgres with tags, folders, and usage links.

**BigCommerce APIs:**
- `GET /v2/store` — store name for branding
- No BC catalog API required — this is a standalone asset store within the BC admin embed

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Asset {
  id          String    @id @default(cuid())
  storeHash   String
  filename    String
  mimeType    String
  sizeBytes   Int
  r2Key       String
  publicUrl   String
  folderId    String?
  tags        String[]
  uploadedBy  String
  version     Int       @default(1)
  createdAt   DateTime  @default(now())
}

model AssetFolder {
  id        String  @id @default(cuid())
  storeHash String
  name      String
  parentId  String?
}

model AssetVersion {
  id        String   @id @default(cuid())
  assetId   String
  r2Key     String
  version   Int
  sizeBytes Int
  savedAt   DateTime @default(now())
}
```

**Screens:**
- Asset browser — grid or list view; folders in sidebar; search by name or tag; filter by file type (image/PDF/video)
- Upload — drag-and-drop multi-file upload directly to R2 via pre-signed URLs; folder selector, tag input, progress per file
- Asset detail — preview (image rendered, PDF embedded), metadata (size, type, uploader, date), tags, copy URL, download, version history (Pro)
- Usage stats (Pro) — which assets have been accessed most; last-accessed timestamp per asset

**Webhooks:** None.

**Implementation notes:**
- Upload flow: client requests a pre-signed R2 PUT URL from `/api/dam/presign` for each file. Client uploads directly to R2 (bypasses Railway). Client then calls `/api/dam/confirm` with the R2 key to create the Postgres `Asset` record.
- Storage quota: track `SUM(sizeBytes)` per `storeHash` in Postgres. Check before issuing each pre-signed URL — return 402 if over quota.
- Image preview: for images under 2 MB, render inline with `<img src={publicUrl}>`. For larger images or non-image files, show a file icon with filename and size.
- Pro version history: on re-upload of an existing asset (same filename in same folder), save the old R2 key to `AssetVersion` and increment `version` on the `Asset` record.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. Pre-signed upload pattern documented from app 22 and 40.

**Start with:** `app/api/dam/presign/route.ts` — generates R2 pre-signed PUT URL with quota check.

---

### 94. Product Feed Generator

**`apps/product-feeds/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (Google Shopping, manual refresh) · $19/mo Pro (Meta catalog, Pinterest, scheduled refresh, custom field mapping)

**Purpose:** Generate and host product feed files for Google Shopping, Meta (Facebook/Instagram) catalog, and Pinterest. BC has no native feed generator. Merchants currently use third-party apps or export CSVs manually. This app fetches the full catalog, maps fields to the required feed format, writes the XML/CSV to R2, and exposes a public URL the channel can pull from on a schedule.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=variants,images,custom_fields,metafields&limit=250` — full catalog paginated
- `GET /v3/catalog/categories` — category hierarchy for `product_type` mapping
- `GET /v3/catalog/brands` — brand for `brand` field
- `GET /v2/store` — currency, store URL

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model FeedConfig {
  id            String    @id @default(cuid())
  storeHash     String
  feedType      String    -- 'google_shopping' | 'meta_catalog' | 'pinterest'
  fieldMappings Json      -- { google_field: bc_field_or_metafield_key }
  excludeRules  Json?     -- exclude products matching conditions
  lastGenAt     DateTime?
  r2Key         String?
  publicUrl     String?
  scheduleHours Int       @default(24)
  active        Boolean   @default(true)
}

model FeedGenLog {
  id          String   @id @default(cuid())
  feedId      String
  productCount Int
  fileSizeBytes Int?
  status      String
  generatedAt DateTime @default(now())
}
```

**Screens:**
- Feed list — feed type badge, last generated timestamp, public URL (copy button), product count, schedule, regenerate button
- Feed builder — feed type selector, field mapping table (required + optional fields per spec), exclude rules (e.g. skip out-of-stock, skip products under $X)
- Preview — first 10 products rendered in the feed format before committing
- Public URL config — shows the R2 public URL to paste into Google Merchant Center / Meta Commerce Manager

**Webhooks:** `store/product/updated`, `store/product/created` — mark feed as stale; Pro tier triggers a background regeneration.

**Implementation notes:**
- Google Shopping XML uses the Google Product Data Specification namespace. Required fields: `id`, `title`, `description`, `link`, `image_link`, `availability`, `price`, `brand`, `gtin` (map from BC `upc`), `mpn`. Build field mapping as a configurable JSON — do not hardcode.
- Feed file is written to R2 as `feeds/{storeHash}/{feedId}.xml` with a `Content-Type: application/xml` metadata header. The R2 public URL is what the merchant pastes into the ad platform.
- For large catalogs, paginate BC API and stream the XML incrementally using a `TransformStream` writer to R2 multipart upload — do not accumulate all products in memory before writing.
- Meta catalog format is CSV with specific columns. Pinterest uses an RSS-style XML. Each format is a separate generator in `lib/feed-generators/`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2. R2 multipart streaming write — document in `knowledge/infra/r2-uploads.md`.

**Start with:** `lib/feed-generators/google-shopping.ts` — function that accepts a paginated product stream and writes Google Shopping XML to a `WritableStream`.

---

### 95. Social Proof Widgets

**`apps/social-proof/`** | Cloudflare Workers + D1 | Free (view count only) · $14/mo Pro (sales count, low stock, animated notifications)

**Purpose:** Inject social proof signals into the storefront — "X people viewing this", "Y sold in the last 24 hours", "Only Z left in stock". These are proven conversion rate optimisation tactics. All signals are computed server-side from BC data and served from the CF edge — no database queries at storefront runtime where possible.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the social proof script
- `GET /v3/catalog/products/{id}` — inventory level for "X left in stock"
- `GET /v2/orders?min_date_created={24hAgo}&limit=250` — recent orders for "Y sold" count
- `GET /v3/channels` — channel selector

**D1 Schema:**
```sql
CREATE TABLE proof_config (
  store_hash TEXT PRIMARY KEY,
  show_viewing INTEGER NOT NULL DEFAULT 1,
  show_sold INTEGER NOT NULL DEFAULT 1,
  show_stock INTEGER NOT NULL DEFAULT 1,
  stock_threshold INTEGER NOT NULL DEFAULT 10,  -- only show when stock < threshold
  sold_window_hours INTEGER NOT NULL DEFAULT 24,
  viewing_min INTEGER NOT NULL DEFAULT 2,       -- min random viewing count
  viewing_max INTEGER NOT NULL DEFAULT 18,      -- max random viewing count
  script_uuid TEXT
);

CREATE TABLE sold_cache (
  store_hash TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  sold_count INTEGER NOT NULL,
  cached_at INTEGER NOT NULL,
  PRIMARY KEY (store_hash, product_id)
);
```

**Screens:**
- Config panel — toggle each signal type, stock threshold input, sold window (last 12h / 24h / 48h), viewing count range (for the pseudo-random display), position selector (below price / near ATC button)
- Preview — PDP mockup showing the configured signals in context
- Script status — inject/remove toggle

**Webhooks:** None. Sold counts are cached in D1 and refreshed every hour via a CF Cron Trigger.

**Implementation notes:**
- "X people viewing" is simulated — a pseudo-random number within the configured `viewing_min`/`viewing_max` range, re-seeded on each PDP load by the script. This is the industry-standard approach; do not imply it is a real concurrent viewer count.
- "Y sold" count: the CF Cron Trigger runs `GET /v2/orders?min_date_created={window}&limit=250` for each active store, flattens line items, groups by product ID, and upserts `sold_cache` in D1. The storefront script fetches `/api/proof/sold?productId={id}&store={hash}` which reads D1 — fast CF edge response.
- "Only Z left": the script calls `/api/proof/stock?productId={id}&store={hash}` which proxies `GET /v3/catalog/products/{id}` and returns `inventory_level`. Cache at CF edge for 2 minutes.

**Monorepo fit:** Workers + Hyperdrive + Postgres + Cron Trigger. Script injection pattern.

**Start with:** `lib/social-proof-script.ts` — storefront IIFE that fetches signals and injects DOM elements near the ATC button.

---

### 96. Estimated Delivery Widget

**`apps/delivery-estimate/`** | Railway + Postgres | Free (global rule) · $14/mo Pro (per-carrier, per-zone, cutoff time, holiday calendar)

**Purpose:** Show "Estimated delivery: Mon, Jun 12 – Wed, Jun 14" on PDPs. Merchants lose sales because customers cannot tell when they will receive an order. This app configures processing time, carrier transit times, and order cutoff times, then renders an estimate widget on the PDP via BC Script injection.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the delivery estimate script
- `GET /v2/shipping/zones` — zones for per-region estimates (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model DeliveryConfig {
  id              String  @id @default(cuid())
  storeHash       String  @unique
  processingDays  Int     @default(1)
  minTransitDays  Int     @default(3)
  maxTransitDays  Int     @default(7)
  cutoffHour      Int     @default(14)    -- 2 PM local
  timezone        String  @default("America/New_York")
  excludeWeekends Boolean @default(true)
  holidayDates    Json    @default("[]")  -- ["YYYY-MM-DD"]
  scriptUuid      String?
}

model CarrierRule {
  id           String @id @default(cuid())
  storeHash    String
  carrierName  String
  zoneCode     String?
  minDays      Int
  maxDays      Int
}
```

**Screens:**
- Global config — processing days, transit day range, order cutoff time (with timezone), weekend exclusion toggle
- Holiday calendar (Pro) — date picker to mark non-processing days (holidays, shutdowns)
- Carrier rules (Pro) — per-carrier and optionally per-zone transit time overrides
- Preview — date calculator: enter today's date and order time, see what estimate would display

**Webhooks:** None.

**Implementation notes:**
- The injected script computes the delivery window entirely client-side using the config fetched from `/api/delivery/config?store={hash}` (public, cached 1 hour). It uses the visitor's local time vs the configured cutoff to determine whether today's orders are processed today or tomorrow.
- Date arithmetic: skip weekends and holiday dates. Implement a `addBusinessDays(date, days, holidays[]) → Date` function in the script. The holiday list is injected into the script at injection time (not fetched at runtime) to keep the widget self-contained.
- The widget injects a `<span>` near the ATC button: "Estimated delivery: {minDate} – {maxDate}". Format dates with `Intl.DateTimeFormat`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Storefront config endpoint is public — document in `docs/public-routes.md`.

**Start with:** `lib/delivery-calculator.ts` — pure function `estimateDelivery(config, now) → { earliest: Date, latest: Date }`.

---

### 97. Account Approval Flow

**`apps/account-approval/`** | Railway + Postgres | Free · $14/mo Pro (custom approval form, auto-approve rules, Slack notifications)

**Purpose:** Require manual or rule-based approval of new B2B customer accounts before they can purchase. When a new customer registers, the app puts them in a "pending" state, notifies the merchant, and only enables purchasing after the merchant approves. Pro adds a custom registration form (company name, VAT ID, purchase volume) and auto-approve rules.

**BigCommerce APIs:**
- `store/customer/created` webhook — intercept new registrations
- `PUT /v3/customers/{id}` — update customer group to "Pending" on registration, then to "Approved" group on approval
- `GET /v3/customer-groups` — groups list to configure Pending and Approved group IDs
- `GET /v3/customers/{id}` — customer detail for admin review

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ApprovalRequest {
  id            String    @id @default(cuid())
  storeHash     String
  customerId    Int       @unique
  customerEmail String
  companyName   String?
  formData      Json?     -- custom form fields
  status        String    @default("pending")
  reviewedBy    String?
  reviewedAt    DateTime?
  notes         String?
  createdAt     DateTime  @default(now())
}

model ApprovalConfig {
  storeHash        String  @id
  pendingGroupId   Int
  approvedGroupId  Int
  rejectedGroupId  Int?
  notifyEmail      String?
  notifySlack      String?
  autoApproveRules Json?   -- [{ field, operator, value }]
}
```

**Screens:**
- Config — pending/approved/rejected customer group selectors, notification email/Slack, auto-approve rules (Pro)
- Approval queue — pending requests table: customer name, email, company, registration date, "Approve" / "Reject" buttons, add-notes drawer
- Approved/rejected history — past decisions with reviewer and timestamp
- Custom form builder (Pro) — add extra fields (company name, VAT ID, annual spend) to the registration flow via a BC Script injection

**Webhooks:** `store/customer/created` — assign customer to the "Pending" group and create an `ApprovalRequest` record.

**Implementation notes:**
- The "Pending" customer group should have a BC price list or visibility rule that blocks purchasing (e.g. hide prices, disable checkout for that group). Configure this in BC separately — document the setup step in the app's onboarding.
- On `store/customer/created`, evaluate auto-approve rules (Pro) against the customer data. If all rules pass, skip the queue and approve immediately. Useful for rule like "email domain is @known-company.com".
- Merchant email notification on new request: send via Resend with customer name, email, company, and a direct link into the approval queue.
- Rejection: move customer to the "Rejected" group and send a rejection email to the customer with optional notes.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/webhook-handlers/customer-created.ts` — handler that creates `ApprovalRequest`, runs auto-approve rules, and sends notifications.

---

### 98. Shipping Label Generator

**`apps/shipping-labels/`** | Railway + Postgres | Free (5 labels/day) · $29/mo Pro (unlimited, bulk generation, carrier selection, tracking sync)

**Purpose:** Generate shipping labels from within BC admin for orders that are ready to ship. The merchant selects an order, confirms the shipment details, and the app calls EasyPost to purchase a label, stores the tracking number, and updates the BC order with the shipment. Eliminates switching between BC and a separate shipping platform for small merchants.

**BigCommerce APIs:**
- `GET /v2/orders?status_id=11&limit=50` — awaiting fulfillment orders
- `GET /v2/orders/{id}` — order detail with shipping address
- `GET /v2/orders/{id}/products` — line items for weight/dimension reference
- `POST /v2/orders/{id}/shipments` — create shipment record on BC order with tracking number
- `PUT /v2/orders/{id}` — update order status to "Shipped"

**External APIs:**
- EasyPost `POST /v2/shipments` — get rates and purchase label
- EasyPost `GET /v2/trackers` — poll tracking events

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ShipmentRecord {
  id             String    @id @default(cuid())
  storeHash      String
  orderId        Int
  easypostId     String
  trackingNumber String
  carrier        String
  service        String
  labelUrl       String
  rateAmount     Float
  rateCurrency   String
  status         String    @default("pre_transit")
  purchasedAt    DateTime  @default(now())
  deliveredAt    DateTime?
}
```

**Screens:**
- Order queue — orders awaiting fulfillment with recipient name, destination, item count, weight total; "Create label" button per order
- Label creator — order summary, package dimensions input (L×W×H, weight), carrier + service picker (live rates from EasyPost), selected rate price, "Purchase label" button
- Label viewer — rendered label image (PDF/ZPL), print button, tracking number, "Mark as shipped" button (updates BC order)
- Tracking dashboard (Pro) — all active shipments with current status, last event, estimated delivery

**Webhooks:** None for incoming. Outgoing: BC `POST /v2/orders/{id}/shipments` on label purchase.

**Implementation notes:**
- EasyPost rate fetch: `POST /v2/shipments` with `{ from_address, to_address, parcel }` returns a list of rates across connected carriers. Do not purchase yet — only buy when the merchant confirms. Purchase with `POST /v2/shipments/{id}/buy` and `{ rate: { id } }`.
- Label URL: EasyPost returns a `label_url` (PDF). Render in an `<iframe>` for print. ZPL labels require a Zebra printer — surface as a download link only.
- Weight accumulation: sum `weight × quantity` for all line items. If products have no weight set, prompt the merchant to enter package weight manually.
- After label purchase, call `POST /v2/orders/{id}/shipments` with `{ tracking_number, shipping_provider, tracking_carrier }` to create the BC shipment record. This triggers BC's native shipping notification email to the customer.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Add `EASYPOST_API_KEY` to `.env.example`. Pattern shared with Carrier Rate Comparator (app 58) — consider a shared `packages/easypost-client/`.

**Start with:** `lib/services/easypost.ts` — shared EasyPost client (also used by app 58). Extend with `purchaseLabel(shipmentId, rateId)`.

---

### 99. Donation / Round-up Manager

**`apps/donations/`** | Railway + Postgres | Free (1 charity) · $14/mo Pro (multiple charities, custom amounts, monthly reporting)

**Purpose:** Add a round-up-to-charity option at BC checkout. When a customer's order total is $47.60, they are offered the option to round up to $48.00 with the $0.40 going to charity. The app injects a Checkout SDK extension for the round-up prompt, logs all donations against orders, and generates monthly donation reports for the merchant.

**BigCommerce APIs:**
- Checkout SDK (client-side) — inject round-up prompt into payment step
- `POST /v3/content/scripts` — inject Checkout SDK extension script
- `store/order/created` webhook — log the donation amount from the order
- `GET /v2/orders/{id}` — order total to calculate round-up amount

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model DonationConfig {
  storeHash    String  @id
  charityName  String
  charityUrl   String?
  logoUrl      String?
  roundUpOnly  Boolean @default(true)   -- true = round-up; false = fixed amounts
  fixedAmounts Json    @default("[1,2,5]")
  active       Boolean @default(true)
  scriptUuid   String?
}

model DonationLog {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int      @unique
  amount      Float
  currency    String
  donatedAt   DateTime @default(now())
}
```

**Screens:**
- Config — charity name, logo upload, website URL, mode (round-up / fixed amounts), fixed amount options if applicable, activate toggle
- Donation log — table of all donations: order number, customer, amount, date; running total
- Monthly report (Pro) — total donated per month chart; CSV export for remitting to the charity

**Webhooks:** `store/order/created` — if the order includes a donation line item (custom item added by the Checkout SDK), create a `DonationLog` record.

**Implementation notes:**
- Round-up implementation: the Checkout SDK script reads the order subtotal via `checkoutService.getState().data.getCheckout().cart.baseAmount`, calculates `Math.ceil(total) - total`, and adds a custom line item for the difference via `checkoutService.updateCart({ lineItems: { customItems: [{ name: 'Donation to {charityName}', quantity: 1, unitPrice: roundUpAmount }] } })`.
- Opt-in: the round-up must be customer-opted-in — render a checkbox "Round up my order to $XX for {Charity}?" The custom line item is only added if checked.
- Donation detection on webhook: the `store/order/created` payload includes line items. Identify the donation by the custom item name prefix "Donation to". Extract the amount and log it.
- BC does not have a native "charity" line item concept — the round-up amount appears as a regular line item. This means it is taxable in some jurisdictions — surface a disclaimer.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Checkout SDK pattern from app 46.

**Start with:** `lib/checkout-sdk-donation-script.ts` — Checkout SDK extension that manages the round-up checkbox and custom line item.

---

### 100. Sales Dashboard

**`apps/sales-dashboard/`** | Railway + Postgres | Free (last 30 days) · $19/mo Pro (custom date ranges, channel breakdown, product drill-down, CSV export)

**Purpose:** A custom analytics dashboard that surfaces insights BC's built-in reporting lacks — revenue by channel, AOV trend, top products by revenue vs by units, new vs returning customer split, and cohort-level repeat purchase rate. Built from BC order data pulled and cached in Postgres, so queries are fast even for large stores.

**BigCommerce APIs:**
- `GET /v2/orders?limit=250&min_date_created={}` — historical order pull
- `GET /v2/orders/{id}/products` — line items for product-level revenue
- `GET /v3/channels` — channel names for breakdown
- `store/order/statusUpdated` webhook — keep data current as orders arrive

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model OrderFact {
  id           String   @id @default(cuid())
  storeHash    String
  orderId      Int      @unique
  channelId    Int?
  customerId   Int?
  isNewCustomer Boolean
  revenue      Float
  discount     Float    @default(0)
  tax          Float    @default(0)
  currency     String
  status       String
  orderedAt    DateTime
}

model LineItemFact {
  id          String @id @default(cuid())
  storeHash   String
  orderId     Int
  productId   Int
  variantId   Int?
  productName String
  quantity    Int
  unitPrice   Float
  totalPrice  Float
}
```

**Screens:**
- KPI row — Total Revenue, Orders, AOV, New Customers; all with % change vs previous period
- Revenue chart — daily/weekly/monthly line chart; toggle channel overlay (Pro)
- Top products table — product name, units sold, revenue, % of total; toggle revenue vs units sort
- Customer split — new vs returning donut chart; repeat purchase rate
- Channel breakdown (Pro) — revenue per channel as bar chart with AOV overlay

**Webhooks:** `store/order/statusUpdated` — upsert `OrderFact` on order completion.

**Implementation notes:**
- "New customer" classification: a customer whose first-ever order is the current order. Determine by checking `MIN(orderedAt)` for the customer ID in `OrderFact`. On initial import, compute this from order history sort.
- Initial data load: paginate all historical orders on first install. For stores with multi-year history, run as a background job with progress indicator.
- Query performance: all dashboard queries run against Postgres with indexes on `(storeHash, orderedAt)` and `(storeHash, productId)`. Do not query BC API at dashboard view time — always read from Postgres.
- Currency handling: store revenue in the original currency. If the store has multiple currencies, normalise to the store's default currency using the exchange rate at order time (from `GET /v2/orders/{id}` `currency_exchange_rate` field).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/analytics/order-importer.ts` — paginated BC order pull that upserts `OrderFact` and `LineItemFact` records.

---

## Difficulty: High

---

### 101. Product Bundles

**`apps/bundles/`** | Railway + Postgres | Free (3 bundles) · $49/mo Pro (unlimited, dynamic pricing, component inventory tracking)

**Purpose:** Create product bundles — a parent SKU composed of multiple component products — with optional bundle-level pricing discounts. When a bundle is purchased, the app decrements inventory on each component individually. BC has no native bundle concept; this app builds it on top of BC's catalog and order webhook system.

**BigCommerce APIs:**
- `POST /v3/catalog/products` — create the bundle as a distinct BC product
- `GET /v3/catalog/products/{id}/variants` — component product variants
- `store/order/created` webhook — detect bundle purchase and decrement components
- `PUT /v3/catalog/products/{id}/variants/{id}` — update component inventory on bundle purchase
- `store/product/inventory/updated` — detect when a component goes out of stock

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Bundle {
  id            String  @id @default(cuid())
  storeHash     String
  name          String
  bcProductId   Int     -- the BC product created for this bundle
  discountType  String  @default("none")  -- 'none' | 'percentage' | 'fixed'
  discountValue Float   @default(0)
  active        Boolean @default(true)
  createdAt     DateTime @default(now())
}

model BundleComponent {
  id        String @id @default(cuid())
  bundleId  String
  productId Int
  variantId Int?
  quantity  Int    @default(1)
}
```

**Screens:**
- Bundle list — bundle name, component count, discount, BC product link, active toggle
- Bundle builder — name, component picker (search products/variants, set quantity per component), pricing rule (none / % off / $ off / custom bundle price), preview of final price vs sum of components
- Inventory status — real-time view of each bundle's available quantity (limited by the lowest-stock component), stock warning badges

**Webhooks:**
- `store/order/created` — when an order contains the bundle's BC product ID, look up the bundle, then `PUT` each component's inventory down by `quantity × ordered_qty`
- `store/product/inventory/updated` — when a component goes out of stock, check all bundles containing it and auto-disable them (set BC product availability to `disabled`)

**Implementation notes:**
- Bundle availability: the bundle can only be ordered if ALL components have sufficient inventory. Compute `Math.floor(component.inventory / component.quantity)` for each component; the bundle's available quantity is the minimum across all components. Update the bundle BC product's `inventory_level` to this value whenever any component's inventory changes.
- The bundle BC product is a real BC product (purchasable, has its own SKU, image, description) — it just has no independent inventory. The app manages the inventory figure by writing to the BC product's `inventory_level` field whenever a component changes.
- Race condition risk: two customers purchasing the last bundle simultaneously. Mitigate with a Postgres advisory lock on the bundle ID during the inventory decrement webhook handler.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Inventory management is the hardest part — plan for eventual consistency.

**Start with:** `lib/services/bundle-inventory.ts` — computes available bundle quantity from component inventory and updates BC.

---

### 102. Custom Pages CMS

**`apps/pages-cms/`** | Railway + Postgres | Free (5 pages) · $29/mo Pro (unlimited, components library, scheduling, version history)

**Purpose:** A structured content editor for BC static pages — richer than BC's native WYSIWYG, with component-based layouts (hero, features grid, testimonials, CTA sections), page scheduling, and version history. Merchants build pages visually in the app; the app writes the compiled HTML to BC's Pages API.

**BigCommerce APIs:**
- `GET /v2/pages` — list existing BC pages
- `POST /v2/pages` — create new page
- `PUT /v2/pages/{id}` — update page content (compiled HTML from editor)
- `DELETE /v2/pages/{id}` — delete

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PageDraft {
  id          String   @id @default(cuid())
  storeHash   String
  bcPageId    Int?     -- null until first publish
  title       String
  slug        String
  content     Json     -- component tree: [{ type, props }]
  status      String   @default("draft")  -- 'draft' | 'published' | 'scheduled'
  publishAt   DateTime?
  version     Int      @default(1)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model PageVersion {
  id        String   @id @default(cuid())
  pageId    String
  content   Json
  version   Int
  savedAt   DateTime @default(now())
}
```

**Screens:**
- Page list — title, slug, status badge, last edited, publish/unpublish toggle, edit/delete
- Page editor — component palette on the left (Hero / Feature Grid / Text / Image / CTA / Testimonials / HTML block); canvas in centre with drag-drop layout; props panel on right for selected component; live preview toggle
- Schedule (Pro) — date+time picker to auto-publish or auto-unpublish
- Version history (Pro) — list of saved versions; restore button; side-by-side diff of component trees

**Webhooks:** None. Scheduled publish via Railway cron.

**Implementation notes:**
- The component tree is a JSON array of `{ type, props }` objects stored in Postgres. On publish, a `compileToHtml(componentTree) → string` function renders each component to HTML using a simple template map, then `PUT /v2/pages/{id}` with the compiled HTML.
- Component templates are defined in `lib/page-components/` — one file per component type (Hero, FeatureGrid, etc.) exporting a `renderHtml(props) → string` function and a `defaultProps` object for the editor's prop panel.
- The editor canvas uses `@dnd-kit/sortable` for drag-to-reorder components. Prop editing uses a dynamically-generated form based on each component's prop schema.
- This app intentionally does not use a headless CMS — all data stays in Postgres. If the merchant also uses the Payload CMS, content can be imported via the CMS REST API as a Pro feature.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Component template system is a new pattern — document in `docs/page-components.md`.

**Start with:** `lib/page-components/index.ts` — registry of component types with their `renderHtml` and `defaultProps` exports.

---

### 103. Faceted Nav Builder

**`apps/faceted-nav/`** | Railway + Postgres | Free (view only) · $49/mo Pro (edit facet config, reorder, custom labels, exclusion rules)

**Purpose:** Configure search facets and category filters on the BC storefront through a visual UI. BC's faceted search is controlled through raw JSON configuration or theme files — there is no merchant-facing UI. This app reads the current facet configuration, renders it visually, and writes changes back via the BC Search Configuration API.

**BigCommerce APIs:**
- `GET /v3/catalog/search` — current search configuration including facets
- `PUT /v3/catalog/search` — update facet configuration
- `GET /v3/catalog/categories` — category list for category-specific facet rules (Pro)
- `GET /v3/catalog/options` — option sets that can become facets

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model FacetSnapshot {
  id          String   @id @default(cuid())
  storeHash   String
  config      Json     -- stored BC search config
  savedAt     DateTime @default(now())
  label       String?
}
```

**Screens:**
- Facet list — visual drag-to-reorder list of active facets; each facet shows type (price range / rating / brand / option / category), label, enabled toggle
- Facet editor (Pro) — custom display label, min/max for price range facet, exclude specific values from appearing in a facet (e.g. remove an internal brand from the brand facet)
- Category overrides (Pro) — configure different facet sets per category
- Snapshot/restore — save current config before making changes (uses `FacetSnapshot`); restore previous snapshot if something breaks

**Webhooks:** None.

**Implementation notes:**
- BC's `PUT /v3/catalog/search` is a full-replace endpoint — it replaces the entire search configuration. Always fetch the current config, merge changes, and PUT the complete object. Never send a partial config.
- Facet ordering: the `sort` field on each facet in the BC config controls display order. Drag-to-reorder updates `sort` values across all facets and PUTs the full updated config.
- The snapshot feature (using Postgres) is critical here — BC has no undo. Always save a `FacetSnapshot` immediately before any `PUT` operation.
- This app has a high risk of breaking the storefront if misconfigured. Surface a prominent warning and always show "Restore last snapshot" prominently.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Snapshot pattern shared with Theme Settings Manager (app 36).

**Start with:** `lib/services/search-config.ts` — typed wrapper for `GET/PUT /v3/catalog/search` with snapshot creation on every PUT.

---

### 104. Free Gift with Purchase

**`apps/free-gift/`** | Railway + Postgres | Free (1 active rule) · $29/mo Pro (unlimited rules, per-product triggers, customer-group targeting)

**Purpose:** Automatically add a free gift product to the customer's cart when their order meets a threshold. Rules are: "Spend $X, get Product Y free". When the threshold is met, the gift is injected into the cart; if the customer removes items below the threshold, the gift is removed. Driven by storefront cart events and a BC Promotions + cart manipulation approach.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — gift product picker
- `POST /v3/promotions` — create a BC promotion that discounts the gift product to $0 when threshold is met
- `POST /v3/content/scripts` — inject the cart-watching script
- `GET /v3/customer-groups` — group targeting (Pro)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model GiftRule {
  id              String   @id @default(cuid())
  storeHash       String
  name            String
  thresholdAmount Float
  giftProductId   Int
  giftVariantId   Int?
  promotionId     Int?     -- BC promotion ID for the $0 discount
  customerGroupId Int?
  active          Boolean  @default(true)
  startsAt        DateTime?
  endsAt          DateTime?
}
```

**Screens:**
- Rule list — threshold amount, gift product name with thumbnail, active dates, status, edit/delete
- Rule builder — threshold input, gift product picker (with variant selector), customer group (Pro), date range, preview of cart message
- Rule status — shows active BC promotions linked to each rule

**Webhooks:** None for incoming. Creates a BC Promotion on rule activation.

**Implementation notes:**
- Implementation strategy: use BC Promotions API to create a `percentage_discount` promotion (100% off) that applies to the specific gift product SKU when the cart exceeds the threshold. This lets BC handle the discount natively at checkout rather than requiring cart manipulation.
- The injected script watches cart state and injects a message banner: "You qualify for a free {gift}! It will be added at checkout." Do not add the product to the cart in the script — the BC promotion handles the discount at checkout. This avoids the complexity of cart mutation and the edge cases around removing gifts.
- If cart manipulation is preferred (gift appears in cart): use `checkoutService.addLineItems` from the Checkout SDK. This requires the Checkout SDK pattern (app 46) and adds significant complexity for handling gift removal.
- Railway is required for persistent rule and promotion management.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. BC Promotions API is a new surface — document in `knowledge/bigcommerce/promotions-api.md`.

**Start with:** `lib/services/gift-rules.ts` — CRUD plus `activateRule(rule, accessToken)` which creates the BC promotion and links the ID.

---

### 105. Upsell & Cross-sell Rules

**`apps/upsell/`** | Railway + Postgres | Free (3 rules) · $39/mo Pro (unlimited, cart-level upsells, AI product recommendations)

**Purpose:** Rule-based product recommendations injected into the PDP and cart. "Customers who buy X also buy Y", "Frequently bought together", and "Upgrade to the Pro version". Rules are configured in the admin; the widget fetches matching recommendations and renders them on the storefront. More dynamic than Related Products Curator (app 59) — rules fire based on what is in the cart, not statically per product.

**BigCommerce APIs:**
- `GET /v3/catalog/products?include=images&id:in={}` — fetch recommended product details
- `POST /v3/content/widget-templates` — register upsell widget
- `POST /v3/content/widgets` — place on PDP and cart page regions
- `GET /v3/catalog/products?limit=250` — product picker for rule building

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model UpsellRule {
  id              String   @id @default(cuid())
  storeHash       String
  name            String
  triggerType     String   -- 'product_view' | 'cart_contains' | 'cart_value'
  triggerValue    Json     -- { productIds: [] } or { minValue: 100 }
  recommendationType String -- 'specific' | 'same_category' | 'same_brand'
  recommendedIds  Int[]
  displayLocation String   -- 'pdp' | 'cart' | 'both'
  active          Boolean  @default(true)
}
```

**Screens:**
- Rule list — trigger description, recommendation type, display location, active toggle, edit/delete
- Rule builder — trigger type selector, trigger value config, recommendation type, specific product picker, display location toggle, preview
- Analytics (Pro) — impressions per rule, click-through rate, attributed revenue (orders that included a recommended product)

**Webhooks:** None.

**Implementation notes:**
- Rule evaluation is done server-side. The storefront widget calls `/api/upsell/recommendations?store={}&productId={}&cartIds={}` which evaluates active rules against the current context and returns a list of recommended product IDs. Cache the response at CF edge for 2 minutes.
- Cart-level triggers require the widget to read the current cart contents. On cart page, use `window.BCData.cart_data.line_items` to extract current product IDs, then pass them to the recommendations endpoint.
- Analytics (Pro): log widget impressions and click events via `navigator.sendBeacon`. Match orders containing recommended products using `store/order/created` webhook — check if any line items were previously surfaced as recommendations within the last session.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Widget pattern from `apps/widgets/`. Recommendation endpoint is a semi-public route (no BC session needed, store-scoped) — document in `docs/public-routes.md`.

**Start with:** `lib/rule-evaluator.ts` — function that accepts a context `{ productId, cartProductIds, cartValue }` and a rules array, returns matching recommended product IDs.

---

### 106. Delivery Date Picker

**`apps/delivery-picker/`** | Railway + Postgres | Free (basic date picker) · $39/mo Pro (blackout dates, per-zone lead times, time-slot selection)

**Purpose:** Let customers choose their preferred delivery date at checkout. The selected date is stored on the order as a metafield and visible to the merchant in a fulfilment dashboard. Common for food delivery, flower shops, and any merchant fulfilling on a schedule. Uses the BC Checkout SDK to inject the date picker into the checkout flow.

**BigCommerce APIs:**
- Checkout SDK — inject date picker into the Shipping step
- `POST /v3/content/scripts` — inject Checkout SDK extension
- `POST /v2/orders/{id}/metafields` — store selected date
- `GET /v2/orders?status_id=11&limit=100` — orders in fulfilment dashboard

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model DeliveryPickerConfig {
  storeHash        String  @id
  leadTimeDays     Int     @default(1)
  maxDaysAhead     Int     @default(14)
  excludeWeekends  Boolean @default(false)
  blackoutDates    Json    @default("[]")
  timeSlots        Json    @default("[]")  -- [{ label: "9am-12pm", value: "09:00" }]
  scriptUuid       String?
}

model DeliveryBooking {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int      @unique
  date        String   -- 'YYYY-MM-DD'
  timeSlot    String?
  bookedAt    DateTime @default(now())
}
```

**Screens:**
- Config — lead time days, max days ahead, weekend exclusion, blackout date calendar (holiday picker), time slot editor (Pro)
- Fulfilment dashboard — calendar view of booked delivery dates; click a date to see all orders for that day; list view with order number, customer, items, time slot
- Script status — inject/remove toggle

**Webhooks:** `store/order/created` — read the selected date from the order's metafield (set by Checkout SDK) and create a `DeliveryBooking` record for the fulfilment dashboard.

**Implementation notes:**
- The Checkout SDK injects a date picker (`<input type="date">` with min/max and disabled dates) after the shipping method selector. On change, store the selected date in `sessionStorage`. The `store/order/created` webhook reads the order metafield that the Checkout SDK writes via `/api/delivery/store` (a client-side POST before order placement).
- Available dates computation: start from `today + leadTimeDays`, filter out weekends (if configured) and blackout dates, allow up to `maxDaysAhead` days from today. Compute client-side in the Checkout SDK script.
- Timing problem: the Checkout SDK cannot write BC order metafields directly (no auth token in browser). Instead, the Checkout SDK POSTs the selected date to `/api/delivery/pending` (public, keyed by cart ID) before payment. The `store/order/created` webhook reads this and writes the metafield server-side.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Checkout SDK pattern from apps 46 and 99. Cart-to-order data bridging pattern — document in `knowledge/bigcommerce/checkout-sdk.md`.

**Start with:** `lib/checkout-sdk-datepicker-script.ts` — Checkout SDK extension with date picker and `sessionStorage`/pending-POST pattern.

---

### 107. RMA / Returns Manager

**`apps/returns/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Free (manual returns) · $49/mo Pro (self-service portal, automated rules, label generation)

**Purpose:** A structured returns and RMA workflow for BC merchants. Customers submit return requests via a self-service portal; the merchant reviews and approves/rejects; approved returns trigger label generation (via EasyPost) and a refund or exchange. Replaces email-based return coordination with a trackable system.

**BigCommerce APIs:**
- `GET /v2/orders/{id}` — order detail for return eligibility check
- `GET /v2/orders/{id}/products` — line items for return item picker
- `POST /v2/orders/{id}/refunds` — issue refund for approved return
- `POST /v2/orders/{id}/shipments` — log return shipment tracking
- `PUT /v2/orders/{id}` — update order status

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ReturnRequest {
  id             String    @id @default(cuid())
  storeHash      String
  orderId        Int
  customerId     Int?
  customerEmail  String
  items          Json      -- [{ productId, variantId, quantity, reason }]
  reason         String
  condition      String    -- 'unopened' | 'opened' | 'damaged'
  resolution     String    -- 'refund' | 'exchange' | 'store_credit'
  status         String    @default("pending")
  returnTrackingNumber String?
  labelUrl       String?
  refundAmount   Float?
  notes          String?
  createdAt      DateTime  @default(now())
  resolvedAt     DateTime?
}
```

**Screens (merchant admin):**
- Returns queue — pending requests with order number, customer, items, reason, requested resolution, age in queue; approve/reject with notes
- Return detail — full request with item list, condition, resolution type, history of status changes; approve → triggers label generation and refund; reject → sends rejection email
- Analytics — return rate per product, most common return reasons, average resolution time

**Screens (customer portal at `/returns/{orderToken}`):**
- Return form — order item picker (checkboxes), quantity per item, reason selector, condition selector, preferred resolution

**Webhooks:** None required for the core flow.

**Implementation notes:**
- Customer portal: accessible via a link in BC's order confirmation email (or a "Start a return" link on the order history page). The URL contains a signed JWT encoding `{ orderId, storeHash }`. No customer login required.
- Return eligibility: check if the order was placed within the return window (e.g. 30 days). Compute from `order.date_created`. Surface ineligible orders with an explanation rather than a broken form.
- Refund issuance (Pro): BC `POST /v2/orders/{id}/refunds` accepts `{ items, shipping_amount, reason }`. Match return items to BC order product IDs. This requires the order to have a payment method that supports refunds via BC (not all do).
- Return label: generate via EasyPost (same integration as app 98) with the customer's address as `from` and the store's address as `to`. Send the label URL to the customer via email.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres + R2 + EasyPost. Customer portal is a public-facing route — document in `docs/public-routes.md`. Shares EasyPost client with app 98.

**Start with:** `lib/services/returns.ts` — Drizzle repository CRUD for `ReturnRequest` plus `checkEligibility(orderId, windowDays)`.

---

### 108. Customer Segmenter

**`apps/segmenter/`** | Railway + Postgres | Free (view segments) · $49/mo Pro (create segments, sync to BC customer groups, scheduled refresh)

**Purpose:** Build behavioural customer segments from BC order history — "Spent over $500 in last 90 days", "Bought from category X but not Y", "Has not ordered in 6 months (at-risk)". Sync segments to BC customer groups so price lists, promotions, and email targeting can reference them. Segments auto-refresh on a configurable schedule.

**BigCommerce APIs:**
- `GET /v2/orders?limit=250` — historical order pull for segmentation
- `GET /v2/orders/{id}/products` — line items for category/product-based segments
- `GET /v3/customers?id:in={}` — customer details
- `POST /v3/customer-groups` — create BC group for segment
- `PUT /v3/customers` — bulk update customers' group assignment

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Segment {
  id          String   @id @default(cuid())
  storeHash   String
  name        String
  rules       Json     -- [{ field, operator, value, window_days }]
  bcGroupId   Int?
  memberCount Int      @default(0)
  lastRunAt   DateTime?
  active      Boolean  @default(true)
}

model SegmentMember {
  id          String   @id @default(cuid())
  segmentId   String
  customerId  Int
  addedAt     DateTime @default(now())

  @@unique([segmentId, customerId])
}
```

**Screens:**
- Segment library — name, rule summary, member count, BC group link, last refreshed, run-now button
- Segment builder — rule rows with AND/OR logic: field selector (total_spent / order_count / days_since_last_order / product_category / specific_product), operator, value, time window; estimated member count preview
- Sync config — BC customer group to sync members to; sync on schedule (daily/weekly)
- Member list — all customers in a segment with name, email, key metrics

**Webhooks:** `store/order/created` — queue a re-evaluation of segments that could be affected by new orders.

**Implementation notes:**
- Segmentation runs against `OrderFact` and `LineItemFact` from the Sales Dashboard (app 100) if installed, or re-imports order history itself. If both apps are installed, share the data layer via a `packages/order-facts/` shared package.
- Rule evaluation: each rule is a predicate function in `lib/segment-rules.ts`. Compose rules with AND/OR logic against a customer's aggregated order metrics. Pre-aggregate metrics per customer in a `CustomerMetrics` table to avoid full-table scans on every segment run.
- BC group sync: after computing segment members, diff against `SegmentMember` to find additions and removals. Batch-update customer groups via `PUT /v3/customers` (accepts array of `{ id, customer_group_id }`).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. `OrderFact` data sharing — consider `packages/order-facts/` after both Sales Dashboard and Segmenter are built.

**Start with:** `lib/segment-rules.ts` — rule predicate functions and `evaluateSegment(rules, customerMetrics[]) → customerId[]`.

---

### 109. Fulfillment Rules

**`apps/fulfillment-rules/`** | Railway + Postgres | Free (3 rules) · $49/mo Pro (unlimited rules, multi-location routing, webhook output)

**Purpose:** Automatically route new orders to the correct fulfillment location or 3PL based on configurable rules — ship from the nearest warehouse, route international orders to a specific 3PL, split orders by product type. The app fires a webhook to a configured fulfilment endpoint when an order matches a rule, providing a structured routing signal without requiring ERP integration.

**BigCommerce APIs:**
- `store/order/created` webhook — evaluate rules against new orders
- `GET /v2/orders/{id}` — order detail for rule evaluation (destination, total, customer group)
- `GET /v2/orders/{id}/products` — line items for product/category rules
- `PUT /v2/orders/{id}` — add fulfilment routing as staff_notes or metafield

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model FulfillmentRule {
  id              String   @id @default(cuid())
  storeHash       String
  name            String
  priority        Int      @default(0)
  conditions      Json     -- [{ field, operator, value }]
  action          Json     -- { type: 'webhook' | 'tag' | 'metafield', target, value }
  active          Boolean  @default(true)
}

model FulfillmentEvent {
  id          String   @id @default(cuid())
  storeHash   String
  orderId     Int
  ruleId      String
  ruleName    String
  actionTaken Json
  result      String   -- 'success' | 'failed'
  firedAt     DateTime @default(now())
}
```

**Screens:**
- Rule list — priority order, rule name, condition summary, action type, active toggle, drag-to-reorder (priority)
- Rule builder — condition rows (destination country, order total, customer group, product category, SKU), action selector (fire webhook / apply tag / write metafield), action config
- Event log — recent rule firings with order number, matched rule, action taken, result status

**Webhooks:** `store/order/created` — evaluate all active rules in priority order; execute the action for the first matching rule (or all matching rules — configurable per-rule).

**Implementation notes:**
- Condition evaluation reuses the rule engine from Order Tagger (app 38) — extract `lib/rule-engine.ts` to `packages/rule-engine/` when both apps are built.
- Webhook action: `POST` to the configured endpoint with `{ orderId, rule, order }` payload. Include a configurable HMAC signature header so the receiving 3PL can verify the request.
- Priority ordering: evaluate rules from highest priority (lowest `priority` number) to lowest. Stop on first match by default; "evaluate all" mode as a per-rule toggle.
- Error handling: if the webhook fires and the 3PL endpoint returns non-200, log the failure in `FulfillmentEvent` and retry up to 3 times with exponential backoff.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Rule engine is shared — extract to `packages/rule-engine/` after apps 38, 105, and 109 are built.

**Start with:** Extend `lib/rule-engine.ts` from app 38 to support fulfillment-specific fields, then `lib/services/fulfillment-rules.ts`.

---

### 110. Wholesale Manager

**`apps/wholesale/`** | Railway + Postgres | Free (view only) · $79/mo Pro (full B2B pricing management, approval, terms)

**Purpose:** A full B2B/wholesale management layer on top of BC. Configure price lists per wholesale tier, manage wholesale customer account applications and approvals, set minimum order quantities and order minimums per customer group, and give wholesale customers a clean ordering experience. The highest-ARPU app in the suite for B2B-focused merchants.

**BigCommerce APIs:**
- `GET /v3/pricelists`, `POST`, `PUT` — tier price lists (Bronze / Silver / Gold)
- `GET /v3/customer-groups`, `POST`, `PUT` — wholesale customer groups
- `PUT /v3/customers/{id}` — assign approved wholesale customers to groups
- `GET /v3/catalog/products?include=variants` — pricing reference
- `store/customer/created` webhook — intercept wholesale account applications
- `POST /v3/content/scripts` — inject wholesale portal UI

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model WholesaleTier {
  id           String  @id @default(cuid())
  storeHash    String
  name         String  -- 'Bronze' | 'Silver' | 'Gold'
  bcGroupId    Int
  bcPriceListId Int
  minOrderValue Float?
  minOrderQty   Int?
  netTerms      Int?   -- 0 = immediate, 30 = Net30
}

model WholesaleApplication {
  id           String    @id @default(cuid())
  storeHash    String
  customerId   Int
  companyName  String
  vatNumber    String?
  annualSpend  String?
  requestedTier String
  status       String    @default("pending")
  assignedTier String?
  createdAt    DateTime  @default(now())
}
```

**Screens:**
- Tier manager — configure Bronze/Silver/Gold tiers: linked BC group, linked price list, order minimums, net terms
- Application queue — pending wholesale applications with company details; approve + assign tier / reject with reason
- Customer list — all wholesale customers with tier, lifetime spend, last order date, tier upgrade/downgrade action
- Price list editor — quick per-tier price adjustment (percentage off catalog for all products or by category)
- Wholesale portal (storefront script) — customer-facing tier status, account manager contact, downloadable price list PDF

**Webhooks:** `store/customer/created` — detect wholesale registrations (via custom field "Account Type = Wholesale") and create a `WholesaleApplication`.

**Implementation notes:**
- Wholesale application detection: inject a custom registration form (via Checkout SDK or BC Script) that adds a hidden "account_type=wholesale" field. On `store/customer/created`, check the customer's `form_fields` for this value.
- Price list assignment: when a customer is approved and assigned to a tier, `PUT /v3/customers/{id}` to set their `customer_group_id` to the tier's BC group. BC automatically applies the price list linked to that group.
- This is the most complex single-app — build it after Account Approval Flow (97) and Channel-Specific Pricing (49) are complete and well-tested, as it combines both patterns.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Combines patterns from apps 49, 84, 97.

**Start with:** `lib/services/wholesale-tiers.ts` — CRUD for `WholesaleTier` plus `assignCustomerToTier(customerId, tier, accessToken)`.

---

### 111. Net Terms / PO Manager

**`apps/net-terms/`** | Railway + Postgres | Free trial → Starter $19/mo → Pro $49/mo

**Purpose:** Lets B2B merchants offer net-30/60/90 payment terms to approved customers. Customers place orders and pay later; the app tracks outstanding balances, sends payment reminders, and marks orders paid when the merchant records a settlement.

**BigCommerce APIs:**
- `GET /v2/orders` — fetch orders for net-terms customers
- `PUT /v2/orders/{id}` — set `payment_status` to `paid` on settlement
- `GET /v3/customers/{id}` — check customer group / approval status
- `POST /v2/orders/{id}/payment_actions` — capture/void where supported

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model NetTermsAccount {
  id           String   @id @default(cuid())
  storeHash    String
  customerId   Int
  creditLimit  Float
  termsDays    Int      // 30, 60, 90
  status       String   @default("active") // active | suspended | closed
  balance      Float    @default(0)
  createdAt    DateTime @default(now())
  invoices     Invoice[]
}

model Invoice {
  id             String   @id @default(cuid())
  storeHash      String
  accountId      String
  account        NetTermsAccount @relation(fields: [accountId], references: [id])
  bcOrderId      Int
  amount         Float
  dueDate        DateTime
  paidAt         DateTime?
  remindersSent  Int      @default(0)
  createdAt      DateTime @default(now())
}
```

**Screens:**
- Account manager — approve/suspend customers for net terms, set credit limits and term length
- Invoice queue — all open invoices sorted by due date; overdue invoices highlighted; record payment action
- Customer ledger — full payment history per customer, current balance vs credit limit
- Reminder settings — configure reminder cadence (e.g. 7 days before due, day of, 7 days after)
- Settings — email template editor for reminder and receipt emails

**Webhooks:** `store/order/created` — detect orders placed by net-terms customers and auto-create an `Invoice` record with due date = order date + termsDays.

**Implementation notes:**
- Net-terms order detection: on `store/order/created`, look up the customer's `NetTermsAccount`; if found and active, skip payment capture and create an invoice.
- Payment reminder cron: Railway cron (`node-cron`) runs daily, queries invoices where `dueDate` is within reminder window and `paidAt` IS NULL; sends email via Resend.
- BC payment status: BC marks orders as "Awaiting Payment" by default when no payment is captured — leave this and only update to "Paid" when `Invoice.paidAt` is set.
- Credit limit enforcement: on `store/order/created`, sum unpaid invoices + new order amount; if over limit, reject (can't cancel the order via API — instead notify merchant immediately so they can manually cancel).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Add `lib/services/invoices.ts` and `lib/jobs/reminder-cron.ts`.

**Start with:** `lib/services/invoices.ts` — `createInvoice(orderId, accountId, amount, termsDays)` and `recordPayment(invoiceId, amount)`.

---

### 112. Multi-location Inventory

**`apps/multi-inventory/`** | Railway + Postgres | Free (1 location) → Pro $29/mo

**Purpose:** Gives merchants a unified view of stock across all BC inventory locations, supports inter-location transfers, and surfaces which location should fulfil each order to minimise shipping cost or balance stock levels.

**BigCommerce APIs:**
- `GET /v3/inventory/locations` — list all inventory locations
- `GET /v3/inventory/items` — stock levels by location and SKU
- `PUT /v3/inventory/items` — adjust stock at a specific location
- `GET /v2/orders` — orders needing fulfilment assignment
- `PUT /v2/orders/{id}` — set shipping origin (where supported via metafields)

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Transfer {
  id           String   @id @default(cuid())
  storeHash    String
  fromLocation Int
  toLocation   Int
  variantId    Int
  qty          Int
  status       String   @default("pending") // pending | in-transit | received
  createdAt    DateTime @default(now())
  receivedAt   DateTime?
}
```

**Screens:**
- Inventory matrix — products × locations table with stock levels; inline adjust; highlight below-reorder-point cells
- Transfer manager — create/track stock transfers between locations; mark received
- Fulfilment advisor — orders with recommended source location based on rules (closest, most stock, cheapest ship)
- Low stock alerts — per-location reorder points; list of SKUs that have breached threshold at any location
- Location settings — name, address, fulfilment priority weighting

**Webhooks:** `store/product/inventory/order` — decrement the correct location when an order is placed (if the merchant's workflow assigns source location at order time).

**Implementation notes:**
- BC Inventory Locations API is the source of truth; `Transfer` records track in-flight movements and are reconciled when the merchant marks a transfer received (triggers two `PUT /v3/inventory/items` calls: decrement source, increment dest).
- Fulfilment recommendation is read-only — the app surfaces the suggestion; the merchant acts in BC Admin. Future enhancement: use order metafields to record the assigned location.
- Do not cache inventory levels longer than 60 seconds — BC stock can change from storefront purchases at any time.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/inventory.ts` — `getInventoryMatrix(storeHash, accessToken)` that calls BC locations + items APIs and returns a `Record<variantId, Record<locationId, qty>>` map.

---

### 113. Purchase Order Tracker

**`apps/po-tracker/`** | Railway + Postgres | Free (5 POs) → Pro $29/mo

**Purpose:** Tracks supplier-side purchase orders from creation through receipt. Merchants create POs for incoming supplier shipments, and the app automatically adjusts BC inventory when goods are received, saving manual stock updates.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — product/variant lookup for PO line items
- `PUT /v3/inventory/items` — increment stock when PO is received
- `GET /v3/inventory/locations` — target location for receiving

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PurchaseOrder {
  id           String   @id @default(cuid())
  storeHash    String
  poNumber     String
  supplierId   String
  supplier     Supplier @relation(fields: [supplierId], references: [id])
  status       String   @default("draft") // draft | sent | partial | received | cancelled
  expectedDate DateTime?
  createdAt    DateTime @default(now())
  lines        POLine[]
}

model POLine {
  id         String        @id @default(cuid())
  poId       String
  po         PurchaseOrder @relation(fields: [poId], references: [id])
  variantId  Int
  sku        String
  orderedQty Int
  receivedQty Int          @default(0)
}

model Supplier {
  id        String          @id @default(cuid())
  storeHash String
  name      String
  email     String?
  phone     String?
  pos       PurchaseOrder[]
}
```

**Screens:**
- PO list — all POs with status badges; create new PO
- PO editor — supplier selector, line item builder (search BC products by SKU/name, enter qty + cost)
- Receive goods — mark lines received (partial or full); app increments BC inventory on save
- Supplier directory — CRUD for supplier records
- Reports — PO history, average lead time per supplier, on-time delivery rate

**Webhooks:** None — PO lifecycle is fully merchant-driven within the app.

**Implementation notes:**
- On "receive goods" submission, for each line where `receivedQty` increased, call `PUT /v3/inventory/items` with a relative adjustment (`relative_adjustment: +qty`) at the selected location.
- PO number generation: `PO-{storeHash.slice(0,4).toUpperCase()}-{YYYYMMDD}-{seq}` — store a per-store sequence counter in a `POSequence` table.
- Cost prices on PO lines are internal only — never sent to BC.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/po-receive.ts` — `receivePOLines(poId, lines: {lineId, qty}[], locationId, accessToken)` that updates `POLine.receivedQty` and calls BC inventory API in a single transaction.

---

### 114. Supplier Portal

**`apps/supplier-portal/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Gives suppliers a self-service portal (separate from the BC admin embed) where they can view open POs, confirm shipment dates, upload ASNs (advance shipping notices), and upload product data updates — reducing back-and-forth email with merchants.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — validate supplier product updates before applying
- `PUT /v3/catalog/products/{id}` — apply supplier-submitted product data changes (after merchant approval)
- `GET /v3/inventory/items` — show supplier their current in-store stock levels

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SupplierUser {
  id         String   @id @default(cuid())
  storeHash  String
  supplierId String
  email      String
  name       String
  token      String   @unique  // login token (not BC token)
  createdAt  DateTime @default(now())
}

model ASN {
  id             String   @id @default(cuid())
  storeHash      String
  poId           String
  supplierId     String
  carrier        String?
  trackingNumber String?
  estimatedDate  DateTime?
  status         String   @default("submitted") // submitted | acknowledged | received
  createdAt      DateTime @default(now())
}

model ProductUpdateRequest {
  id          String   @id @default(cuid())
  storeHash   String
  supplierId  String
  bcProductId Int
  field       String   // e.g. "description", "weight", "images"
  newValue    String
  status      String   @default("pending") // pending | approved | rejected
  createdAt   DateTime @default(now())
}
```

**Screens (merchant embed):**
- Supplier accounts — create supplier logins, assign which POs/products they can see
- ASN inbox — incoming shipment notices with tracking; acknowledge to auto-update PO status
- Product update approval queue — review supplier-submitted data changes before applying to BC

**Screens (supplier portal — separate Next.js page group `/supplier/`):**
- Login — magic-link email login (no BC OAuth; uses `SupplierUser.token`)
- My POs — list open POs with line items and requested delivery dates
- Submit ASN — attach tracking number and estimated arrival to a PO
- Product data — submit field updates for their own products

**Webhooks:** None directly. The merchant app polls or uses internal events to synchronise PO status changes initiated by suppliers.

**Implementation notes:**
- The supplier-facing portal lives at `/supplier/` route group within the same Next.js app but with a completely different auth flow — JWT cookie set by magic-link endpoint, not BC OAuth.
- Separate `middleware` check: the `/supplier/*` routes use a simple `SupplierUser` JWT check; the `/app/*` embed routes use the standard `proxy.ts` BC embed check. This is the one case where a secondary middleware-like check is acceptable because the two route groups are completely separate identity domains.
- Magic-link tokens are single-use, stored hashed in `SupplierUser.token`, expire in 24 hours.

**Monorepo fit:** Mostly standard Railway embed. The `/supplier/` portal deviates — it has its own auth flow and is not gated by `proxy.ts`. Document this deviation in `apps/supplier-portal/CLAUDE.md`.

**Start with:** `app/supplier/login/route.ts` — magic-link email dispatch and token validation.

---

### 115. Loyalty Points

**`apps/loyalty/`** | Railway + Postgres | Starter $29/mo → Pro $59/mo → Enterprise $99/mo

**Purpose:** Runs a points-based loyalty programme: customers earn points on purchases and redeem them for discounts. The app manages earn rules, redemption, and optionally mirrors point balances as BC Store Credit for seamless checkout.

**BigCommerce APIs:**
- `GET /v2/orders/{id}` — calculate points earned on a completed order
- `PUT /v3/customers/{id}` — update store credit balance (points-as-credit mode)
- `POST /v3/customers/form-field-values` — store raw point balance in a custom field (headless mode)
- `POST /v3/promotions` — create a one-time coupon for point redemption
- `GET /v3/customers/{id}` — look up current balance before redemption

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model LoyaltyAccount {
  id          String    @id @default(cuid())
  storeHash   String
  customerId  Int
  points      Int       @default(0)
  lifetimePts Int       @default(0)
  tier        String    @default("bronze")
  createdAt   DateTime  @default(now())
  ledger      PointsLedger[]
}

model PointsLedger {
  id          String         @id @default(cuid())
  accountId   String
  account     LoyaltyAccount @relation(fields: [accountId], references: [id])
  delta       Int
  reason      String         // "order:12345" | "redemption:COUP-XYZ" | "bonus:signup"
  createdAt   DateTime       @default(now())
}

model EarnRule {
  id          String   @id @default(cuid())
  storeHash   String
  name        String
  trigger     String   // "order_completed" | "signup" | "review" | "birthday"
  pointsValue Int
  multiplier  Float    @default(1)
  active      Boolean  @default(true)
}
```

**Screens:**
- Dashboard — active members, points issued today/month, redemption rate, top earners
- Earn rules — configure points per $1 spent, sign-up bonus, birthday bonus, category multipliers
- Redemption settings — points-to-dollar rate, minimum redemption threshold, expiry policy
- Member lookup — search by email; view balance, tier, full ledger history, manual adjust
- Tier manager — Bronze/Silver/Gold thresholds (lifetime points); per-tier multipliers and perks

**Webhooks:** `store/order/statusUpdated` — award points when order status reaches "Shipped" or "Completed" (configurable); `store/customer/created` — award sign-up bonus.

**Implementation notes:**
- Points-as-store-credit mode: when a customer redeems, immediately call `PUT /v3/customers/{id}` with `store_credit_amount: +redeemValue`; create a ledger entry for the deduction. Simpler checkout experience — customer just uses store credit at checkout.
- Coupon mode: create a `POST /v3/promotions` fixed-amount coupon (single-use, customer-restricted) and email the code. More portable but requires the customer to apply the code.
- Tier recalculation: run nightly Railway cron to recalculate all `LoyaltyAccount.tier` values based on `lifetimePts` thresholds.
- Points expiry: ledger-based expiry — add a `expiresAt` field to `PointsLedger`; cron job creates negative ledger entries for expired points.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Potential future extraction: `packages/rule-engine/` for earn rule evaluation.

**Start with:** `lib/services/points.ts` — `awardPoints(storeHash, customerId, orderId, accessToken)` that evaluates active `EarnRule[]`, creates ledger entries, and updates `LoyaltyAccount.points`.

---

### 116. Abandoned Cart Emailer

**`apps/cart-recovery/`** | Railway + Postgres | Starter $19/mo → Pro $49/mo

**Purpose:** Sends automated multi-step email sequences to customers who abandon their carts. Supports configurable delays, personalised product recommendations in emails, and discount codes on the final follow-up.

**BigCommerce APIs:**
- `GET /v3/carts` — list carts (limited; use abandoned carts endpoint below)
- `GET /v2/marketing/abandoned_cart_emails` — BC's own tracking (reference only)
- `GET /v3/storefront/cart` — client-side cart ID capture via Script Manager
- `GET /v3/customers/{id}` — fetch customer email for targeting
- `POST /v3/coupons` — generate a recovery discount code for step 3 email

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model AbandonedCart {
  id          String   @id @default(cuid())
  storeHash   String
  cartToken   String   @unique
  customerId  Int?
  email       String
  cartValue   Float
  items       Json
  recoveredAt DateTime?
  createdAt   DateTime @default(now())
  emails      RecoveryEmail[]
}

model RecoveryEmail {
  id         String        @id @default(cuid())
  cartId     String
  cart       AbandonedCart @relation(fields: [cartId], references: [id])
  step       Int           // 1, 2, 3
  sentAt     DateTime      @default(now())
  openedAt   DateTime?
  clickedAt  DateTime?
}

model RecoverySequence {
  id         String  @id @default(cuid())
  storeHash  String
  step       Int
  delayHours Int
  subject    String
  bodyHtml   String
  includeDiscount Boolean @default(false)
  discountPct     Int?
}
```

**Screens:**
- Dashboard — abandoned carts today/week, recovery rate, revenue recovered
- Sequence editor — configure 3-step email sequence: delay, subject line, body with merge tags (`{{first_name}}`, `{{cart_items}}`, `{{discount_code}}`)
- Cart list — all open abandoned carts; manually trigger recovery email or mark recovered
- Analytics — open rate, click rate, conversion rate per sequence step

**Webhooks:** `store/cart/abandoned` — BC fires this when a cart is idle for 1 hour; create `AbandonedCart` record and enqueue step-1 email.

**Implementation notes:**
- BC fires `store/cart/abandoned` only for guest carts with an email (captured at checkout step 1) and logged-in customers — anonymous carts with no email are not tracked.
- Email sending: use Resend (`lib/email.ts`). Templates are stored in `RecoverySequence.bodyHtml` and rendered server-side with a simple mustache-style replacer.
- Recovery detection: `store/order/created` — if the order's cart token matches an open `AbandonedCart`, set `recoveredAt` and cancel any unsent scheduled emails.
- Step scheduling: Railway cron runs every 15 minutes, queries `AbandonedCart` where `recoveredAt IS NULL` and checks whether each step's delay window has elapsed.
- Pixel tracking: append a `?t={uuid}` to a tracking image in each email; `GET /api/track/open?t={uuid}` sets `openedAt`. Link clicks redirect via `/api/track/click?t={uuid}&url=...`.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/jobs/recovery-scheduler.ts` — the cron function that queries due emails, renders templates, sends via Resend, and creates `RecoveryEmail` records.

---

### 117. A/B Testing

**`apps/ab-testing/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Lets merchants run controlled A/B tests on storefront elements — headlines, CTAs, prices, images, and page layouts — without a developer. Tests are injected via BC Script Manager; conversions are tracked through BC order webhooks.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject test variant JS on the storefront
- `DELETE /v3/content/scripts/{uuid}` — remove script when test concludes
- `GET /v2/orders` — fetch orders to attribute conversions to variants

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Experiment {
  id           String     @id @default(cuid())
  storeHash    String
  name         String
  status       String     @default("draft") // draft | running | paused | concluded
  targetUrl    String
  metric       String     // "add_to_cart" | "checkout" | "order"
  scriptUuid   String?
  startedAt    DateTime?
  concludedAt  DateTime?
  createdAt    DateTime   @default(now())
  variants     Variant[]
}

model Variant {
  id           String      @id @default(cuid())
  experimentId String
  experiment   Experiment  @relation(fields: [experimentId], references: [id])
  name         String      // "Control" | "Variant A"
  weight       Int         @default(50) // traffic split %
  changeType   String      // "html_replace" | "css_inject" | "redirect"
  changePayload Json
  visitors     Int         @default(0)
  conversions  Int         @default(0)
}
```

**Screens:**
- Experiment list — all tests with status, current conversion rate delta, statistical significance indicator
- Experiment builder — name, target URL, metric, add variants with visual diff editor (CSS/HTML change)
- Live results — real-time visitors and conversions per variant; chi-squared significance bar
- Winner declaration — conclude test, permanently apply winning variant's changes via Script Manager

**Webhooks:** `store/order/created` — attribute conversion to the variant stored in the order's session cookie.

**Implementation notes:**
- Variant assignment: the injected script reads (or sets) a `__ab_{expId}` cookie, uses weighted random assignment, applies the variant change, and fires a `/api/impression?expId={id}&variantId={id}` call.
- Statistical significance: server-side chi-squared test (`lib/stats.ts`); surface "significant at 95%" once p < 0.05.
- Conversion attribution: the conversion tracking script appends `?_ab_{expId}={variantId}` to the checkout URL; `store/order/created` webhook reads this from the order's `referrer` or a custom metafield set by the script at checkout start.
- Traffic split weight: the injected JS deterministically assigns users by hashing `visitorId + experimentId` mod 100 against the variant weights — ensures consistent experience across sessions.
- Script content is generated server-side (`lib/script-builder.ts`) and re-uploaded to BC whenever variant config changes.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/script-builder.ts` — `buildExperimentScript(experiment, variants)` that returns the JS string for injection via BC Script Manager.

---

### 118. Customer Lifetime Value

**`apps/clv/`** | Railway + Postgres | Pro $29/mo

**Purpose:** Calculates and tracks Customer Lifetime Value scores for every BC customer, segments customers by value tier, and identifies churn risk. Gives merchants actionable cohorts for marketing spend decisions.

**BigCommerce APIs:**
- `GET /v2/orders` — full order history for CLV calculation (paginated)
- `GET /v3/customers` — customer attributes and created date
- `GET /v3/customer_groups` — group assignments for segmentation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model CustomerScore {
  id            String   @id @default(cuid())
  storeHash     String
  customerId    Int
  email         String
  clvScore      Float
  totalRevenue  Float
  orderCount    Int
  avgOrderValue Float
  daysSinceOrder Int
  segment       String   // "champion" | "loyal" | "at-risk" | "lost" | "new"
  recency       Int      // days since last order
  frequency     Int      // order count in last 12 months
  monetary      Float    // total spend in last 12 months
  calculatedAt  DateTime @default(now())
}
```

**Screens:**
- Overview — total CLV distribution chart (recharts histogram), segment breakdown donut, revenue at risk (at-risk × avg AOV)
- Segment explorer — filter by segment; bulk export email list; one-click create BC customer group from segment
- Customer profile — individual CLV history chart, RFM breakdown, predicted next order date
- Cohort analysis — CLV by acquisition month; identify best/worst cohorts
- Settings — CLV model weights (recency, frequency, monetary), segment thresholds

**Webhooks:** `store/order/statusUpdated` — recalculate CLV for the customer when their order completes.

**Implementation notes:**
- Initial data load: on install, paginate all BC orders (`GET /v2/orders?limit=250&page={n}`) and compute scores for all customers in the background. Store progress in a `SyncJob` table.
- RFM scoring: recency score (1–5 scale based on `daysSinceOrder` percentile), frequency score, monetary score. CLV = weighted sum. All weights configurable.
- Segment labels map to RFM buckets: Champions (R≥4, F≥4, M≥4), Loyal (R≥3, F≥3), At-Risk (R≤2, F≥3), Lost (R=1), New (F=1, age < 90 days).
- Nightly recalculation cron: recompute all scores for the store on a 24-hour schedule.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/rfm.ts` — `calculateRFM(orders: BCOrder[], customerId: Int)` returning `{recency, frequency, monetary, segment}`.

---

### 119. Multi-store Sync

**`apps/store-sync/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Lets merchants with multiple BC stores keep products, categories, and pricing in sync. A "source" store pushes changes to one or more "destination" stores, with field-level sync rules and conflict resolution.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — read source store products
- `POST /v3/catalog/products` — create on destination stores
- `PUT /v3/catalog/products/{id}` — update on destination stores
- `GET /v3/catalog/categories` — sync categories
- `GET /v3/pricelists/records` — sync price lists
- All calls made with per-store `access_token` stored in DB

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SyncConnection {
  id              String   @id @default(cuid())
  sourceStoreHash String
  destStoreHash   String
  destAccessToken String   // encrypted
  status          String   @default("active")
  rules           Json     // field-level include/exclude config
  createdAt       DateTime @default(now())
}

model SyncLog {
  id           String   @id @default(cuid())
  connectionId String
  entityType   String   // "product" | "category" | "price"
  entityId     Int
  action       String   // "created" | "updated" | "skipped" | "error"
  detail       String?
  createdAt    DateTime @default(now())
}
```

**Screens:**
- Connections — add/remove destination stores (each destination must install the app and grant OAuth); configure sync direction
- Sync rules — per-field toggles: sync name, description, images, price, stock, categories — or exclude fields per destination
- Sync history — paginated log of all sync operations with status and diff summary
- Manual sync — trigger a full re-sync for a specific connection or entity type
- Conflict viewer — show products where destination has a newer modification date than the source push

**Webhooks:** `store/product/created`, `store/product/updated`, `store/product/deleted` — push changes to destination stores in near-real-time.

**Implementation notes:**
- Each destination store must also have the app installed; on install, the destination store's hash is stored and linked to the source. Sync is one-directional per connection (source → destination).
- Destination token storage: encrypt destination `access_token` with `TOKEN_ENCRYPTION_KEY` before storing — same pattern as the main install token.
- Field mapping: source BC field names map 1:1 to destination BC fields. Exclusion rules simply skip those fields in the PUT payload.
- Rate limiting: BC rate limit is 150 req/min per store. For large catalogues, queue sync jobs with a 500ms inter-request delay (`lib/queue.ts`).
- Conflict resolution default: source always wins. Future: flag conflicts for manual review.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The "multi-store" model means one install acts as source; other installs register as destinations. Both sides use the same app.

**Start with:** `lib/services/sync.ts` — `syncProduct(sourceProduct, connection, accessToken)` that applies field rules, maps to destination format, and calls the destination BC API.

---

### 120. Subscription Manager

**`apps/subscriptions/`** | Railway + Postgres | Starter $29/mo → Pro $79/mo → Enterprise $149/mo

**Purpose:** Adds recurring subscriptions to any BC store without requiring BC's native subscription feature. Customers subscribe to products; the app handles billing cycles, creates repeat BC orders on schedule, and manages pauses, cancellations, and failed payment retries.

**BigCommerce APIs:**
- `POST /v2/orders` — create a new order for each billing cycle
- `GET /v3/catalog/products` — verify product and pricing at renewal time
- `PUT /v3/customers/{id}` — tag subscribed customers
- `POST /v3/content/scripts` — inject subscribe button/widget on product pages
- `GET /v2/orders/{id}/payment_actions` — check payment status post-creation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Subscription {
  id               String   @id @default(cuid())
  storeHash        String
  customerId       Int
  email            String
  status           String   @default("active") // active | paused | cancelled | failed
  intervalDays     Int
  nextBillingDate  DateTime
  productId        Int
  variantId        Int
  qty              Int
  priceAtSubscribe Float
  failedAttempts   Int      @default(0)
  createdAt        DateTime @default(now())
  orders           SubscriptionOrder[]
}

model SubscriptionOrder {
  id             String       @id @default(cuid())
  subscriptionId String
  subscription   Subscription @relation(fields: [subscriptionId], references: [id])
  bcOrderId      Int
  status         String       // "created" | "paid" | "failed"
  billedAt       DateTime     @default(now())
}
```

**Screens:**
- Dashboard — active subscribers, MRR estimate, churn this month, upcoming renewals (next 7 days)
- Subscription list — all subscriptions with status; filter by product; bulk pause/cancel
- Customer view — all subscriptions for a customer; manual renew, skip cycle, pause, cancel
- Product config — mark products as subscription-eligible; set available intervals (weekly/monthly/quarterly); optional discount for subscribing
- Retry settings — failed payment retry schedule (e.g. retry at +1 day, +3 days, +7 days before cancelling)

**Webhooks:** `store/order/statusUpdated` — track payment outcome for subscription-generated orders; on failure, increment `failedAttempts` and schedule retry.

**Implementation notes:**
- Order creation: `POST /v2/orders` with `customer_id`, line items (product + variant + qty), and `billing_address`. BC will attempt to charge the customer's saved payment method if the store uses BC Payments.
- Billing cron: Railway cron runs daily at 06:00 UTC; queries subscriptions where `nextBillingDate <= today` and `status = active`; creates BC orders; updates `nextBillingDate += intervalDays`.
- Failed payment handling: if the created order has `payment_status = declined`, increment `failedAttempts`; if over threshold, set status to `failed` and email customer.
- Storefront widget: injected script adds a "Subscribe & Save" toggle on product pages; on selection, posts to `/api/subscribe` which creates the `Subscription` record. First order is placed immediately; subsequent orders are on schedule.
- Price lock: store `priceAtSubscribe` and use it for future orders unless the merchant enables "price follows current".

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The Script Manager injection for the storefront widget follows the same pattern as apps 7 and 117.

**Start with:** `lib/jobs/billing-cycle.ts` — `runBillingCycle(storeHash, accessToken)` that queries due subscriptions, calls `POST /v2/orders`, and updates next billing dates.

---

### 121. Search Analytics

**`apps/search-analytics/`** | Railway + Postgres | Pro $29/mo

**Purpose:** Captures every storefront search query, tracks which results were clicked, and shows merchants their top searches, zero-result queries, and low-click-through searches — actionable intelligence for SEO and catalogue gaps.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject the search event capture script
- `GET /v3/catalog/products` — map search terms to matched product IDs for click attribution
- `DELETE /v3/content/scripts/{uuid}` — remove on uninstall

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SearchEvent {
  id          String   @id @default(cuid())
  storeHash   String
  query       String
  resultCount Int
  sessionId   String
  createdAt   DateTime @default(now())
}

model SearchClick {
  id          String   @id @default(cuid())
  storeHash   String
  query       String
  productId   Int
  position    Int
  sessionId   String
  createdAt   DateTime @default(now())
}
```

**Screens:**
- Top searches — ranked list of queries by volume; click-through rate per term; sparkline trend
- Zero-result queries — searches that returned no products; exportable for catalogue gap analysis
- Low CTR searches — results shown but rarely clicked; suggests poor relevance or poor product data
- Click map — for a given search term, which products were clicked and at what position
- Settings — event capture configuration; excluded bot IPs; data retention period

**Webhooks:** None — all data comes from the injected script.

**Implementation notes:**
- Injected script: hooks into BC's native search (`window.bcData.searchQuery` or `fetch` intercept on `/graphql`) and fires `POST /api/event/search` and `POST /api/event/click` beacons with query, resultCount, and clicked productId.
- Beacon endpoint must respond in < 50ms — write to Postgres asynchronously using a non-blocking `INSERT` with a short-lived worker.
- Daily aggregation cron: materialise `SearchAggregate` table (query, date, volume, clickCount, zeroResultRate) to power fast dashboard queries without full table scans on raw events.
- Data retention: delete raw events older than `retentionDays` (configurable, default 90) via cron.
- GDPR: session IDs are hashed and not linked to customer identity — no PII in the events tables.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `app/api/event/search/route.ts` — non-blocking beacon handler that validates the store JWT, writes a `SearchEvent`, and returns `204` immediately.

---

### 122. Merchandising Rules

**`apps/merchandiser/`** | Railway + Postgres | Pro $39/mo → Enterprise $79/mo

**Purpose:** Lets merchants define rules to automatically sort and pin products within BC categories — e.g. "pin new arrivals to top", "sort by revenue desc", "bury out-of-stock items". Runs on a schedule and applies sort orders via BC API.

**BigCommerce APIs:**
- `GET /v3/catalog/categories` — list categories for rule targeting
- `GET /v3/catalog/products?categories={id}` — get products in a category
- `PUT /v3/catalog/products/{id}/sort_order` — set sort position (via category assignment)
- `PUT /v3/catalog/categories/products` — bulk-update category sort orders
- `GET /v2/orders` — revenue data for revenue-based sorting rules

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model MerchandisingRule {
  id          String   @id @default(cuid())
  storeHash   String
  name        String
  categoryId  Int
  priority    Int
  active      Boolean  @default(true)
  schedule    String   @default("daily") // "hourly" | "daily" | "manual"
  conditions  Json     // [{field: "stock", op: "eq", value: 0, action: "push_to_bottom"}]
  createdAt   DateTime @default(now())
  lastRunAt   DateTime?
}

model MerchandisingLog {
  id         String   @id @default(cuid())
  ruleId     String
  categoryId Int
  movedCount Int
  durationMs Int
  createdAt  DateTime @default(now())
}
```

**Screens:**
- Rule list — all rules with last-run time, product count affected; run now button
- Rule builder — category selector; draggable condition blocks (e.g. "IF stock = 0 THEN push to bottom", "IF created_at < 7 days THEN pin to top", "SORT REMAINING BY revenue desc")
- Preview — simulate rule output: shows before/after sort order for the category without applying
- Schedule settings — global cron schedule (hourly/daily) or rule-level override
- Run history — log of each execution with products moved count and duration

**Webhooks:** `store/product/inventory/order` — optionally trigger re-sort of affected categories when stock changes to/from zero.

**Implementation notes:**
- Rule execution engine: `lib/rule-engine.ts` takes a rule's `conditions` JSON array and the product list for a category, evaluates each condition, and returns a sorted `productId[]`. The engine applies "pin" actions first, then exclusion actions (push to bottom), then sorts the remainder by the chosen metric.
- Sort order application: BC category sort order is set via `PUT /v3/catalog/categories/products/sort_orders` (bulk endpoint). Build the full ordered array and submit in one call to stay within rate limits.
- Revenue data is pulled from `GET /v2/orders?min_date_created={30daysAgo}` and aggregated per product before rule evaluation.
- The rule engine is a strong candidate for extraction to `packages/rule-engine/` once apps 110 and 132 also implement rule evaluation.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/rule-engine.ts` — `applyMerchandisingRule(rule, products, revenueMap)` returning a sorted `number[]` of product IDs.

---

### 123. Quote / RFQ Manager

**`apps/rfq/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Adds a Request for Quote flow to any BC store. B2B customers submit quote requests from the storefront; merchants respond with custom pricing; customers convert approved quotes to orders in one click.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject "Request a Quote" button on product and cart pages
- `GET /v3/catalog/products/{id}` — product details for quote line items
- `POST /v3/carts` — create a BC cart pre-loaded with quoted prices for one-click checkout
- `GET /v3/pricelists/records` — check if a customer has a price list before quoting
- `GET /v3/customers/{id}` — customer details for quote creation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Quote {
  id          String      @id @default(cuid())
  storeHash   String
  quoteNumber String
  customerId  Int?
  email       String
  status      String      @default("pending") // pending | reviewing | sent | accepted | declined | expired
  expiresAt   DateTime?
  notes       String?
  bcCartId    String?
  createdAt   DateTime    @default(now())
  lines       QuoteLine[]
}

model QuoteLine {
  id          String  @id @default(cuid())
  quoteId     String
  quote       Quote   @relation(fields: [quoteId], references: [id])
  productId   Int
  variantId   Int
  sku         String
  name        String
  requestedQty Int
  catalogPrice Float
  quotedPrice  Float?
}
```

**Screens:**
- Quote inbox — pending/reviewing quotes sorted by created date; assign to sales rep; status filter
- Quote editor — view customer's requested items; edit unit price per line; add notes and expiry date; send quote
- Customer quote view (storefront script opens this at `/quote/{id}`) — display quoted prices, accept button, decline button
- Accepted quotes — approved quotes with "Create Order" action (creates BC cart → redirects customer to checkout)
- Analytics — quote-to-order conversion rate, average discount given, top quoting customers

**Webhooks:** None from BC side. Internal event: when a quote is accepted, auto-create a BC cart via API and email the checkout link.

**Implementation notes:**
- "Request a Quote" button: injected script adds a button to the product page and cart page. Clicking opens a modal (or navigates to `/quote/new?items=...`) where the customer enters qty and any notes.
- One-click order from quote: `POST /v3/carts` with quoted prices as `custom_items` (which bypass normal BC pricing). Redirect customer to the BC checkout URL for that cart. Cart expires in 24 hours.
- Quote expiry cron: daily Railway job sets `status = expired` for quotes past `expiresAt`.
- Quote number format: `Q-{storeHash.slice(0,4).toUpperCase()}-{YYYYMMDD}-{seq}`.
- Custom items pricing note: BC `custom_items` do not trigger inventory decrements — they are price containers. After the resulting order is created, the merchant must fulfil via normal BC process. This is documented as a known limitation.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The storefront customer-facing quote view at `/quote/{id}` is a public Next.js page (no BC embed gating) — document this in `apps/rfq/CLAUDE.md`.

**Start with:** `lib/services/quote.ts` — `createBCCartFromQuote(quote, accessToken)` that maps `QuoteLine[]` to BC `custom_items` and returns the checkout URL.

---

### 124. Sales Rep Portal

**`apps/sales-rep/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Gives internal sales reps a dedicated portal to manage their assigned accounts, place orders on behalf of customers, track their own quota/pipeline, and see per-rep performance metrics.

**BigCommerce APIs:**
- `GET /v3/customers` — rep's assigned customer accounts
- `POST /v2/orders` — place orders on behalf of a customer
- `GET /v2/orders` — filter orders by customer for rep's accounts
- `PUT /v3/pricelists/records` — apply rep-specific pricing overrides
- `GET /v3/catalog/products` — product search for order building

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model SalesRep {
  id        String   @id @default(cuid())
  storeHash String
  bcAdminId Int?
  name      String
  email     String
  quota     Float?
  accounts  RepAccount[]
}

model RepAccount {
  id         String   @id @default(cuid())
  repId      String
  rep        SalesRep @relation(fields: [repId], references: [id])
  customerId Int
  storeHash  String
  notes      String?
}
```

**Screens:**
- My accounts — list of assigned customers with last order date, YTD spend, open quotes
- Account detail — full order history, open quotes, contact notes, one-click "Place Order as customer"
- Order builder — product search, add to order with custom pricing; submit as a new BC order for the customer
- My pipeline — open quotes and their stage; quota vs actual revenue gauge
- Leaderboard (manager view) — all reps ranked by revenue, quote conversion, avg order value

**Webhooks:** `store/order/created` — attribute order to rep if customer is in their account list.

**Implementation notes:**
- "Place order as customer": `POST /v2/orders` with `customer_id` set to the rep's customer. The order is attributed to the customer in BC but originated by the rep — store `originating_rep_id` in order metafields.
- Rep authentication: reps log in via the BC admin embed (standard BC OAuth). The `SalesRep` record is linked to the BC admin user ID from the JWT. Manager vs rep role is determined by a flag on `SalesRep`.
- Custom pricing: rep-overridden prices are passed as `custom_items` in the order — same pattern as app 123 (Quote / RFQ Manager). Do not permanently modify price lists; the override is order-scoped only.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/order-on-behalf.ts` — `placeOrderAsCustomer(customerId, lines, rep, accessToken)` that constructs and submits the BC order with rep attribution metafields.

---

### 125. Gift Registry

**`apps/gift-registry/`** | Railway + Postgres | Starter $19/mo → Pro $39/mo

**Purpose:** Lets customers create gift registries (wedding, baby shower, birthday) on the storefront. Guests browse the registry, purchase items, and the app marks items as purchased — preventing duplicates.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject "Add to Registry" button on product pages
- `GET /v3/catalog/products/{id}` — product details for registry items
- `GET /v3/storefront/cart` — detect when a registry item is added to cart
- `store/order/created` (webhook) — mark registry items as purchased on order

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Registry {
  id          String         @id @default(cuid())
  storeHash   String
  slug        String         @unique
  customerId  Int
  ownerName   String
  type        String         // "wedding" | "baby" | "birthday" | "other"
  eventDate   DateTime?
  isPublic    Boolean        @default(true)
  createdAt   DateTime       @default(now())
  items       RegistryItem[]
}

model RegistryItem {
  id           String   @id @default(cuid())
  registryId   String
  registry     Registry @relation(fields: [registryId], references: [id])
  productId    Int
  variantId    Int
  name         String
  imageUrl     String?
  qtyWanted    Int      @default(1)
  qtyPurchased Int      @default(0)
  priority     String   @default("medium") // "high" | "medium" | "low"
}
```

**Screens:**
- My registries — list of the logged-in customer's registries; create new
- Registry editor — add/remove products (search by name/SKU), set qty wanted, priority
- Public registry view (`/registry/{slug}` — public, no embed gating) — gift-giver view; shows items with wanted/remaining counts; links directly to BC product pages
- Dashboard (merchant embed) — all registries, items purchased this month, registry completion rate
- Settings — enable/disable registry types, email notification on purchase

**Webhooks:** `store/order/created` — compare ordered items against all active registry items; increment `qtyPurchased` for matches.

**Implementation notes:**
- Registry matching on order: `store/order/created` fires with product IDs and variant IDs. Look up all active registries that contain those items and increment `qtyPurchased`. This works for both direct purchases and cart-based purchases.
- Public registry page at `/registry/{slug}` is a Next.js server component page — no BC embed auth — served from the same Railway app. No `proxy.ts` gating on this route group.
- "Add to Registry" button: injected script reads the product ID from `window.bcData` and opens a modal to select which registry to add to (or create new). Calls `POST /api/registry/{id}/items`.
- Duplicate prevention: if `qtyPurchased >= qtyWanted`, show the item as "Fulfilled" and disable the add-to-cart link on the registry page.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The public `/registry/` route
group deviates — no embed auth. Document in `apps/gift-registry/CLAUDE.md`.

**Start with:** `lib/services/registry-match.ts` — `matchOrderToRegistries(order, storeHash)` that maps order line items to open registry items and returns increment operations.

---

### 126. Customer Service Dashboard

**`apps/cs-dashboard/`** | Railway + Postgres | Pro $39/mo

**Purpose:** Gives customer service agents a single-pane view of a customer's entire relationship with the store — orders, returns, coupons used, account notes, and contact history — without needing to switch between BC admin tabs.

**BigCommerce APIs:**
- `GET /v3/customers/{id}` — customer profile
- `GET /v2/orders?customer_id={id}` — order history
- `GET /v2/orders/{id}/shipments` — shipment tracking
- `GET /v2/orders/{id}/refunds` — refund history
- `GET /v3/customers/{id}/metafields` — stored notes and flags

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model CSNote {
  id         String   @id @default(cuid())
  storeHash  String
  customerId Int
  agentName  String
  body       String
  createdAt  DateTime @default(now())
}

model CSFlag {
  id         String   @id @default(cuid())
  storeHash  String
  customerId Int
  flag       String   // "vip" | "fraud_risk" | "returns_abuse" | "do_not_discount"
  setBy      String
  createdAt  DateTime @default(now())
}
```

**Screens:**
- Customer search — search by email, order number, or phone; quick result cards
- Customer 360 — profile header (name, email, join date, LTV), order timeline, shipment statuses, refund history, active coupons, CS notes, flags
- Quick actions — issue store credit, add a coupon, update customer group, add CS note — all without leaving the app
- Agent handoff notes — freetext notes per customer with agent attribution and timestamp
- Flagged accounts — list of customers with fraud_risk or returns_abuse flags

**Webhooks:** `store/order/refund/created` — auto-create a CS note when a refund is issued so agents see a record without manual entry.

**Implementation notes:**
- Customer 360 data is assembled from multiple BC API calls in parallel: `Promise.all([getOrders, getCustomer, getMetafields])`. Cache the assembled profile in Railway for 5 minutes by `customerId`.
- Quick actions are thin wrappers over BC API calls: issue store credit = `PUT /v3/customers/{id}` with updated `store_credit_amount`; add coupon = `POST /v3/promotions` with customer restriction.
- CS notes are stored in Postgres (not BC metafields) for full-text search and agent attribution.
- Flags are also Postgres-backed. Surface them as coloured badges on the search results and profile header.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/customer360.ts` — `getCustomer360(customerId, storeHash, accessToken)` that fans out to BC APIs in parallel and returns a unified customer profile object.

---

### 127. Help Desk Ticket Manager

**`apps/helpdesk/`** | Railway + Postgres | Starter $19/mo → Pro $39/mo

**Purpose:** A lightweight internal help desk embedded in BC Admin. Customers submit support tickets via a storefront form; agents respond from the embed; order context is automatically attached to tickets. No external help desk integration required.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject storefront "Contact Support" form
- `GET /v2/orders?customer_id={id}` — attach recent orders to ticket context
- `GET /v3/customers/{id}` — customer details for ticket

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Ticket {
  id          String    @id @default(cuid())
  storeHash   String
  ticketNum   String
  customerId  Int?
  email       String
  subject     String
  status      String    @default("open") // open | pending | resolved | closed
  priority    String    @default("normal") // low | normal | high | urgent
  bcOrderId   Int?
  assignedTo  String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  replies     Reply[]
}

model Reply {
  id        String   @id @default(cuid())
  ticketId  String
  ticket    Ticket   @relation(fields: [ticketId], references: [id])
  body      String
  fromAgent Boolean  @default(false)
  agentName String?
  createdAt DateTime @default(now())
}
```

**Screens:**
- Ticket queue — all open tickets sorted by priority + age; filter by status/assignee
- Ticket detail — full conversation thread; reply box; order context panel (auto-fetched from BC); status and priority controls
- New ticket (storefront) — injected form with subject, message, optional order number; submitted to `/api/tickets`
- Agent settings — manage agent names and email notification preferences
- Reports — ticket volume by day, average first response time, resolution time

**Webhooks:** `store/order/statusUpdated` — when an order status changes, find any open ticket referencing that order and add an automatic system reply: "Order #{id} status updated to {status}".

**Implementation notes:**
- Storefront form: injected script renders a floating "Help" button that opens a modal. On submit, `POST /api/tickets` with email, subject, body, and optional `orderNumber`. Server looks up `customer_id` from BC by email.
- Email notifications: on new ticket (to merchant) and on agent reply (to customer) via Resend.
- Ticket number format: `TICK-{YYYYMMDD}-{seq}`.
- Simple round-robin assignment: on ticket creation, assign to the agent with the fewest open tickets.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The storefront form (`/api/tickets` POST endpoint) is a public route — no BC embed auth, validated only by store JWT in the script's request. Document in `apps/helpdesk/CLAUDE.md`.

**Start with:** `lib/services/tickets.ts` — `createTicket(data, storeHash, accessToken)` that looks up the customer in BC by email, creates the Postgres ticket, and sends the merchant notification email.

---

### 128. Rental / Booking Manager

**`apps/rentals/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Turns BC products into bookable rentals. Customers select start and end dates; the app checks availability and blocks those dates. On checkout, a normal BC order is created with the date range stored in metafields.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject date-picker widget on rental product pages
- `GET /v3/catalog/products/{id}` — confirm product is rental-eligible
- `POST /v3/carts` — create cart with rental product
- `PUT /v3/orders/{id}/metafields` — store `rental_start` / `rental_end` on the BC order
- `GET /v2/orders` — query existing orders to populate availability calendar

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model RentalProduct {
  id           String    @id @default(cuid())
  storeHash    String
  bcProductId  Int
  unitCount    Int       @default(1) // how many concurrent rentals allowed
  minDays      Int       @default(1)
  maxDays      Int       @default(30)
  pricePerDay  Float
  bufferDays   Int       @default(1) // cleaning/maintenance gap between rentals
  bookings     Booking[]
}

model Booking {
  id            String        @id @default(cuid())
  productId     String
  product       RentalProduct @relation(fields: [productId], references: [id])
  bcOrderId     Int
  customerId    Int
  startDate     DateTime
  endDate       DateTime
  status        String        @default("confirmed") // confirmed | cancelled | completed
  createdAt     DateTime      @default(now())
}
```

**Screens:**
- Rental products — mark BC products as rentals; set unit count, min/max days, day rate, buffer
- Availability calendar — per-product calendar view showing bookings and blocked dates; add manual block-outs (maintenance, unavailable)
- Bookings list — all bookings with status; cancel with optional refund note
- Settings — deposit policy, cancellation window, auto-confirmation vs manual confirmation

**Webhooks:** `store/order/created` — confirm a new booking and set `status = confirmed`; `store/order/refunded` — set `status = cancelled` and free the date range.

**Implementation notes:**
- Availability check: before creating the cart, `POST /api/check-availability` verifies that `(existingBookings in range) < unitCount`. Race condition mitigation: use a Postgres advisory lock or row-level lock on `RentalProduct` during the availability check + booking creation transaction.
- Date picker: injected JS widget renders a calendar on the product page. On date selection, calls `/api/availability/{productId}?start={date}&end={date}` to validate before allowing add-to-cart. Blocked dates returned as an array of ISO date strings.
- Pricing: day rate × (endDate − startDate in days) is passed as the cart line item price via custom item pricing. The BC product's default price is overridden.
- Buffer days: when checking availability, extend each existing booking's `endDate` by `bufferDays` before overlap detection.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The `/api/availability/` endpoint is public (no embed auth) — called by the storefront widget. Document in `apps/rentals/CLAUDE.md`.

**Start with:** `lib/services/availability.ts` — `checkAvailability(productId, startDate, endDate)` using a Postgres query that counts overlapping confirmed bookings and compares to `unitCount`.

---

### 129. Event & Ticket Manager

**`apps/events/`** | Railway + Postgres | Pro $39/mo → Enterprise $79/mo

**Purpose:** Lets merchants sell tickets to events through their BC store. Each event is a BC product; the app manages seat/ticket inventory, generates QR-code PDF tickets on purchase, and provides a check-in interface on the day.

**BigCommerce APIs:**
- `POST /v3/catalog/products` — optionally create the event as a BC product (or link to existing)
- `PUT /v3/catalog/products/{id}` — update available stock as tickets sell
- `GET /v2/orders/{id}` — fetch order to issue tickets after purchase
- `POST /v3/content/scripts` — inject event info widget on the product page

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Event {
  id           String   @id @default(cuid())
  storeHash    String
  bcProductId  Int
  name         String
  venue        String
  eventDate    DateTime
  capacity     Int
  ticketsSold  Int      @default(0)
  status       String   @default("active") // active | sold_out | cancelled | past
  createdAt    DateTime @default(now())
  tickets      Ticket[]
}

model Ticket {
  id          String   @id @default(cuid())
  eventId     String
  event       Event    @relation(fields: [eventId], references: [id])
  bcOrderId   Int
  customerId  Int
  attendeeName String?
  qrToken     String   @unique @default(cuid())
  checkedInAt DateTime?
  createdAt   DateTime @default(now())
}
```

**Screens:**
- Events list — all events with ticket sales progress bar; create/edit events
- Event detail — ticket sales breakdown, attendee list, export CSV, check-in stats
- Check-in mode — full-screen QR scanner interface (`html5-qrcode` library); shows attendee name and order on scan; marks ticket checked in
- Ticket designer — simple template editor for the PDF ticket (event name, date, venue, QR code, order number)

**Webhooks:** `store/order/created` — generate tickets for any order containing a registered event product; send PDF tickets to customer via email.

**Implementation notes:**
- PDF ticket generation: Puppeteer on Railway renders an HTML ticket template with the QR code (generated from `qrToken` using `qrcode` npm package) to a PDF. Stored in R2; email sent via Resend with the PDF attached.
- Check-in: `GET /api/checkin/{qrToken}` validates the token, confirms the event date is today, sets `checkedInAt`. The check-in page uses polling (`setInterval`) or a simple form scan — no WebSocket needed.
- Capacity enforcement: on `store/order/created`, if `ticketsSold + qty > capacity`, do not issue tickets and email merchant. Rely on BC stock quantity (set to `capacity` on product creation) to prevent overselling at checkout.
- Ticket count per order: one `Ticket` record per unit in the order line (qty 3 = 3 tickets with separate QR codes).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Puppeteer adds a significant Railway RAM requirement — document `512MB minimum` in `apps/events/CLAUDE.md`.

**Start with:** `lib/services/ticket-issuer.ts` — `issueTickets(orderId, eventId, qty, storeHash, accessToken)` that creates `Ticket` records, generates QR codes, renders PDF via Puppeteer, uploads to R2, and sends email.

---

### 130. Kitting & Bill of Materials

**`apps/kitting/`** | Railway + Postgres | Pro $39/mo → Enterprise $79/mo

**Purpose:** Allows merchants to define kits (bundles assembled from component parts) with Bills of Materials. When a kit order is placed, the app decrements component inventory, tracks assembly work orders, and optionally creates a finished-goods BC product representing the kit.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — lookup component and kit products
- `PUT /v3/inventory/items` — decrement component inventory on assembly
- `POST /v3/catalog/products` — create the finished kit product in BC (optional)
- `GET /v2/orders` — orders containing kit products trigger assembly jobs

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model Kit {
  id           String      @id @default(cuid())
  storeHash    String
  name         String
  bcProductId  Int?        // the finished kit as a BC product
  status       String      @default("active")
  createdAt    DateTime    @default(now())
  components   BOMLine[]
  workOrders   WorkOrder[]
}

model BOMLine {
  id              String @id @default(cuid())
  kitId           String
  kit             Kit    @relation(fields: [kitId], references: [id])
  componentProductId Int
  variantId       Int
  sku             String
  qtyPerKit       Float
}

model WorkOrder {
  id          String   @id @default(cuid())
  storeHash   String
  kitId       String
  kit         Kit      @relation(fields: [kitId], references: [id])
  bcOrderId   Int?
  qtyToAssemble Int
  status      String   @default("pending") // pending | in-progress | completed | cancelled
  createdAt   DateTime @default(now())
  completedAt DateTime?
}
```

**Screens:**
- Kit library — list all kits with component count and BC product link; create/edit
- BOM editor — drag-and-drop component builder: search BC products, set qty-per-kit, set unit of measure
- Work orders — pending assembly jobs; start/complete; component availability check (shows shortfall if insufficient stock)
- Inventory exploder — enter a finished goods qty; shows how many kits can be assembled from current component stock
- Assembly history — completed work orders with timestamps and components consumed

**Webhooks:** `store/order/created` — if the order contains a kit product (matched by `Kit.bcProductId`), auto-create a `WorkOrder`.

**Implementation notes:**
- Component availability check: before marking a work order as "in-progress", fetch `GET /v3/inventory/items` for all component variant IDs and compare against `BOMLine.qtyPerKit × qtyToAssemble`. Surface shortfalls as a warning — do not block.
- Inventory decrement on completion: `PUT /v3/inventory/items` with `relative_adjustment: -(qtyPerKit × qtyToAssemble)` for each component. Run in a Postgres transaction so partial failures roll back the work order status.
- Fractional components: `BOMLine.qtyPerKit` is a `Float` to support sub-unit quantities (e.g. 0.5 litres of resin per kit).

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/assembly.ts` — `completeWorkOrder(workOrderId, accessToken)` that validates component availability, decrements BC inventory for all BOM lines, and sets `WorkOrder.status = completed`.

---

### 131. Referral Program Manager

**`apps/referrals/`** | Railway + Postgres | Starter $19/mo → Pro $49/mo

**Purpose:** Runs a customer referral programme: existing customers share a unique link; when a new customer signs up and places an order via that link, both parties receive a reward (store credit or coupon). Includes fraud detection to prevent self-referrals.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject referral link widget for logged-in customers
- `PUT /v3/customers/{id}` — issue store credit reward
- `POST /v3/promotions` — create single-use coupon reward (alternative to store credit)
- `GET /v3/customers/{id}` — verify new customer's sign-up date for fraud check

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ReferralLink {
  id          String     @id @default(cuid())
  storeHash   String
  customerId  Int
  code        String     @unique
  clicks      Int        @default(0)
  conversions Int        @default(0)
  createdAt   DateTime   @default(now())
  referrals   Referral[]
}

model Referral {
  id            String       @id @default(cuid())
  linkId        String
  link          ReferralLink @relation(fields: [linkId], references: [id])
  newCustomerId Int
  bcOrderId     Int?
  status        String       @default("pending") // pending | rewarded | rejected
  referrerReward Float?
  refereeReward  Float?
  createdAt     DateTime     @default(now())
}
```

**Screens:**
- Programme settings — reward type (store credit vs coupon), referrer reward amount, referee reward, minimum order threshold, reward delay (days after order completes)
- My referrals (storefront widget) — logged-in customer's unique link with click/conversion stats and reward history
- Referral log (merchant embed) — all referrals with status; manual approve/reject; fraud flags
- Analytics — referral revenue contribution, top referrers, average order value from referred customers

**Webhooks:** `store/order/statusUpdated` — when referred customer's first order reaches "Completed", trigger reward issuance after the configured delay.

**Implementation notes:**
- Referral attribution: injected script reads `?ref={code}` from the URL and stores it in `localStorage` + a cookie. On sign-up and checkout, the script appends `?ref={code}` to the checkout URL; `store/order/created` reads the order's referral cookie via a storefront metafield.
- Self-referral prevention: on reward trigger, verify `newCustomerId !== referrerId` and that the new customer's `date_created` is after the referral link was created (no retroactive referrals).
- Fraud flags: auto-flag referrals where the new customer's IP matches the referrer's last login IP (stored in a `CustomerMeta` table populated from the script beacon).
- Reward delay: store `rewardEligibleAt = orderCompletedAt + delayDays` in `Referral`; cron job checks daily.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The referral landing page (`/?ref={code}`) is handled by the injected script client-side — no separate server route needed.

**Start with:** `lib/services/referral-reward.ts` — `issueRewards(referralId, accessToken)` that validates fraud checks, issues store credit or creates a coupon for both parties, and sets `Referral.status = rewarded`.

---

### 132. Dynamic Pricing Engine

**`apps/dynamic-pricing/`** | Railway + Postgres | Pro $79/mo → Enterprise $149/mo

**Purpose:** Automatically adjusts product prices in real time based on configurable rules: competitor price matching, stock level triggers, time-of-day/week windows, demand signals (recent order velocity), and margin floors. Writes changes to BC Price Lists to leave catalog prices untouched.

**BigCommerce APIs:**
- `GET /v3/pricelists` — list and manage price lists
- `PUT /v3/pricelists/{id}/records` — write dynamic price overrides
- `GET /v3/catalog/products` — base prices and cost (if stored in BC)
- `GET /v3/inventory/items` — current stock levels for inventory-based rules
- `GET /v2/orders` — recent order velocity for demand-based rules

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model PricingRule {
  id          String   @id @default(cuid())
  storeHash   String
  name        String
  priority    Int
  active      Boolean  @default(true)
  trigger     String   // "stock_below" | "time_window" | "demand_spike" | "margin_floor"
  conditions  Json
  action      Json     // {type: "percent_off" | "fixed", value: number}
  priceListId Int
  createdAt   DateTime @default(now())
}

model PriceAdjustment {
  id           String   @id @default(cuid())
  storeHash    String
  ruleId       String
  variantId    Int
  fromPrice    Float
  toPrice      Float
  reason       String
  appliedAt    DateTime @default(now())
  revertedAt   DateTime?
}
```

**Screens:**
- Rule builder — create/edit rules with trigger type, conditions, action (% discount, fixed amount, price floor), target price list, and schedule window
- Active adjustments — all currently applied price changes with applied-at time, rule name, and revert button
- Adjustment history — log of all price changes with before/after values and reason
- Simulation mode — run rules against current catalogue without writing to BC; shows what would change
- Margin guard — set global margin floor (cost + X%); engine never adjusts below this regardless of rules

**Webhooks:** `store/product/inventory/order` — trigger re-evaluation of stock-based rules when inventory changes.

**Implementation notes:**
- Rule execution: Railway cron runs every 15 minutes; evaluates all active rules in priority order; compares computed price against current price list record; only writes to BC if the price differs (avoid unnecessary API calls).
- Margin floor: requires cost price to be stored in BC product `cost_price` field or in a `ProductCost` Postgres table (if BC doesn't store cost). Check cost before writing any adjustment.
- Competitor pricing: app does NOT scrape competitor sites. It accepts manual competitor price imports via CSV or a webhook from an external price intelligence tool. Store competitor prices in a `CompetitorPrice` table.
- Price list strategy: all dynamic adjustments go to a dedicated "Dynamic" price list linked to the "All Customers" group — catalog prices remain clean. Reverting = deleting the price list record for that variant (falls back to catalog price).
- Rule conflicts: highest-priority rule wins per variant. Log which rule was applied.
- This is a candidate for sharing `lib/rule-engine.ts` with apps 110 and 122.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/price-engine.ts` — `evaluateRulesForVariant(variantId, rules, context: {stock, recentOrders, costPrice})` returning the computed price or `null` (no change).

---

### 133. Accounting Sync

**`apps/accounting-sync/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Syncs BC orders, refunds, and payouts to QuickBooks Online or Xero, mapping BC line items to chart-of-accounts codes and creating invoices, credit notes, and payment records in the accounting platform automatically.

**BigCommerce APIs:**
- `GET /v2/orders` — orders to sync
- `GET /v2/orders/{id}/products` — line items
- `GET /v2/orders/{id}/refunds` — refunds / credit notes
- `GET /v2/orders/{id}/taxes` — tax breakdown for accounting mapping

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model AccountingConnection {
  id           String   @id @default(cuid())
  storeHash    String
  platform     String   // "quickbooks" | "xero"
  accessToken  String   // encrypted, external OAuth token
  refreshToken String   // encrypted
  realmId      String?  // QuickBooks company ID
  lastSyncAt   DateTime?
  createdAt    DateTime @default(now())
}

model SyncRecord {
  id             String   @id @default(cuid())
  storeHash      String
  bcOrderId      Int
  accountingId   String   // invoice/credit note ID in the accounting platform
  platform       String
  syncedAt       DateTime @default(now())
  status         String   // "synced" | "error"
  errorMessage   String?
}

model AccountMapping {
  id          String @id @default(cuid())
  storeHash   String
  bcField     String // "product_sale" | "shipping" | "tax" | "discount"
  accountCode String // chart-of-accounts code in accounting platform
}
```

**Screens:**
- Connection — OAuth link to QuickBooks or Xero; reconnect on token expiry
- Account mapping — map BC order fields (product revenue, shipping, tax, discounts) to chart-of-accounts codes
- Sync status — orders synced today/week; error queue with retry; last sync timestamp
- Manual sync — trigger sync for a date range or specific order ID
- Settings — sync trigger (real-time on order complete vs scheduled batch), cutoff date for historical sync

**Webhooks:** `store/order/statusUpdated` — sync order to accounting when status reaches "Completed"; `store/order/refund/created` — sync refund as credit note.

**Implementation notes:**
- QuickBooks OAuth: use the `intuit-oauth` npm package. Store access + refresh tokens encrypted in Postgres. Refresh automatically when `401` returned.
- Xero OAuth: similar pattern with `xero-node`. Each accounting platform gets its own `lib/accounting/{platform}.ts` module implementing a common `AccountingClient` interface.
- Idempotency: check `SyncRecord` before creating an invoice — if `bcOrderId` already synced, skip or update.
- Tax mapping: BC tax lines map to the accounting platform's tax codes. Merchant configures this in Account Mapping screen.
- Historical sync: paginate `GET /v2/orders?min_date_created={cutoff}` and process in batches of 50 with a 500ms delay to stay within BC rate limits.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The external OAuth flows (QBO/Xero) are additional OAuth handshakes — separate from BC OAuth — handled via `app/api/accounting/callback/route.ts`.

**Start with:** `lib/accounting/interface.ts` — the `AccountingClient` interface with `createInvoice`, `createCreditNote`, and `recordPayment` methods; then implement `lib/accounting/quickbooks.ts`.

---

### 134. CRM Sync

**`apps/crm-sync/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Keeps BC customer and order data in sync with HubSpot or Salesforce. Contacts, companies, deals, and activity timelines in the CRM reflect real-time BC data; CRM deal stages can trigger BC actions like customer group changes.

**BigCommerce APIs:**
- `GET /v3/customers` — customer data for CRM contacts
- `GET /v2/orders?customer_id={id}` — orders as CRM deals/activities
- `PUT /v3/customers/{id}` — apply customer group changes triggered by CRM
- `GET /v3/customer_groups` — group mapping for CRM segments

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model CRMConnection {
  id           String   @id @default(cuid())
  storeHash    String
  platform     String   // "hubspot" | "salesforce"
  accessToken  String   // encrypted
  refreshToken String?  // encrypted
  instanceUrl  String?  // Salesforce instance URL
  portalId     String?  // HubSpot portal ID
  lastSyncAt   DateTime?
  createdAt    DateTime @default(now())
}

model FieldMapping {
  id          String @id @default(cuid())
  storeHash   String
  bcField     String
  crmField    String
  direction   String // "bc_to_crm" | "crm_to_bc" | "bidirectional"
}

model SyncLog {
  id         String   @id @default(cuid())
  storeHash  String
  entityType String
  entityId   String
  action     String
  status     String
  createdAt  DateTime @default(now())
}
```

**Screens:**
- Connection — OAuth to HubSpot or Salesforce; connection status and token health indicator
- Field mapping — map BC customer/order fields to CRM contact/deal properties; set sync direction per field
- Sync dashboard — contacts synced, orders synced, last sync time, error count
- Conflict resolver — fields where BC and CRM values differ with a "use BC" / "use CRM" decision per conflict
- Settings — sync frequency, entity types to sync (contacts only / contacts + deals / all)

**Webhooks:** `store/customer/created`, `store/customer/updated` — push customer changes to CRM in real time; `store/order/created` — create deal/activity in CRM.

**Implementation notes:**
- HubSpot: use the `@hubspot/api-client` SDK. Contacts map to BC customers (`email` as unique key). Orders map to Deals with `dealstage` driven by BC order status.
- Salesforce: use `jsforce`. Contacts map to Salesforce Contacts; orders map to Opportunities.
- Conflict detection: compare `customer.date_modified` (BC) against CRM last-modified timestamp. Store the last-sync values in a `SyncSnapshot` table to detect which side changed.
- Bidirectional sync risk: CRM→BC writes are limited to fields explicitly marked `crm_to_bc` or `bidirectional` in field mappings, and only for `customer_group_id` changes.
- This is the most complex external integration — HubSpot and Salesforce OAuth, field mapping UI, and conflict resolution together make it a multi-week build.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. External OAuth callbacks at `app/api/crm/callback/route.ts`.

**Start with:** `lib/crm/interface.ts` — the `CRMClient` interface with `upsertContact`, `upsertDeal`, `getContact` methods; then `lib/crm/hubspot.ts`.

---

### 135. ERP Connector

**`apps/erp-connector/`** | Railway + Postgres | Enterprise $149/mo+

**Purpose:** Bridges BC with on-premise or cloud ERPs (NetSuite, SAP Business One, Microsoft Dynamics). Syncs orders, products, and inventory bidirectionally via a configurable field mapping layer and a queue-based sync engine with full audit trail.

**BigCommerce APIs:**
- `GET /v2/orders` — outbound order sync to ERP
- `PUT /v3/inventory/items` — inbound inventory updates from ERP
- `PUT /v3/catalog/products/{id}` — inbound product data from ERP
- `GET /v3/catalog/products` — outbound product catalogue to ERP

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ERPConnection {
  id           String   @id @default(cuid())
  storeHash    String
  erpType      String   // "netsuite" | "sap" | "dynamics" | "generic_rest"
  endpoint     String
  credentials  String   // encrypted JSON
  active       Boolean  @default(true)
  createdAt    DateTime @default(now())
}

model SyncQueue {
  id          String   @id @default(cuid())
  storeHash   String
  direction   String   // "bc_to_erp" | "erp_to_bc"
  entityType  String   // "order" | "product" | "inventory"
  entityId    String
  payload     Json
  status      String   @default("pending") // pending | processing | done | error
  attempts    Int      @default(0)
  createdAt   DateTime @default(now())
  processedAt DateTime?
  error       String?
}

model ERPFieldMapping {
  id          String @id @default(cuid())
  storeHash   String
  entityType  String
  bcField     String
  erpField    String
  transform   String? // optional JS expression for value transformation
}
```

**Screens:**
- Connection config — ERP type selector; endpoint URL; credential entry (API key / OAuth / basic auth depending on ERP)
- Field mappings — per-entity-type mapping table with optional transform expressions (e.g. `value.toUpperCase()` for SKU normalisation)
- Sync queue — pending/processing/error items; retry failed items; inspect payload; clear queue
- Audit log — full history of every sync operation with before/after values
- Health monitor — last successful sync per entity type; error rate gauge; connection ping

**Webhooks:** `store/order/created`, `store/order/statusUpdated` — enqueue orders to the `SyncQueue` for ERP push.

**Implementation notes:**
- The ERP Connector is intentionally adapter-based. Each ERP type gets its own `lib/erp/{type}.ts` implementing an `ERPAdapter` interface with `pushOrder`, `pushProduct`, `pullInventory` methods. The generic REST adapter covers custom ERPs.
- Field mapping transform expressions are evaluated in a sandboxed `new Function()` context — never `eval()` — with only `value` and `record` in scope.
- Queue processor: Railway cron runs every 2 minutes; picks up to 10 pending items from `SyncQueue` ordered by `createdAt`; processes sequentially within each entity type to preserve order.
- Retry with exponential backoff: `attempts × 5 minutes` delay before retry; cap at 5 attempts then set `status = error` and alert merchant.
- This is the highest-complexity single app in the catalogue. Plan for a 4–6 week build. Prioritise the NetSuite adapter first as it has the most common demand.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The ERP adapter pattern is a strong candidate for extraction to `packages/erp-adapters/` once two or more adapters are stable.

**Start with:** `lib/erp/interface.ts` — the `ERPAdapter` interface; then `lib/queue/processor.ts` — the queue drain function that calls the appropriate adapter method per entity type.

---

### 136. Dropship Manager

**`apps/dropship/`** | Railway + Postgres | Pro $49/mo → Enterprise $99/mo

**Purpose:** Automates the dropship workflow: when an order containing a dropship product is placed, the app automatically forwards the order to the correct supplier via email or API, tracks supplier fulfilment, and imports tracking numbers back into BC.

**BigCommerce APIs:**
- `GET /v2/orders/{id}` — new order details
- `GET /v2/orders/{id}/products` — line items to identify dropship products
- `POST /v2/orders/{id}/shipments` — create a BC shipment record when tracking is received
- `GET /v3/catalog/products/{id}/metafields` — read dropship supplier assignment

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model DropshipSupplier {
  id             String            @id @default(cuid())
  storeHash      String
  name           String
  email          String?
  apiEndpoint    String?
  apiKey         String?           // encrypted
  notifyMethod   String            @default("email") // "email" | "api" | "webhook"
  products       SupplierProduct[]
  orders         DropshipOrder[]
}

model SupplierProduct {
  id             String           @id @default(cuid())
  supplierId     String
  supplier       DropshipSupplier @relation(fields: [supplierId], references: [id])
  bcProductId    Int
  supplierSku    String
}

model DropshipOrder {
  id             String           @id @default(cuid())
  storeHash      String
  bcOrderId      Int
  supplierId     String
  supplier       DropshipSupplier @relation(fields: [supplierId], references: [id])
  status         String           @default("sent") // sent | confirmed | shipped | cancelled
  trackingNumber String?
  carrier        String?
  sentAt         DateTime         @default(now())
  shippedAt      DateTime?
}
```

**Screens:**
- Supplier directory — CRUD for dropship suppliers; assign BC products to suppliers; configure notify method
- Order queue — new orders pending supplier forwarding; auto-forward toggle; manual forward button
- Tracking import — paste or upload tracking numbers from supplier; app creates BC shipments in bulk
- Supplier performance — on-time rate, average lead time, return rate per supplier
- Settings — auto-forward threshold (e.g. only auto-forward if all items are dropship); email template for supplier notifications

**Webhooks:** `store/order/created` — detect dropship items; auto-create `DropshipOrder` and forward to supplier.

**Implementation notes:**
- Supplier email notification: render an order summary HTML template (`lib/email/dropship-order.ts`) with the supplier's products, quantities, shipping address, and BC order number. Send via Resend with a "Reply to confirm" CTA.
- Supplier API forward: each supplier API integration lives in `lib/suppliers/{supplierId}.ts` implementing a `SupplierAdapter` interface. For custom APIs, the merchant configures endpoint + API key + a JSON payload template with BC merge variables.
- Tracking import: merchant receives tracking via email from supplier; pastes it into the tracking import screen. App calls `POST /v2/orders/{bcOrderId}/shipments` with the tracking number and carrier. Optionally accept a CSV upload for bulk import.
- Auto-detection: a product is a dropship product if it has a `SupplierProduct` record. On `store/order/created`, check all line items.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/dropship-forward.ts` — `forwardOrderToSupplier(dropshipOrder, supplier, bcOrder, accessToken)` that dispatches via email or API based on `supplier.notifyMethod`.

---

### 137. Store Cloner

**`apps/store-cloner/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Enterprise $149/mo

**Purpose:** Exports a complete snapshot of a BC store (products, categories, pages, scripts, customer groups, coupons, price lists) and imports it into another BC store — essential for staging/production workflows, store migrations, and franchisee onboarding.

**BigCommerce APIs:**
- `GET /v3/catalog/products` — export all products + variants + images + metafields
- `GET /v3/catalog/categories/tree` — full category tree
- `GET /v3/content/pages` — store pages
- `GET /v3/content/scripts` — installed scripts
- `GET /v3/customer_groups` — groups
- `GET /v3/promotions` — coupons and promotions
- `POST /v3/catalog/products`, `POST /v3/catalog/categories` — import to destination
- All same endpoints for both source and destination stores

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model CloneJob {
  id              String   @id @default(cuid())
  storeHash       String
  destStoreHash   String
  status          String   @default("queued") // queued | running | done | error
  entityTypes     Json     // ["products","categories","pages","scripts","groups","promotions"]
  exportedAt      DateTime?
  importedAt      DateTime?
  r2Key           String?  // snapshot ZIP in R2
  totalEntities   Int      @default(0)
  processedCount  Int      @default(0)
  createdAt       DateTime @default(now())
  log             CloneLog[]
}

model CloneLog {
  id        String   @id @default(cuid())
  jobId     String
  job       CloneJob @relation(fields: [jobId], references: [id])
  entity    String
  entityId  Int
  status    String   // "created" | "skipped" | "error"
  detail    String?
  createdAt DateTime @default(now())
}
```

**Screens:**
- Source selector — pick the source store from installed instances; select entity types to clone
- Destination — enter destination store hash + access token (destination must have the app installed); or import from a previously saved snapshot
- Progress — real-time progress bar (SSE or polling) showing entities processed; live log stream
- Snapshot library — saved R2 snapshots for re-import; download as ZIP; delete
- Clone log — per-entity status (created/skipped/error) with diff summaries

**Webhooks:** None.

**Implementation notes:**
- Export: paginate all BC endpoints (products can be 10,000+); stream into a JSON snapshot format; compress to ZIP and store in R2. Record the R2 key in `CloneJob`.
- Import: unzip snapshot; process categories first (must exist before products reference them); then products; then pages; then scripts; then groups; then promotions. Log each entity result.
- ID remapping: source entity IDs will differ in the destination. Build a `Map<sourceId, destId>` in memory during import for cross-reference resolution (e.g. a product's `categories` array uses source category IDs — remap before POST).
- Image handling: copy product image URLs from the source; if the destination is a different store, re-upload images via `POST /v3/catalog/products/{id}/images` with the source image URL (BC fetches from URL directly).
- Progress reporting: write `CloneJob.processedCount` every 50 entities; client polls `/api/clone/{jobId}/status` every 3 seconds.
- This job can run for 30–60 minutes for large stores — use a Railway background worker process rather than a Next.js API route with a request timeout.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. The long-running clone job runs in a separate `worker/clone-worker.ts` process invoked via a Railway cron or queue. Deviates from the typical request-response pattern — document in `apps/store-cloner/CLAUDE.md`.

**Start with:** `lib/export/products.ts` — `exportProducts(sourceHash, accessToken)` that paginates all BC products and returns a `CloneSnapshot['products']` array.

---

### 138. Accessibility Scanner

**`apps/accessibility/`** | Cloudflare Workers + Hyperdrive + Postgres + R2 | Pro $39/mo

**Purpose:** Crawls a store's storefront pages and runs WCAG 2.1 AA accessibility checks (using axe-core via Puppeteer). Surfaces violations with severity, element selector, and remediation guidance. Generates a PDF audit report.

**BigCommerce APIs:**
- `GET /v3/content/pages` — discover all store pages to scan
- `GET /v3/catalog/products?limit=10` — sample product pages for scanning

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ScanJob {
  id           String      @id @default(cuid())
  storeHash    String
  storeUrl     String
  status       String      @default("queued") // queued | running | done | error
  pageCount    Int         @default(0)
  violationCount Int       @default(0)
  reportR2Key  String?
  startedAt    DateTime?
  completedAt  DateTime?
  createdAt    DateTime    @default(now())
  violations   Violation[]
}

model Violation {
  id          String   @id @default(cuid())
  jobId       String
  job         ScanJob  @relation(fields: [jobId], references: [id])
  pageUrl     String
  ruleId      String   // axe rule ID e.g. "color-contrast"
  impact      String   // "minor" | "moderate" | "serious" | "critical"
  description String
  selector    String
  html        String?
}
```

**Screens:**
- Scan dashboard — last scan date, total violations by severity (recharts bar chart), pass rate trend over time
- New scan — trigger a scan; estimated time; progress polling
- Violations list — filterable by page, severity, rule type; each row shows selector, description, and remediation link (dequeues.com/axe/{ruleId})
- Page breakdown — per-URL violation count; click through to see violations for that page
- PDF report — download a branded Arcane PDF report (Puppeteer-rendered) listing all violations by severity

**Webhooks:** None.

**Implementation notes:**
- Scanner: Puppeteer launches a headless Chromium instance, navigates to each page URL, injects the `axe-core` script, runs `axe.run()`, and captures violations. Each page scan takes ~3–8 seconds.
- Concurrency: scan up to 3 pages in parallel to balance speed vs Railway RAM; 3 Puppeteer instances × ~200MB each = ~600MB peak.
- Page discovery: combine `GET /v3/content/pages` (static pages) + a sample of product pages (`/products/{slug}`) + category pages. Limit to 50 pages per scan to keep runtime under 5 minutes.
- PDF generation: after all violations are collected, render a summary HTML template and convert to PDF via Puppeteer. Upload to R2 and set `ScanJob.reportR2Key`.
- Scheduled scans: Railway cron can run a scan weekly; compare violation count to previous scan and email merchant with a delta summary.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Puppeteer usage mirrors apps 85 and 129 — document `512MB minimum RAM` in `apps/accessibility/CLAUDE.md`. The `/api/scan/{jobId}/status` polling endpoint returns `processedCount / pageCount` progress.

**Start with:** `lib/scanner/axe-runner.ts` — `scanPage(url)` that launches Puppeteer, injects axe-core, runs `axe.run()`, and returns a `Violation[]` array for that page.

---

### 139. Product Performance

**`apps/product-performance/`** | Railway + Postgres | Pro $29/mo

**Purpose:** Surfaces per-product and per-variant revenue analytics that BC's built-in reporting doesn't provide: revenue by variant, sell-through rate, margin contribution, repeat purchase rate, and returns rate — all in one dashboard.

**BigCommerce APIs:**
- `GET /v2/orders` — full order history (paginated)
- `GET /v2/orders/{id}/products` — line items with variant detail
- `GET /v3/catalog/products` — product cost prices and inventory
- `GET /v3/inventory/items` — current stock for sell-through calculation

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ProductStat {
  id               String   @id @default(cuid())
  storeHash        String
  bcProductId      Int
  bcVariantId      Int
  sku              String
  periodStart      DateTime
  periodEnd        DateTime
  revenue          Float
  unitsSold        Int
  avgOrderValue    Float
  returnRate       Float
  repeatBuyerRate  Float
  marginContrib    Float?
  calculatedAt     DateTime @default(now())
  @@unique([storeHash, bcVariantId, periodStart])
}
```

**Screens:**
- Overview — top 10 products by revenue, worst 10 by return rate, top 10 by margin contribution; period selector (last 30/90/365 days)
- Product deep-dive — select a product to see revenue trend chart, variant breakdown table, buyers who also bought X (affinity), return timeline
- Variant analysis — variant-level table: revenue, units, AOV, return rate, stock remaining, sell-through %; sortable columns
- Margin report — revenue vs cost vs margin per product; requires `cost_price` to be set on BC products
- Export — CSV export of any table view for use in spreadsheets

**Webhooks:** `store/order/statusUpdated` — recalculate stats for affected products when order reaches "Completed" or "Refunded".

**Implementation notes:**
- Initial data load: on install, paginate all BC orders and build `ProductStat` records per variant per 30-day period. Store in Postgres as a materialised aggregate — not raw events.
- Repeat buyer rate: count distinct customers who purchased the same variant in more than one order ÷ total distinct customers for that variant.
- Affinity (also-bought): on deep-dive page, query all orders containing the product; count co-occurring products; return top 5. Pure SQL — no ML needed.
- Return rate: `refund line items for variant / total units sold`. Requires `GET /v2/orders/{id}/refunds` during initial sync.
- Nightly recalculation: Railway cron refreshes `ProductStat` for the last 30 days to incorporate the latest orders without a full resync.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern.

**Start with:** `lib/services/product-stats.ts` — `calculateProductStats(storeHash, variantId, periodStart, periodEnd, orders)` that computes and upserts a `ProductStat` record.

---

### 140. Changelog / Release Notes

**`apps/changelog/`** | Railway + Postgres | Free (bundled with all Arcane apps)

**Purpose:** A meta-app for the Arcane & Pillar platform itself. Shows merchants what's new across all their installed Arcane apps — version notes, feature highlights, and upcoming changes — directly in the BC Admin embed. Doubles as an internal release coordination tool for the Arcane team.

**BigCommerce APIs:**
- `POST /v3/content/scripts` — inject a "What's new" badge on the BC Admin sidebar (optional)
- `GET /v2/store` — confirm store identity on load

**Legacy Data Model Sketch (translate to Drizzle):**
```txt
model ChangelogEntry {
  id          String   @id @default(cuid())
  appSlug     String   // "duplicator" | "widgets" | "loyalty" | "all"
  version     String
  releaseDate DateTime
  type        String   // "feature" | "improvement" | "fix" | "deprecation"
  title       String
  body        String   // Markdown
  published   Boolean  @default(false)
  createdAt   DateTime @default(now())
}

model SeenEntry {
  id         String   @id @default(cuid())
  storeHash  String
  entryId    String
  seenAt     DateTime @default(now())
  @@unique([storeHash, entryId])
}
```

**Screens:**
- Changelog feed — chronological list of published entries across all Arcane apps; unread badge count; filter by app; "mark all read"
- Entry detail — full Markdown-rendered release note with screenshots; external link to full docs in `content/`
- Admin: entry editor (internal tool, not merchant-facing) — create/edit/publish changelog entries; preview Markdown rendering
- Admin: broadcast — mark an entry as requiring merchant acknowledgment (shows a modal on next BC Admin load)

**Webhooks:** None.

**Implementation notes:**
- This app is distinct from the public-facing `content/changelogs/` files. `content/` is user-facing product documentation. This app is the in-BC-Admin delivery mechanism — the last mile from the changelog content to the merchant.
- Unread count: compare `ChangelogEntry.published = true` entries after the store's last-seen `SeenEntry.seenAt`; surface as a red badge on the app nav.
- Content sync from CMS: optionally pull published changelog entries from the Payload CMS (`apps/cms/`) via the `@arcane/content-client` package rather than storing them locally in Postgres. This makes the CMS the single source of truth for all Arcane content.
- The admin entry editor is a `/admin/*` route group protected by a hardcoded `ADMIN_SECRET` env var — not BC OAuth — since it is Arcane-internal only. Document this deviation in `apps/changelog/CLAUDE.md`.
- This is the lowest-risk High-difficulty app to build first — it has no external APIs, no complex state machines, and minimal webhooks. Build it as the team's first "dog-food" app.

**Monorepo fit:** Standard Workers + Hyperdrive + Postgres pattern. Deviations: `/admin/*` uses a shared secret gate (not BC OAuth); optionally uses `@arcane/content-client` from `packages/content-client/` for CMS-sourced entries.

**Start with:** `lib/services/changelog.ts` — `getUnreadEntries(storeHash, appSlugs)` that queries `ChangelogEntry` joined against `SeenEntry` to return only unseen published entries for the store's installed apps.

---

*End of future-apps catalogue. 140 apps total — Low: 1–30, Medium: 31–100, High: 101–140.*
