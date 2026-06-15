# Canvas V2 Overview

Canvas V2 is a clean-slate BigCommerce embedded app. It does not modify or migrate data from
`apps/canvas`.

## Architecture

- `apps/canvas-v2` owns BigCommerce app shell behavior: embedded launch, channels, target browsing,
  publish orchestration, billing, settings, media, and persistence.
- `packages/canvas-editor` owns GrapesJS React integration, the editor layout contract, plugin
  registry, markers, quotas, quality analysis, and animation definitions.
- The development app slug is `canvas-v2`.

## Target Model

The editor is target-agnostic. A `CanvasProject` is keyed by:

```txt
storeHash + channelId + targetKind + targetRef
```

Supported target kinds:

- `content_page`
- `product`
- `category`
- `blog_post`
- `widget`

Content pages and widgets are channel-scoped. Product, category, and blog post fields are treated
as storewide unless a BigCommerce adapter can prove a channel-specific field exists.

The target browser uses a Duplicator/Widgets-style embedded app shell: persistent header, channel
selector, nav row, quota strip, entity count filters, refresh/retry states, and grouped
BigCommerce target tables. Storewide fields are labeled before the merchant opens the editor.
Rows are enriched with Canvas project state, so saved drafts show as `draft`, published projects
show as `published`, and unmanaged BigCommerce entities remain `unmanaged`.

## Storage And Media

Project JSON, drafts, custom blocks, settings, and media indexes go through the Canvas object
storage boundary. Local development and tests use memory storage; production can opt into
Cloudflare R2 with:

