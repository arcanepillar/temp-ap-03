# Arcane & Pillar — Master Monorepo Architecture

## 1. Purpose

This document defines the master architecture for the Arcane & Pillar monorepo and platform system.

The system is focused on building, managing, and scaling **BigCommerce apps only**. The architecture supports:

- The Arcane & Pillar marketing website
- A headless CMS for website/app content
- Multiple BigCommerce embedded apps
- A shared Platform API
- A shared platform database for stores, installs, billing, subscriptions, trials, promos, and cross-app intelligence
- App-specific databases for each app’s operational data
- Shared packages for UI, layout, BigCommerce auth, billing, platform API access, content API access, and types
- Railway and Cloudflare hosting depending on the workload
- Cloudflare R2 for media/assets
- Cloudflare D1 for lightweight Cloudflare-hosted app data where appropriate
- Caching rules for cost reduction and speed

The system should be easy to start in one monorepo and still allow apps to be separated into independent repositories later if needed.

---

## 2. Core assumptions

This architecture assumes:

- Platform focus: **BigCommerce apps only**
- Realistic install target: approximately **3,000 stores**
- High ceiling: approximately **10,000 stores**
- BigCommerce total addressable market: approximately **40,000–50,000 stores**
- Many apps are merchant/admin-only embedded apps
- Storefront runtime traffic should be avoided where possible
- For the Widgets App specifically:
  - Merchants configure widgets inside the BigCommerce admin/app dashboard
  - Widget templates/configuration are pushed into BigCommerce
  - Storefront does **not** call Arcane & Pillar app databases at runtime
  - Storefront does **not** depend on Arcane & Pillar app resources after setup

This reduces runtime infrastructure pressure. The major engineering priorities are:

- Reliable BigCommerce install/load/uninstall/reinstall flows
- Clean data separation between stores, apps, and channels
- Billing/subscription accuracy
- Reusable app foundations
- Low operating cost
- Strong security boundaries
- Consistent UI/UX across all apps
- Easy deployment and future separation
- Day-one readiness for support, legal/privacy, release management, Marketplace review,
  observability, disaster recovery, and enterprise-readiness hooks

---

## 3. High-level architecture

```txt
arcanepillar.com
│
├── Website
│   ├── Next.js
│   ├── Cloudflare Workers via OpenNext
│   ├── Mostly static and cached
│   └── Uses CMS + Platform API for safe public data
│
├── CMS
│   ├── Payload CMS
│   ├── Railway Node service
│   ├── Railway Postgres database
│   └── Cloudflare R2 media storage
│
├── Platform API
│   ├── Hono + TypeScript
│   ├── Railway Node service
│   ├── Drizzle ORM
│   ├── Shared Railway Postgres database
│   └── Gateway for installs, billing, subscriptions, promos, trials, and shared store data
│
├── BigCommerce Apps
│   ├── Cloudflare-hosted apps for simple/read-heavy/admin-light apps
│   ├── Railway-hosted apps for complex/backend-heavy apps
│   ├── App-specific D1 or Postgres databases
│   └── Shared packages for UI, auth, billing, and platform access
│
├── Storage
│   ├── Cloudflare R2 for media, screenshots, downloads, backups
│   └── App-specific storage where required
│
└── Cloudflare
    ├── DNS
    ├── CDN
    ├── Cache Rules
    ├── R2
    ├── Turnstile
    ├── Web Analytics
    └── Optional D1 / KV / Workers for lightweight apps
```

---

## 4. Monorepo structure

The platform uses a single pnpm workspace monorepo.

```txt
arcane-and-pillar/
│
├── apps/
│   ├── website/              # Next.js marketing/docs website — Cloudflare Workers/OpenNext
│   ├── cms/                  # Payload CMS — Railway
│   ├── duplicator/           # Page Duplicator BC app — Railway
│   ├── widgets/              # Widget Templates BC app — Railway
│   └── billing-server/       # Local BC Unified Billing API mock (dev only)
│
├── packages/
│   ├── ui/                   # Shared design system and React components (skeleton)
│   └── content-client/       # Typed SDK for Payload CMS REST API (skeleton)
│
├── content/
│   ├── docs/                 # MDX docs
│   ├── guides/               # MDX guides
│   └── changelog/            # MDX or CMS-backed changelog
│
├── knowledge/                # Internal architecture and implementation docs
│   ├── architecture.md
│   ├── working-rules.md
│   ├── index.md
│   ├── bigcommerce/
│   ├── platform/
│   ├── infra/                # railway.md, cloudflare.md, caching.md, deployment-runbook.md
│   ├── bootstrap/
│   ├── apps/                 # one-page app summaries
│   ├── packages/             # one-page package summaries
│   ├── decisions/
│   └── archive/
│
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

---

## 5. Package manager

Use **pnpm workspaces**.

`pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

