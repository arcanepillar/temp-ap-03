# App Summary: Canvas V2

- App name: `canvas-v2`
- Package name: `@arcane/canvas-v2`
- Location: `apps/canvas-v2/`
- Editor package: `@arcane/canvas-editor`
- Status: clean-slate scaffold

Canvas V2 is a new BigCommerce embedded app, separate from the existing `apps/canvas`. The old app
is reference-only and should not be modified for Canvas V2 work unless explicitly requested.

The app uses the Hono + Vite embedded app stack. `packages/canvas-editor` owns the GrapesJS React
editor contracts, plugin registry, marker helpers, quota helpers, quality scoring, and animation
definitions. `apps/canvas-v2` owns app shell behavior, target routes, billing, BigCommerce adapters,
R2 access, and persistence.

Supported target kinds are `content_page`, `product`, `category`, `blog_post`, and `widget`.
Plan limits apply per channel and target type; editor access itself is not gated.

The target browser follows the Duplicator/Widgets shell direction: persistent header, nav row,
channel selector, quota strip, grouped BigCommerce entity table, count filters, refresh/retry
states, explicit storewide-field badges before editor entry, and Canvas-managed row status
enrichment for draft, published, and unmanaged targets.

The editor toolbar groups history, device preview, theme preview, target actions, a command palette
entry, and a compact quality badge. Theme preview buttons update the same app theme state used by
the shell so the toolbar state and visible editor theme do not drift. The command palette is a
grouped UI surface over existing editor/app callbacks with command descriptions and shortcuts where
applicable, and the quality badge expands to show the latest
publish grade, error/warning counts, and current output issue messages from the editor analyzer.
On narrow editor viewports, the left drawer starts collapsed, the right inspector is hidden, toolbar
labels collapse to icons, and the drawer opens over the canvas so the canvas remains usable.

BigCommerce live mode is explicit. `CANVAS_V2_TARGET_ADAPTER=bigcommerce` makes API routes resolve
the real embedded session cookie/JWT and fail if an authenticated store token is unavailable,
instead of falling back to fixture channels or targets. `/api/live-readiness` reports non-secret
configuration checks and must show `readyForBigCommerceSmoke: true` before live BC smoke testing.
Live mode requires `CANVAS_V2_STORAGE_ADAPTER=r2`; memory storage is only for fixture tests because
published project JSON disappears across server reloads. The readiness report is exposed in the
Settings panel, and the target browser shows a compact warning when checks are failing.
`pnpm live-readiness:canvas-v2` prints the same non-secret readiness checks from
`apps/canvas-v2/.env` without requiring a running app server.

Object storage is adapter-backed. Memory storage is the local/test default; production R2 is enabled
with `CANVAS_V2_STORAGE_ADAPTER=r2` plus the standard `R2_*` env vars. Media upload intents return
R2 signed `PUT` URLs in production and dev upload URLs locally.
The Media rail includes first-party browser-native edits for ready JPEG, PNG, and WebP assets:
`1200w` creates a constrained copy, and `Square` creates a centered square crop. Edited output is
uploaded as a new media asset through the same presign/complete flow, keeping live pages free of
data URLs and Arcane runtime image transforms. Ready media cards expose HTML5 drag payloads for
GrapesJS drops, and insert/replace closes the rail after the selected asset is applied.

Saved blocks are copy-on-insert reusable snippets, not global live sections. They can be saved,
inserted, and deleted from the My Blocks rail panel. True global sections remain deferred unless
the live resource can be hosted/updated by BigCommerce, such as through widget
template/configuration/placement resources; arbitrary body fields should not depend on Arcane &
Pillar storefront runtime calls.

Brand fonts are merchant-provided links, not Canvas-hosted assets. Settings stores font family names
and HTTPS stylesheet URLs, such as Google Fonts CSS links or merchant-hosted CSS. The editor injects
those links into the GrapesJS iframe and publish emits them in the marker output so storefronts load
fonts directly from the provided source.

Billing has a Canvas-owned five-tier catalog and Hono routes for catalog, checkout, return, and
dev activation. Real Unified Billing checkout requires partner account env vars; the dev path only
updates app-local plan state for quota testing.

Billing webhook reconciliation is server-side at `/api/billing/webhook`. The route is exempt from
browser-origin CSRF because BigCommerce callbacks are server-to-server; configure
`BC_BILLING_WEBHOOK_SECRET` to require `x-arcane-webhook-secret`.

The editor plugin registry is covered by unit tests for requested plugin IDs and failure isolation.
Optional third-party plugins remain registered but are compatibility-gated. The broad browser
`canvas:v2:enable-optional-plugins` flag only enables browser-certified plugins, and targeted
`canvas:v2:optional-plugin-ids` allowlists still respect blocked compatibility decisions unless
`canvas:v2:allow-blocked-plugins` is set for diagnostics. Keep full browser initialization for each
optional plugin on the pre-launch smoke checklist before enabling them by default.
`grapesjs-blocks-basic` is default-enabled, and Canvas-owned baseline blocks keep the left Blocks
panel populated even if third-party block registration changes. The native GrapesJS Blocks manager
is mounted inside the left rail and restyled with Canvas category/card treatments, while Layers use
a Canvas React tree over the GrapesJS component model so component selection does not depend on
stock GrapesJS side-panel chrome. Layer rows expose move up/down, duplicate, hide/show, and delete
actions; the root wrapper is protected from destructive actions.