- `CANVAS_V2_STORAGE_ADAPTER=r2`
- `R2_BUCKET`
- `R2_ENDPOINT`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_REGION` defaults to `auto`
- `R2_PUBLIC_URL` enables public media URLs after upload completion

Media uploads use short-lived signed `PUT` URLs when R2 is enabled. The dev adapter keeps
`/api/media/dev-upload/*` and `/api/media/dev-object/*` for local smoke tests.
The Media rail also includes Canvas-owned browser-native edit actions for ready JPEG, PNG, and
WebP assets. `1200w` creates a constrained copy, and `Square` creates a centered square crop; both
outputs are uploaded as new media assets through the same presign/complete pipeline so published
pages never depend on data URLs or Arcane runtime transforms. Ready media cards expose HTML5 drag
payloads for GrapesJS drops, and the rail closes after an insert/replace action so image selection
behaves like a picker rather than a persistent modal.

## Reusable Blocks

Saved blocks are copy-on-insert snippets. A merchant can save the current GrapesJS selection,
insert it into another target from the My Blocks rail panel, and delete the saved block from the
library. Once inserted, the block is ordinary target content; changing or deleting the saved block
does not update pages, products, categories, blog posts, or widgets where it was already used.

True global sections are deferred unless they can be hosted and updated by BigCommerce itself.
BigCommerce widgets can provide globally managed storefront resources for widget regions, but
arbitrary content-page/product/category/blog body fields do not provide a native include mechanism.
Canvas V2 should not make live storefronts depend on Arcane & Pillar servers just to render a
global section.

## Brand Fonts

Canvas V2 does not host merchant font files in the app or R2. Merchants can add brand font family
names and HTTPS stylesheet URLs in Settings, including Google Fonts CSS links or CSS files hosted
on their own infrastructure. The editor injects those stylesheet links into the GrapesJS iframe and
adds the configured families to the typography/font picker. Publish emits the same stylesheet links
inside the marker-wrapped output so BigCommerce storefront pages load the fonts directly from the
merchant-provided source.

## BigCommerce Live Mode

Local development defaults to fixture channels and targets. Set
`CANVAS_V2_TARGET_ADAPTER=bigcommerce` to force authenticated BigCommerce channel/target adapters.
In that mode API routes resolve the signed embedded session cookie/JWT and will not fall back to
fixture content when a store token is missing.

`GET /api/live-readiness` returns a non-secret readiness report for the Railway service. It must
return `readyForBigCommerceSmoke: true` before a meaningful live BigCommerce smoke test. Required
live smoke configuration:

- `CANVAS_V2_TARGET_ADAPTER=bigcommerce`
- `CLIENT_ID`
- `CLIENT_SECRET`
- `AUTH_CALLBACK` with an HTTPS origin
- `JWT_KEY` with at least 32 characters
- `TOKEN_ENCRYPTION_KEY` as a base64-encoded 32-byte key
- `DATABASE_URL`
- `CANVAS_V2_STORAGE_ADAPTER=r2`
- all required `R2_*` credentials

Memory storage is acceptable for local fixture tests only. In BigCommerce mode, R2 is required so
drafts, revisions, custom blocks, and editor project JSON survive server reloads and deploys.
The same readiness report is displayed in the app shell Settings panel, and the target browser
shows a compact warning when the current runtime is not ready for full BigCommerce smoke testing.
Run `pnpm live-readiness:canvas-v2` from the workspace root to print the same non-secret readiness
checks from `apps/canvas-v2/.env` without requiring a running app server.

## Billing

The billing catalog mirrors the five-tier quota plan: Free, Starter, Growth, Pro, and Agency.
`/api/billing/catalog` returns visible plans and the current store plan, and
`/api/billing/checkout` starts a BigCommerce Unified Billing checkout when partner billing env vars
are configured. Without those env vars, the route returns a dev checkout marker and the app shell
uses `/api/billing/dev-activate` to exercise quota changes locally.

`/api/billing/webhook` reconciles subscription payloads back into app-local plan state. It accepts
server-to-server requests without browser origin headers and can be protected with
`BC_BILLING_WEBHOOK_SECRET` via the `x-arcane-webhook-secret` header.

## Editor Layout

The first implementation keeps the current Canvas layout direction:

- top toolbar with preview, reload, save block, quality score, theme controls, and Save & Publish
- grouped toolbar controls for history, device preview, theme preview, target actions, and a compact
  quality badge
- command palette modal for high-frequency editor actions, grouped by purpose with descriptions and
  shortcuts where applicable
- quality badge popover with latest publish grade, errors, warnings, and current output issue
  messages from the editor analyzer
- narrow-width editor fallback that starts with the left drawer collapsed, hides the right inspector,
  keeps the canvas visible, compacts toolbar labels to icons, and lets the left rail drawer open over
  the canvas without changing editor data flow
- visible editor notices for draft, publish, reload, media, and settings outcomes
- a Back control that returns from the editor to the target browser without coupling app-shell state
  to editor internals
- left icon rail with collapsible panels; GrapesJS Blocks are mounted into this rail with
  Canvas-owned styling, while Layers use a Canvas React tree that selects components directly from
  the GrapesJS component model and exposes move up/down, duplicate, hide/show, and delete actions
- media rail context that switches between insert and replace behavior when an image component is
  selected
- center GrapesJS canvas
- right inspector with Canvas quick style controls, native advanced styles, traits/properties, and
  selection actions; built-in GrapesJS side panels are hidden so there is only one right sidebar

Animations are represented as Canvas-owned data attributes and CSS variables so they can be edited
through the right inspector's Animation tab and published as deterministic CSS. The right inspector
now uses tabs for Styles, Properties, and Animation, includes a selected-component summary with a
stable selection badge, and keeps replace-image, reusable save, duplicate, and delete actions tied
to the current GrapesJS selection. Shared left-rail empty states render as compact state cards so
My Blocks, History, Media, and Target Settings panels stay visually consistent when no records are
available. Media, My Blocks, and History also own per-panel loading/error states with retry actions
so a failed rail fetch does not collapse into a generic app-shell notice.

The Properties tab also owns cross-component metadata that should not depend on plugin-specific
traits: common HTML attributes, element classes, accessibility labels, catalog binding hints, and
responsive visibility flags. Product, category, blog post, and brand binding options are populated from
BigCommerce selector routes; brands are selector-only records and are not publish targets. Binding
options include storefront URLs when BigCommerce exposes them, and applying a binding updates useful
component output immediately: link `href`, image `alt`, or text-like component content.
Responsive visibility stores `data-ap-hide-desktop`,
`data-ap-hide-tablet`, and `data-ap-hide-mobile` attributes; publish prepends the matching CSS only
when those attributes are present.

The Styles tab now leads with Canvas-owned quick controls for typography, layout, per-side margin
and padding, flex alignment, per-side border width/style/color, and appearance while still mounting
GrapesJS Style Manager as the advanced section. Quick style groups are collapsible and show active
value counts; high-frequency choices such as display, text alignment, and flex alignment use
segmented button controls. This keeps common editing ergonomic without losing plugin-specific style
properties or GrapesJS serialization. Quick styles write to the selected class rule through
GrapesJS CSS Composer, and Tablet/Mobile overrides write class-based media-query rules instead of
element attributes. Components without classes prompt the merchant to add a class first, so new
Canvas quick styles are reusable and are not stored as element-only styles. The prompt can create
a normalized class from the current element id/tag in one click. Native GrapesJS
advanced style and trait controls are styled as dense inspector fields so plugin-specific controls
remain usable beside the Canvas-owned controls.
When nothing is selected, the Styles tab shows only selection guidance rather than device-scope or
advanced controls that cannot act on a component.

The Target Settings rail panel exposes page title, meta title, meta description, preview path,
visibility, and search visibility fields beside channel/scope/status context. Supported metadata
fields save through the target adapter; unsupported fields are disabled for that target kind.
Publish content writes remain limited to the target body/description/widget output fields. The History rail
loads a selected revision through the existing revision detail endpoint and renders a sandboxed
iframe preview before the merchant explicitly applies that revision as the current draft.

The editor package keeps the `CanvasEditorShell` API as the compatibility adapter boundary. Browser
smoke testing showed `@grapesjs/react@2.0.0` can hang while mounting against `grapesjs@0.23.1`, so
the current adapter initializes GrapesJS directly with `grapesjs.init` while preserving the same app
shell API. GrapesJS CSS is bundled locally rather than loaded from `unpkg`.

The plugin registry has unit coverage for the requested plugin IDs, compatibility-gating behavior,
and per-plugin import smoke reports. Optional third-party plugins stay registered for smoke
coverage, but they do not boot by default. The broad browser flag
`localStorage.setItem('canvas:v2:enable-optional-plugins', 'true')` only enables browser-certified
plugins. Targeted certification can enable a comma-separated or JSON-array allowlist with
`localStorage.setItem('canvas:v2:optional-plugin-ids', 'grapesjs-blocks-basic')`, but plugins with
explicit blocked decisions remain disabled unless `canvas:v2:allow-blocked-plugins` is set for
diagnostics. This keeps the core editor stable while each requested extension is certified against
`grapesjs@0.23.1`.
`grapesjs-blocks-basic` is now part of the default boot path, and Canvas also registers baseline
Canvas-owned blocks so the left Blocks panel is never empty.

## Smoke Tests

Run `pnpm test:canvas-v2:smoke` from the workspace root to exercise the local Hono flow across
channel discovery, target loading, draft save, publish, reload, block save, media upload, billing
checkout, and webhook sync.

Run `pnpm test:canvas-v2:plugins` from the workspace root to exercise the editor plugin registry,
including targeted optional-plugin import smoke coverage. This does not replace browser
certification because some plugins only fail after they mutate a live GrapesJS editor.

Run `pnpm test:canvas-v2:e2e` for the Playwright app-shell smoke test. It builds the Hono server,
starts it on `127.0.0.1:3150`, and validates target picker, billing, settings, core GrapesJS
editor initialization, draft save, publish, reload, revision history, and returning to the target
browser in Chromium. The return-to-picker flow verifies the published target status in the
BigCommerce content table. It also covers the local media pipeline: presign, dev upload, completion,
editor insertion, and delete. Editor UI polish coverage includes mobile canvas usability, bounded
desktop/tablet/mobile editor chrome, and screenshot attachments for visual review. Widget target
publishing is covered through the fixture widget template/configuration/placement mapping response.
The targeted optional-plugin browser certification currently covers:

- `grapesjs-plugin-forms`
- `grapesjs-component-countdown`
- `grapesjs-blocks-flexbox`
- `grapesjs-tabs`
- `grapesjs-tooltip`
- `grapesjs-custom-code`
- `grapesjs-touch`
- `grapesjs-typed`
- `grapesjs-float`
- `grapesjs-style-gradient`
- `grapesjs-style-filter`
- `grapesjs-style-bg`

Current blocked compatibility decisions:

- `grapesjs-lory-slider`: imports successfully, but the bundle self-registers through the deprecated
  `grapesjs.plugins.add` path and stalls Canvas V2 browser initialization against
  `grapesjs@0.23.1`. Canvas now provides a first-party Slider block using CSS scroll snap and
  publish-time Canvas block CSS, so Lory remains blocked unless deeper compatibility work is needed.
- `grapesjs-plugin-ckeditor`: imports successfully, but injects CKEditor 4 from
  `cdn.ckeditor.com` by default. Canvas now uses a first-party GrapesJS RTE adapter with curated
  formatting actions and safe plain-text paste handling, so CKEditor remains blocked unless a
  self-hosted advanced editor is explicitly needed later.
- `grapesjs-tui-image-editor`: imports successfully, but injects Toast UI scripts/styles from
  `uicdn.toast.com` and defaults edited assets to data URLs unless upload is fully integrated.
  Canvas now provides first-party `1200w` and `Square` edit actions that route output through the
  media/R2 upload pipeline, so TUI remains blocked unless a full advanced image editor is needed.

Run `pnpm test:canvas-v2:e2e:live` for a read-only browser smoke against an already-running
BigCommerce-mode app. Required env:

- `CANVAS_V2_LIVE_BASE_URL`, for example `http://127.0.0.1:3050` or the Cloudflare tunnel URL
- `CANVAS_V2_TEST_SESSION_COOKIE`, a valid `bc_app_session` cookie value for the test store
- `CANVAS_V2_LIVE_TARGET_NAME`, optional; defaults to `test01`
- `CANVAS_V2_LIVE_EXPECT_STATUS`, optional; defaults to `published`

The live browser smoke checks readiness diagnostics, real target browsing, the configured target
row/status, and opening the GrapesJS editor shell. It intentionally does not publish; use targeted
API smoke or manual editor testing for write verification.