Rules:

- Each app has its own `package.json`.
- Shared reusable code lives in `packages/*`.
- Apps can import shared packages using `workspace:*`.
- Apps must not import code directly from another app folder.
- Keep each app independently deployable.

Good:

```txt
apps/widget-provider imports packages/platform-client
apps/widget-provider imports packages/bigcommerce-auth
apps/widget-provider imports packages/ui
```

Bad:

```txt
apps/widget-provider imports apps/store-locator/lib/something
```

---

## 6. Deployment targets

| Area                             | Preferred host             | Reason                                                        |
| -------------------------------- | -------------------------- | ------------------------------------------------------------- |
| Marketing website                | Cloudflare Workers/OpenNext | Fast, globally cached, supports Next.js SSR/ISR content routes |
| Payload CMS                      | Railway                    | Better Node/Payload/Postgres fit                              |
| Platform API                     | Railway                    | Shared DB access, billing, installs, secure backend logic     |
| BigCommerce embedded apps        | Cloudflare Workers         | Cheap runtime, global edge, cookieless embedded-app fit       |
| Media/assets                     | Cloudflare R2              | Cheap object storage, CDN-friendly                            |
| Shared platform DB               | Railway Postgres           | Strong relational data for billing/install/subscription logic |
| Initial app DBs                  | Railway Postgres via Hyperdrive | Low-cost Postgres with portability to Neon               |
| Later app DBs                    | Neon Postgres via Hyperdrive | Stronger isolation, branching, restore, and scale        |

---

## 7. Website architecture

`apps/website` is the public Arcane & Pillar marketing/docs site.

Recommended stack:

- Next.js App Router
- TypeScript
- Tailwind CSS
- Shared `@arcane/ui`
- Shared `@arcane/content-client`
- Shared `@arcane/platform-client` where safe public data is needed
- Cloudflare Workers via OpenNext
- MDX for docs/guides

Website responsibilities:

- Homepage
- Services pages
- App landing pages
- Blog/news pages
- Docs and guides
- Pricing/display pages
- Contact forms
- Newsletter/waitlist/trial forms
- Public app listings
- Public promotions

Website data sources:

```txt
Website
├── CMS public API
│   └── pages, blog, app content, support content, marketing copy
│
├── Platform API public endpoints
│   └── app listings, waitlist, trial signup, safe public promotion data
│
├── Website DB
│   └── contact forms, newsletter, lead capture, waitlist cache if needed
│
└── MDX
    └── docs, guides, technical content
```

Website database:

- Can be Cloudflare D1 for low-cost simple website records
- Can be Railway Postgres if the website needs richer relational data
- Should be separate from the shared Platform DB

Website DB should store only website-specific data:

- Contact form submissions
- Newsletter signups
- Waitlist forms
- Feedback
- Lead magnet requests
- Lightweight website analytics summaries

---

## 8. CMS architecture

`apps/cms` is Payload CMS hosted on Railway.

Recommended stack:

- Payload CMS
- Next.js runtime as required by Payload
- TypeScript
- Railway Node service
- Railway Postgres database
- Cloudflare R2 via S3-compatible storage adapter

CMS responsibilities:

- Website pages
- Blog posts
- App landing page copy
- SEO fields
- Reusable content blocks
- App FAQs
- App banners
- Announcements
- Promotions/cross-sell copy
- Support links
- Onboarding content
- Changelog entries
- Non-critical feature flags
- Media library

CMS should not be the source of truth for:

- Billing logic
- Subscription status
- Store authentication
- Access tokens
- BigCommerce install records
- Usage limits
- Critical permissions
- App-specific operational data

Those belong in the Platform API/shared Platform DB or app-specific databases.

### CMS public app-content API

The CMS exposes safe read-only content:

```txt
GET /app-content/:appSlug
```

Recommended response:

```json
{
  "app": {},
  "banners": [{ "campaignKey": "cross_sell:widgets" }],
  "announcements": [],
  "faqs": [],
  "promotions": [{ "campaignKey": "cross_sell:widgets" }],
  "supportLinks": [],
  "onboardingSteps": [],
  "featureFlags": {},
  "changelog": []
}
```

This endpoint is consumed by:

- Website
- BigCommerce app dashboards
- Shared `@arcane/content-client`