The editor right inspector uses tabbed Styles, Properties, and Animation panels. The Styles tab
starts with Canvas-owned quick controls for typography, layout, per-side margin/padding, flex
alignment, per-side border width/style/color, and appearance, then mounts GrapesJS Style Manager as
the advanced section so plugin-specific properties remain
available. Quick style groups are collapsible to keep the inspector dense without hiding advanced
capability, show active value counts, and use segmented button controls for high-frequency choices
such as display, text alignment, and flex alignment. The Properties tab exposes class management,
and quick styles target the selected class rule. Tablet and Mobile quick styles write GrapesJS CSS
Composer media rules for the selected class rather than encoded element metadata; components
without a class prompt the merchant to add one before Canvas quick styles can be authored, with a
one-click class generator based on the selected element id/tag. Native
GrapesJS advanced style and trait controls are styled as dense
inspector fields so plugin-provided controls stay usable. With no selected component, the Styles
tab hides device-scope and advanced controls and shows only selection guidance.
Traits still render through GrapesJS managers, while the Animation panel is Canvas-owned
and writes `data-ap-animation`, `data-ap-animation-trigger`, and `--ap-anim-*` style variables
directly to the selected component. The inspector action strip can open the Media rail for selected image
replacement, save the current selection as a reusable block through the existing custom-block route,
duplicate the selection, or delete it. The selected-component summary uses a stable icon chip and
selection badge, and shared left-rail empty states use compact state cards for visual consistency.
Media, My Blocks, and History rail panels have independent loading/error states and retry actions
for their own data fetches. History selection loads an isolated iframe preview from the revision
detail endpoint first, then applies the chosen revision only after the merchant clicks Apply
Version.
The Media rail receives selection context from the editor, so image selections switch media actions
from insertion to replacement and update the selected component's `src`/`alt` attributes directly.
The Media rail has explicit insert/replace context, a stable upload action, and compact asset cards
with status pills, metadata, icon-led insert/edit/delete actions, and a local upload busy state.
This is UI polish only; upload, R2, and publish behavior stay behind the same existing media routes.
The Properties tab also writes Canvas-owned metadata for common attributes, accessibility labels,
classes, catalog binding hints, and responsive visibility. Product/category/blog post bindings are
populated from BigCommerce targets, and brand bindings are populated from `/v3/catalog/brands`;
brands remain selector-only records, not publish targets. Binding options carry storefront URLs
when available, and applying a binding updates the selected component's useful output immediately:
link `href`, image `alt`, or text-like content, while keeping `data-ap-binding-*` metadata for
future dynamic binding work. Responsive visibility uses `data-ap-hide-desktop`, `data-ap-hide-tablet`, and
`data-ap-hide-mobile`; publish emits the matching CSS only when those attributes are present.

The Target Settings rail shows BigCommerce metadata fields such as page title, meta title, meta
description, preview path, visibility, and search visibility with channel/scope/status context.
Supported fields save through the target adapter, while unsupported fields are disabled for the
current target kind. Publish routes still update only body/description/widget output fields.

`pnpm test:canvas-v2:plugins` runs the targeted plugin registry smoke. It imports each registered
plugin independently and reports optional failures as compatibility data instead of blocking the
core editor boot path.

`pnpm test:canvas-v2:smoke` runs the local Hono embedded-flow smoke test. It covers the app shell
API contract but not a real browser iframe or GrapesJS canvas render.

`pnpm test:canvas-v2:e2e:live` runs a read-only browser smoke against an already-running
BigCommerce-mode app using `CANVAS_V2_LIVE_BASE_URL` and `CANVAS_V2_TEST_SESSION_COOKIE`. It checks
readiness diagnostics, real target browsing, a configured target row/status, and editor shell
startup without publishing. `CANVAS_V2_LIVE_TARGET_NAME` defaults to `test01`, and
`CANVAS_V2_LIVE_EXPECT_STATUS` defaults to `published`.

`pnpm test:canvas-v2:e2e` runs the Playwright app-shell smoke test against the built Hono server on
`127.0.0.1:3150`. The editor package currently uses a direct `grapesjs.init` adapter behind the same
`CanvasEditorShell` API because `@grapesjs/react@2.0.0` hung in browser smoke testing with
`grapesjs@0.23.1`. GrapesJS CSS is bundled locally. The browser smoke covers target picker, billing,
settings, BigCommerce content grouping, core GrapesJS editor initialization, left-rail Blocks,
single right inspector, mobile canvas usability, bounded desktop/tablet/mobile editor chrome,
draft save, publish, reload, revision history, and returning to the target browser with published
status visible in the target table. It attaches desktop, tablet, and mobile editor screenshots for
visual QA. It also covers the local media pipeline from presign through dev upload, editor
insertion, and delete. Widget target publishing is covered through fixture
template/configuration/placement mapping verification. The targeted optional-plugin browser
certification covers forms, countdown, flexbox, tabs, tooltip, custom code, touch, typed, float,
style gradient, style filter, and style bg.
Blocked plugin decisions: `grapesjs-lory-slider` imports but stalls live editor initialization via
its deprecated self-registration path, and Canvas now provides a first-party CSS scroll-snap Slider
block instead; `grapesjs-plugin-ckeditor` injects CKEditor 4 from `cdn.ckeditor.com` by default,
and Canvas now uses a first-party GrapesJS RTE adapter with curated actions and safe paste handling;
`grapesjs-tui-image-editor` injects Toast UI CDN assets and defaults toward data URL edits. Canvas
now provides first-party `1200w` and `Square` edit actions routed through the media/R2 pipeline, so
TUI stays blocked unless a full advanced image editor is explicitly needed.