`campaignKey` is optional. Entries without it are public app content and can render without Platform
API. Entries with it are targeted content and must only render after the app backend confirms the key
is eligible through Platform API.

Cache header:

```txt
Cache-Control: public, s-maxage=300, stale-while-revalidate=3600
```

CMS public endpoints must never expose admin-only/private fields.

---

## 9. Platform API architecture

`apps/platform-api` is the shared backend gateway for platform-level operations.

Recommended stack:

- Hono
- TypeScript
- Drizzle
- Railway Postgres
- Zod validation
- Pino logging
- JWT/HMAC/signed request validation
- Railway hosting
- Cloudflare cache in front of safe public GET endpoints

The Platform API is the only approved gateway to the shared Platform DB.

Apps and the website should not connect directly to the shared Platform DB.

### Platform API responsibilities

- BigCommerce install lifecycle
- BigCommerce load/session validation
- BigCommerce uninstall/reinstall handling
- Shared store identity
- App install records
- Subscription checks
- Billing state
- Trial and early signup records
- Cross-app promo eligibility
- Shared banners/promos where they depend on store/app/subscription state
- License checks
- Usage summaries
- Internal admin lookups

Platform API is a control plane, not a runtime dependency for embedded app operation. Each app
must keep the install/session, token, plan, billing intent, entitlement, and app-specific records
it needs in its own database. Apps write local state first and sync Platform API second through an
app-local outbox. If Platform API or the shared Platform DB is unavailable, app auth, billing
enforcement, BigCommerce writes, and core UI must continue from the app-local database.

Apps must not connect directly to the shared Platform DB. Browser code calls the app backend; the
app backend calls Platform API with service-token auth, short timeouts, and safe fallbacks.

### Platform API route groups

```txt
/public/*
  Website-safe unauthenticated or lightly protected routes

/app/*
  App-authenticated routes used by embedded apps

/install/*
  BigCommerce install/load/uninstall lifecycle routes

/billing/*
  Billing webhook and subscription routes

/internal/*
  Internal service/admin routes
```

Example routes:

```txt
GET  /public/apps
GET  /public/apps/:appSlug
POST /public/waitlist
POST /public/trial-signup

POST /install/bigcommerce
GET  /load/bigcommerce
POST /uninstall/bigcommerce

GET  /app/context
GET  /app/subscription
GET  /app/eligible-promotions
GET  /app/banners
POST /app/usage

GET  /stores/:storeHash/context?currentApp=:appSlug

POST /billing/webhook
POST /internal/subscription/update
GET  /internal/store/:storeHash
GET  /internal/store/:storeHash/apps
```

### Platform API directory structure

```txt
apps/platform-api/
├── src/
│   ├── index.ts
│   ├── app.ts
│   ├── routes/
│   │   ├── public.routes.ts
│   │   ├── app.routes.ts
│   │   ├── install.routes.ts
│   │   ├── billing.routes.ts
│   │   └── internal.routes.ts
│   ├── services/
│   │   ├── stores.service.ts
│   │   ├── installs.service.ts
│   │   ├── subscriptions.service.ts
│   │   ├── promotions.service.ts
│   │   ├── trials.service.ts
│   │   └── billing.service.ts
│   ├── middleware/
│   │   ├── auth.middleware.ts
│   │   ├── app-auth.middleware.ts
│   │   ├── internal-auth.middleware.ts
│   │   └── error.middleware.ts
│   ├── db/
│   │   ├── db.ts
│   │   ├── schema.ts
│   │   └── migrations/
│   ├── validators/
│   └── utils/
└── package.json
```

---

## 10. Shared Platform DB architecture

The shared Platform DB is a Railway Postgres database used by the Platform API.

It stores cross-app, platform-level data only.

### Shared Platform DB owns

```txt
stores
apps
store_app_installs
app_channels
subscriptions
plans
billing_events
trials
waitlist_signups
promotions
banner_rules
usage_summaries
audit_events
```

### Shared Platform DB does not own

```txt
widget configuration details
shipping rules
store locator locations
inventory mappings
app-specific operational data
large app analytics logs
large per-event tracking data
```

Those belong in app-specific databases.

### Core key strategy

Use consistent scoping:

```txt
platform + store_hash + app_id + channel_id
```

Minimum unique constraints:

```txt
stores:
unique(platform, store_hash)

apps:
unique(slug)

store_app_installs:
unique(store_id, app_id)

app_channels:
unique(store_id, app_id, channel_id)

subscriptions:
unique(store_id, app_id)
```

### Example shared tables

```txt
stores
- id
- platform
- store_hash
- store_url
- store_name
- owner_email
- created_at
- updated_at

apps
- id
- slug
- name
- status
- created_at
- updated_at

store_app_installs
- id
- store_id
- app_id
- platform
- store_hash
- status
- access_token_encrypted
- scopes
- installed_at
- uninstalled_at
- last_opened_at
- created_at
- updated_at

app_channels
- id
- store_id
- app_id
- channel_id
- channel_name
- platform_channel_type
- is_primary
- status
- created_at
- updated_at

subscriptions
- id
- store_id
- app_id
- plan_id
- status
- billing_provider
- external_subscription_id
- current_period_start
- current_period_end
- created_at
- updated_at

promotions
- id
- title
- message
- source_app_id
- target_app_id
- cta_label
- cta_url
- active
- start_date
- end_date
- created_at
- updated_at

banner_rules
- id
- promotion_id
- show_in_app_id
- exclude_if_installed_app_id
- target_plan_id
- priority
- active
- created_at
- updated_at

audit_events
- id
- store_id
- app_id
- event_type
- actor_type
- metadata_json
- created_at
```

---

## 11. App-specific database architecture

Each app should own its operational data in its own database.

This keeps apps easier to scale, debug, sell, migrate, or split later.

### App DB choices

Use Postgres for embedded BigCommerce apps by default.

Initial provider:

- Railway Postgres through Cloudflare Hyperdrive.

Later provider:

- Neon Postgres through Cloudflare Hyperdrive, app-by-app when traffic, recovery, isolation, or
  branching needs justify it.

Use Cloudflare D1 only for lightweight website or utility state that does not contain billing,
jobs, audit, outbox, restore points, support repair history, or durable merchant workflow data.

### Example: Widgets App DB

Widgets App should follow the same Cloudflare Workers + Hyperdrive + Postgres pattern as other
embedded apps if it stores merchant configuration, placement history, billing state, jobs, or
support diagnostics.

```txt
widget_templates
- id
- app_id
- template_key
- name
- category
- schema_json
- default_config_json
- status

widget_configs
- id
- store_id
- app_id
- channel_id
- widget_id
- template_key
- config_json
- status

widget_placements
- id
- store_id
- app_id
- channel_id
- page_id
- region
- widget_id
- status

widget_settings
- id
- store_id
- app_id
- channel_id
- settings_json
```

Important:

```txt
Widget templates/config are pushed into BigCommerce.
Storefront should not call the app DB or app resources at runtime.
```

### Example: Shipping App DB

Shipping/rates apps are better on Railway Postgres.

```txt
locations
vendors
shipping_rules
pricing_strategies
price_matrices
inventory_mappings
rate_logs
sync_jobs
```

Reason:

- More complex business rules
- More relational data
- More debugging needs
- More background/sync work

---

## 12. BigCommerce app lifecycle

All BigCommerce app lifecycle logic should be centralized through shared packages and Platform API services.

### First install

```txt
1. Verify BigCommerce install callback/signature.
2. Extract platform + store_hash.
3. Upsert store in shared Platform DB.
4. Upsert app install record using store_id + app_id.
5. Store encrypted access token.
6. Mark install status = active.
7. Create default app-specific settings.
8. Create or sync channel records if available.
9. Sync subscription/billing state.
10. Log audit event: install.
```

### App load/open

```txt
1. Verify signed load payload/session.
2. Resolve store by platform + store_hash.
3. Resolve app by app_slug.
4. Confirm install status = active.
5. Update last_opened_at.
6. Load subscription and plan.
7. Load eligible banners/promos.
8. Load app-specific data scoped by store_id + app_id + channel_id if relevant.
9. Render embedded app dashboard.
```

### Uninstall

```txt
1. Verify uninstall callback/signature.
2. Find install by platform + store_hash + app_id.
3. Mark install status = uninstalled.
4. Set uninstalled_at timestamp.
5. Delete/revoke/disable access tokens.
6. Stop background jobs.
7. Disable webhooks/jobs for that store/app.
8. Retain app data temporarily if allowed.
9. Log audit event: uninstall.
```

Do not hard-delete everything immediately unless required.

Recommended install statuses:

```txt
active
uninstalled
pending_redaction
redacted
suspended
```

### Reinstall

```txt
1. Verify install callback.
2. Find existing store by platform + store_hash.
3. Find previous install by store_id + app_id.
4. Reactivate previous install if found.
5. Update access token.
6. Clear uninstalled_at.
7. Set status = active.
8. Reconnect retained app-specific settings if allowed.
9. Recheck subscription/billing.
10. Log audit event: reinstall.
```

This prevents duplicate store/app records.

---

## 13. Data separation rules

Every app must enforce strict data scoping.

Required scope identifiers:

```txt
platform
store_hash
store_id
app_id
channel_id, where relevant
```

Rules:

- Never trust `store_hash` from frontend alone.
- Always verify BigCommerce signed payloads or server-side session state.
- Every app query must include `store_id` or verified platform/store context.
- Every cross-app query must go through Platform API.
- Apps should not directly query the shared Platform DB.
- Apps should not directly access another app’s database.
- App-specific data must stay in the app-specific database.
- Shared DB should store only safe cross-app metadata.

Safe cross-app metadata:

```txt
installed app slugs
plan tier
subscription status
trial status
promotion eligibility
channel count
last opened timestamp
```

Do not expose private app data across apps unless the merchant explicitly expects that behavior.

---

## 14. Security architecture

### Main risks

| Risk                             | Prevention                                                       |
| -------------------------------- | ---------------------------------------------------------------- |
| Store A sees Store B’s data      | Scope every query by verified store context                      |
| App A reads App B’s private data | Keep app DBs separate; use Platform API for shared metadata only |
| Reinstall duplicates records     | Unique constraints and upsert lifecycle                          |
| Uninstall deletes too much       | Soft-delete first; staged deletion/redaction                     |
| Channel data mixes together      | Use `channel_id` for all channel-specific records                |
| Token leakage                    | Encrypt tokens at rest                                           |
| Callback spoofing                | Verify BigCommerce signatures/JWTs/HMACs                         |
| Public API leaks private data    | Strict public serializers and allowlisted fields                 |
| Shared DB overexposure           | Platform API is the only gateway                                 |

### Token storage

Store BigCommerce access tokens encrypted:

```txt
access_token_encrypted
token_last_rotated_at
scopes
```

Never expose tokens to frontend code.

### API auth layers

```txt
Public API
- safe GET endpoints
- optional rate limits
- no private store data

App API
- app-authenticated
- verified platform/store/app context

Internal API
- internal service token
- used for billing, admin, jobs

Webhook/API callbacks
- verify platform signatures
- reject unsigned or invalid requests
```

### Audit events

Log important events:

```txt
install
load
uninstall
reinstall
token_update
billing_change
subscription_change
trial_started
promo_served
admin_impersonation
data_export
data_redaction
```

---

## 15. Billing architecture

Billing should be shared and centralized through:

```txt
apps/platform-api
packages/billing
packages/bigcommerce-billing
Shared Platform DB
```

Do not duplicate billing logic in each app.

Billing responsibilities:

- Plans
- Subscriptions
- Trial state
- Billing provider IDs
- Subscription status
- Feature access by plan
- Cross-app customer context
- Upgrade/downgrade flows
- Billing webhooks
- Usage summaries if needed

Apps should ask Platform API:

```txt
GET /app/subscription
GET /app/context
GET /app/feature-access
```

Apps should not implement independent billing systems unless unavoidable.

---

## 16. Promotions, banners, and cross-app targeting

Targeted promos and banners should use Platform API because they depend on store/app/subscription context.

Example:

```txt
Store has Widget Provider installed.
Store does not have Store Locator installed.
Store is on free plan.
```

Platform API can return:

```txt
Show Store Locator promo in Widget Provider dashboard.
```

Rules:

- CMS owns promo/banner content and copy.
- Platform API owns eligibility logic when targeting depends on store/app/subscription data.
- App backends combine CMS app-content with Platform API `eligibleCampaignKeys`; browser code calls
  only the app backend and receives renderable banners/promotions.
- CMS entries without `campaignKey` are public app content and may render when Platform API is
  unavailable.
- CMS entries with `campaignKey` are targeted app content and are hidden unless
  `eligibilityKnown=true` and the key is returned by Platform API.
- Targeted app banners are hidden when Platform API eligibility is unavailable; do not infer
  "missing app" from Platform API failure.
- Do not leak private app-specific data into another app’s dashboard.

---

## 17. Shared package architecture

### `@arcane/ui`

Shared design system:

- Buttons
- Cards
- Inputs
- Tables
- Empty states
- Alerts
- Badges
- Modals
- Form fields
- Layout primitives

Used by:

- Website
- CMS where appropriate
- Embedded apps
- Internal tools

### `@arcane/app-shell`

Shared embedded app shell:

- App frame layout
- Sidebar/topbar
- Page headers
- Merchant context display
- Billing/plan badge
- Support/help links
- Promo/banner slots
- Empty states
- Loading/error states

### `@arcane/content-client`

Typed SDK for the Payload CMS REST API. See `knowledge/packages/content-client.md` for full API shape.

```ts
import { createContentClient } from "@arcane/content-client";

const cms = createContentClient({ baseUrl: process.env.NEXT_PUBLIC_CMS_URL! });

const posts = await cms.posts.find({ limit: 10 });
const page = await cms.pages.findBySlug("about");
const docs = await cms.docs.find({ category: "getting-started" });
```

Supports pagination, `depth`, typed errors, and `fetchOptions` passthrough for Next.js cache control.

### `@arcane/platform-client`

Client for Platform API:

```txt
getStoreContext()
getSubscription()
getEligiblePromotions()
getBanners()
recordUsage()
startTrial()
```

Apps should use this instead of directly calling Platform API with handwritten fetch logic.

### `@arcane/bigcommerce-auth`

Shared BigCommerce auth helpers:

- Install callback validation
- Load callback validation
- Uninstall callback validation
- Store hash extraction
- Context parsing
- Token exchange helpers
- Signed payload helpers

### `@arcane/bigcommerce-billing`

Shared BigCommerce billing helpers:

- Create subscription
- Check subscription
- Cancel subscription
- Plan mapping
- Trial helpers
- Billing callback/webhook helpers

### `@arcane/types`

Shared types:

- Store
- App
- Install
- Subscription
- Plan
- Promo
- Banner
- Channel
- App context
- API responses

### `@arcane/validators`

Shared Zod schemas for:

- Store context
- App context
- Install payloads
- Trial signup
- Waitlist signup
- Promo responses
- Billing payloads

---

## 18. Hosting strategy by app type

### Cloudflare-hosted app candidate

Use Cloudflare when the app is:

- Simple
- Admin/backend-only
- Low write volume
- Mostly configuration-driven
- Read-heavy
- Does not need heavy background jobs
- Does not require complex relational queries
- Can use D1/KV/R2 comfortably

Example:

```txt
Widgets App
```

Recommended Cloudflare stack:

```txt
Cloudflare Pages / Workers
Cloudflare D1
Cloudflare R2
Cloudflare Cache
Platform API for shared billing/install/subscription data
```

### Railway-hosted app candidate

Use Railway when the app requires:

- Heavy backend logic
- Complex relational data
- Background jobs
- Large sync processes
- Rich debugging/logs
- Postgres
- Long-running server processes

Examples:

```txt
Shipping Rates App
Inventory Sync App
Complex Store Locator with analytics/search logs
```

Recommended Railway stack:

```txt
Node/Next/Remix/Hono/Fastify
Railway Postgres
Platform API
R2 where media/assets are needed
```

---

## 19. Cloudflare services

Use Cloudflare for:

- DNS
- CDN
- Cache Rules
- Website hosting
- Embedded app hosting
- R2 media/assets
- Hyperdrive for app Postgres access
- Turnstile for forms
- Web Analytics
- Optional KV for short-lived cached app metadata

### R2 buckets

Recommended buckets:

```txt
arcane-payload-media
- CMS uploads
- blog images
- app screenshots
- banner images

arcane-public-assets
- public downloadable files
- docs assets
- app preview images

arcane-backups
- private backups only
```

### App database access

Use Cloudflare Workers + Hyperdrive for embedded app runtime database access. The initial app
database provider is Railway Postgres. Successful or higher-risk apps can migrate app-by-app to
Neon Postgres later.

Use D1 only for lightweight website or utility data that does not require billing state, jobs,
audit history, outbox delivery, restore points, or complex relational workflows.

---

## 20. Railway services

Recommended Railway project/services:

```txt
Arcane & Pillar Railway Project
│
├── cms
│   └── Payload CMS
│
├── platform-api
│   └── Hono + Drizzle
│
├── platform-postgres
│   └── Shared Platform DB
│
├── cms-postgres
│   └── Payload CMS DB
│
└── app-specific Postgres databases initially
    ├── duplicator-postgres
    ├── widgets-postgres
    └── future app Postgres databases
```

Keep Railway lean early:

- Do not add Redis until needed
- Do not add separate workers until needed
- Do not run analytics services early
- Keep logs useful but not noisy
- Store media in R2, not Railway disk
- Use Railway Postgres as the initial app DB provider, not the app runtime host for new embedded
  apps

---

## 21. Caching strategy

Caching is critical for speed and cost reduction.

### Website caching

Cache:

```txt
/
/services
/apps
/apps/*
/blog/*
/docs/*
/guides/*
```

Do not cache:

```txt
/api/contact
/api/newsletter
POST requests
admin/auth routes
```

Recommended cache behavior:

```txt
Marketing pages: 1 hour to 24 hours
Docs: 24 hours
Blog: 1 hour to 24 hours
App landing pages: 1 hour
```

### CMS caching

Cache safe public CMS endpoints:

```txt
/app-content/*
```

Recommended header:

```txt
Cache-Control: public, s-maxage=300, stale-while-revalidate=3600
```

Do not cache:

```txt
/admin/*
/api/users/*
/api/auth/*
POST/PUT/PATCH/DELETE
```

### Platform API caching

Cache safe public GET endpoints only:

```txt
GET /public/apps
GET /public/apps/:appSlug
GET /public/promotions
```

Do not cache:

```txt
/app/context
/app/subscription
/app/eligible-promotions if store-specific/private
/install/*
/billing/*
/internal/*
POST/PUT/PATCH/DELETE
```

If a store-specific endpoint is cached, the cache key must include safe scoping identifiers and must never leak one store’s data to another.

Default rule: do not edge-cache private store-specific responses unless explicitly designed.

### R2 media caching

Versioned assets:

```txt
Cache-Control: public, max-age=31536000, immutable
```

Unversioned assets:

```txt
Cache-Control: public, max-age=3600
```

Use versioned filenames for long-lived assets.

---

## 22. Cost control strategy

### Cloudflare cost controls

- Host website on Cloudflare
- Host embedded BigCommerce apps on Cloudflare Workers
- Cache public pages aggressively
- Use R2 for media instead of Railway disk
- Use Hyperdrive to reach app Postgres from Workers
- Use D1 only for lightweight website or utility data
- Use WebP/AVIF images
- Avoid videos in R2 early unless necessary
- Avoid unnecessary Worker invocations
- Use static generation for docs/blog where possible

### Railway cost controls

- Use Railway for CMS, Platform API, and initial app Postgres databases
- Keep public website off Railway
- Keep new embedded app runtimes off Railway unless a Node-only dependency is explicitly approved
- Cache CMS public content through Cloudflare
- Cache Platform public GET endpoints where safe
- Use one shared Platform DB initially
- Avoid Redis until needed
- Avoid background workers until needed
- Avoid noisy debug logs in production
- Store media/assets in R2

---

## 23. MDX docs system

MDX content lives in:

```txt
content/docs
content/guides
content/changelog
```

Use MDX for:

- Technical docs
- BigCommerce guides
- API guides
- Implementation notes
- Versioned documentation
- Developer references

Avoid runtime filesystem reads in Cloudflare-hosted website routes. Prefer build-time content indexes.

Recommended docs:

```txt
content/docs/bigcommerce/auth.mdx
content/docs/bigcommerce/billing.mdx
content/docs/bigcommerce/widgets.mdx
content/docs/bigcommerce/app-lifecycle.mdx
content/docs/platform-api/overview.mdx
content/docs/deployment/cloudflare.mdx
content/docs/deployment/railway.mdx
```

---

## 24. App separation strategy

The monorepo should be designed so apps can be separated later.

To make separation easy:

- Each app has its own `package.json`
- Each app has its own environment variables
- Each app has its own deployment config
- Each app has its own database/migrations where applicable
- Each app has its own README
- Shared logic lives only in `packages/*`
- Apps do not import from each other
- App-specific data stays out of the shared Platform DB

Separation difficulty:

| Design                                         | Difficulty later |
| ---------------------------------------------- | ---------------- |
| Shared packages only                           | Easy             |
| Some mixed shared app code                     | Medium           |
| Apps importing each other / shared app DB mess | Hard             |

Split only when needed:

- Separate team per app
- App becomes large
- CI becomes slow
- Security isolation is needed
- App is sold/spun out
- Independent release cycles become painful

---

## 25. Environment variable strategy

Each app manages its own env vars.

Do not use one giant shared `.env` for everything.

### Website

```txt
NEXT_PUBLIC_SITE_URL
NEXT_PUBLIC_CMS_URL
NEXT_PUBLIC_PLATFORM_API_URL
CMS_API_TOKEN
PLATFORM_PUBLIC_API_TOKEN
```

### CMS

```txt
DATABASE_URL
PAYLOAD_SECRET
NEXT_PUBLIC_SERVER_URL
CMS_API_TOKEN
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET
R2_ENDPOINT
R2_PUBLIC_URL
```

### Platform API

```txt
DATABASE_URL
PLATFORM_API_SECRET
INTERNAL_SERVICE_TOKEN
BIGCOMMERCE_CLIENT_ID
BIGCOMMERCE_CLIENT_SECRET
TOKEN_ENCRYPTION_KEY
CORS_ALLOWED_ORIGINS
```

### BigCommerce app

```txt
APP_SLUG
APP_URL
PLATFORM_API_URL
PLATFORM_API_TOKEN
BIGCOMMERCE_CLIENT_ID
BIGCOMMERCE_CLIENT_SECRET
HYPERDRIVE binding vars
DATABASE_URL or DIRECT_DATABASE_URL for migrations/admin scripts only
R2 bucket binding vars
DATABASE_PROVIDER=railway|neon
DATABASE_RUNTIME=hyperdrive
OBJECT_STORAGE_PROVIDER=r2
```

---

## 26. Root scripts

Recommended root scripts:

```json
{
  "scripts": {
    "dev:website": "pnpm --filter website dev",
    "dev:cms": "pnpm --filter cms dev",
    "dev:platform-api": "pnpm --filter @arcane/platform-api dev",
    "build": "pnpm -r build",
    "build:website": "pnpm --filter website build",
    "build:cms": "pnpm --filter cms build",
    "build:platform-api": "pnpm --filter @arcane/platform-api build",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "deploy:website": "pnpm --filter website deploy",
    "deploy:cms": "pnpm --filter cms deploy",
    "deploy:platform-api": "pnpm --filter @arcane/platform-api deploy"
  }
}
```

---

## 27. Development rules for AI/codegen tools

All AI/codegen tools working in this repository must follow these rules:

1. Focus on **BigCommerce apps only**.
2. Keep apps independently deployable.
3. Put reusable code in `packages/*`.
4. Do not duplicate BigCommerce auth or billing logic inside each app.
5. Use `packages/bigcommerce-auth` for auth helpers.
6. Use `packages/bigcommerce-billing` and Platform API for billing/subscription logic.
7. Use `packages/ui` and `packages/app-shell` for consistent design/layout.
8. Use `packages/platform-client` to talk to Platform API.
9. Use `packages/content-client` to talk to CMS public content endpoints.
10. Do not let apps directly query the shared Platform DB.
11. Do not let apps import from other apps.
12. Use app-specific DBs for app-specific data.
13. Scope all store data by verified `platform + store_hash + app_id + channel_id` where relevant.
14. Avoid storefront runtime dependency on app infrastructure unless explicitly required.
15. Prefer Cloudflare Workers + Hyperdrive + Postgres for embedded BigCommerce app runtimes.
16. Add caching headers to safe public GET routes.
17. Never cache private store-specific responses unless a safe cache key is explicitly implemented.
18. Encrypt platform access tokens.
19. Verify all BigCommerce callbacks/signatures.
20. Add audit logs for sensitive lifecycle and billing events.

---

## 28. Recommended first build order

```txt
1. Create pnpm monorepo
2. Create shared packages: ui, types, content-client, platform-client
3. Create website app on Cloudflare
4. Create Payload CMS app on Railway
5. Create Platform API on Railway using Hono + Drizzle
6. Create shared Platform DB on Railway Postgres
7. Add BigCommerce app lifecycle models to Platform DB
8. Add CMS app-content endpoint
9. Add Platform API public/app/internal route groups
10. Add R2 media storage
11. Add Cloudflare caching rules
12. Build Duplicator/Widget Provider as first Cloudflare Workers + Hyperdrive + Railway Postgres
    BigCommerce app
13. Add reusable BigCommerce auth package
14. Add reusable billing package
15. Add app-shell shared layout
16. Add targeted promo/banner logic
17. Add day-one readiness templates and validation for QA, support, legal/privacy, security
    questionnaire, Marketplace reviewer package, release management, disaster recovery, and
    enterprise posture
18. Add deployment runbook
```

---

## 29. Final architecture rule

Use this decision rule:

```txt
Read-heavy public website/content → Cloudflare
CMS/admin content management → Railway + Payload + Postgres
Shared billing/install/subscription logic → Railway Platform API + Postgres
Embedded BigCommerce admin apps → Cloudflare Workers + Hyperdrive + Railway Postgres + R2
Successful/high-risk app DBs later → Neon Postgres, app-by-app
Media/assets/backups → Cloudflare R2
Reusable app foundations → packages/*
```

The shared Platform API and shared packages are the foundation that allow multiple BigCommerce apps to launch quickly while keeping billing, installs, subscriptions, promos, banners, auth, and design consistent across the Arcane & Pillar ecosystem.
