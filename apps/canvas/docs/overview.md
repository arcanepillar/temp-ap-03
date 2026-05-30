# Canvas — Product Overview

Canvas is an embedded BigCommerce admin app that gives merchants a drag-and-drop visual page editor. They compose pages from pre-built blocks, and Canvas compiles clean HTML/CSS and publishes it directly to the BigCommerce Content Pages API.

## Architecture summary

| Concern | Where it lives |
|---------|---------------|
| Editor state (GrapesJS project JSON) | Cloudflare R2 — presigned URLs only |
| Autosave drafts | Cloudflare R2 — one private mutable draft per page/channel |
| Published HTML | BigCommerce page body |
| Metadata (revision, checksum, r2Key) | Postgres via Prisma |
| Design tokens | StoreSettings `designTokensJson` → `.ap-page` CSS variables |
| Media assets (merchant images, logo) | Cloudflare R2 — public CDN |
| Shared runtime JS (tabs, countdown, accordion) | R2/Cloudflare CDN — one versioned file |

The server (Hono on Railway) handles all API calls, session validation, R2 presign issuance, BigCommerce API calls, and HTML sanitization. No app logic runs on the storefront — published pages are fully static from BigCommerce's perspective.

The client bundle keeps GrapesJS in a dedicated lazy editor chunk. Stable vendor code and icon code
are split separately so the page picker, billing, and settings routes do not load the full editor
surface.

## Dev smoke tests

`pnpm --filter @arcane/canvas smoke:dev` runs authenticated checks against a deployed Canvas URL.
It reads `CANVAS_APP_URL` and `CANVAS_SESSION_COOKIE` from the environment and never logs the cookie.
By default it checks read-only flows: channels, settings, pages, first-page project load, media list,
and store class library. Set `CANVAS_SMOKE_MUTATE=1` to create a hidden BigCommerce content page,
publish a minimal Canvas project through `/api/projects/:pageId`, reload that project, and verify
the page picker metadata.

## Page picker

The page picker lists BigCommerce content pages for the active channel only. Merchants can search by
page name or URL, filter by visible/hidden state, and sort by name, URL, or visibility before
opening a page in the editor. Filtered empty states are shown separately from the true "no content
pages" state so merchants can clear filters without confusing that state with missing BigCommerce
data. Result counts show how many content pages match the current controls.

Rows are enriched with Canvas metadata from `PageProject` when available: current revision, latest
publish quality score, stale catalog-data state, and a "not edited" marker for BigCommerce pages
that have not been published from Canvas yet.

## Plan tiers

| Tier | Price | Pages | Media | Key gates |
|------|-------|-------|-------|-----------|
| **free** | $0 | 1 | None | Basic blocks only · "Built with Canvas" badge |
| **starter** | $19/mo | 5 | 500 MB | Media library · reusable classes · 5 revision snapshots |
| **growth** | $49/mo | 25 | 2 GB | BC product blocks · countdown timer · 10 revisions |
| **pro** | $99/mo | Unlimited | 10 GB | Custom HTML (sanitized) · all blocks · 20 revisions |
| **agency** | $199/mo | Unlimited | 20 GB | Multi-store (V2) · template export (V2) · 20 revisions |

"Unlimited" pages are fair-use capped. Revision retention is enforced per-save (oldest pruned atomically).

## Block library

### Templates (all tiers)
Full-page starter layouts: Landing Page, Product Landing, About Page, FAQ Page, Promo/Sale Page.
Template cards open a choice between replacing the current page and inserting the template
sections at the bottom of the existing page, which avoids accidental page wipes while still
supporting fast blank-page starts. Built-in templates use Canvas design tokens for primary/accent
colors, content width, section spacing, and radius so newly inserted pages inherit store branding.

### General content (all tiers)
Hero · Split Section · Rich Text · Image · Gallery · Video Embed · Button · 2 Columns · 3 Columns · Tabs · Icon Feature Grid · Divider · Map Embed

### Ecommerce (all tiers)
Announcement Bar · Countdown Timer · Trust Badges · Promo Banner · Testimonials · FAQ Accordion

### BC Products (Growth+)
Product Card · Product Grid · Category Tiles · Brand Logo Strip · Product Badges

Product Card, Product Grid, Category Tiles, and Brand Logo Strip expose searchable BigCommerce
picker traits in the editor. The selected IDs are stored in `data-ap-*` attributes; on publish,
the server resolves those IDs with BigCommerce APIs and bakes static catalog data into the page
body. The editor project JSON keeps the editable placeholder structure. The toolbar only shows the
catalog refresh control when the current page contains one of these catalog-backed blocks.

### Advanced (Pro+)
Custom HTML (server-sanitized — `<script>` and `on*` handlers always stripped regardless of tier)

## Interactive block runtime

Blocks that need runtime behaviour (countdown, announcement bar dismissal, tabs, accordion) emit `data-ap-*` attributes only — no inline scripts. A single versioned file (`stores/shared/runtime/ap-editor-v1.js`) hosted on Cloudflare CDN handles all behaviour by reading those attributes. Published pages reference the script once via `<script src="..." defer>`.

## Page body marker

Canvas owns a scoped region of the BC page body:

```html
<!-- ap-editor:start projectId="proj_abc" revision="4" checksum="sha256:..." -->
<style>/* compiled CSS */</style>
<div class="ap-page"><!-- compiled HTML --></div>
<script src="https://cdn.example.com/ap-editor-v1.js" defer></script>
<!-- ap-editor:end -->
```

The checksum covers only the content between the start/end comments. Edits outside the markers (e.g. BC system scripts) never trigger a false conflict warning.

## Conflict detection

On page load the server:
1. Fetches the live BC page body
2. Extracts the managed section
3. Recomputes SHA-256 and compares against the stored checksum
4. Mismatch → returns `{ conflict: true }` → `ConflictBanner` summarizes the externally edited
   section and offers Restore or Overwrite

The conflict banner shows the Canvas revision, checksum prefix, last Canvas publish date when
available, approximate live section size, element count, and risk flags for script/form markup. It
does not import external HTML back into GrapesJS; merchants either restore the last Canvas project
JSON or intentionally overwrite the external edit on the next save.

On save, Canvas re-checks the live marker against the project/revision/checksum that was loaded in
the editor. If the page changed outside Canvas after load, the save is rejected with 409.
Checksum comparison uses the checksum stored in Canvas metadata rather than trusting only the
comment attribute in the BigCommerce page body, because BigCommerce can normalize persisted HTML
after a PUT. After publishing, Canvas retries the BigCommerce page read until the newly written
marker revision is visible before storing the checksum; this avoids treating a stale
read-after-write response as the canonical live page.

Pages without a Canvas marker import their current BigCommerce page body into GrapesJS on first
open instead of starting blank. The first Canvas publish replaces that unmanaged body with a managed
Canvas marker so the page is not duplicated. For pages with existing Canvas metadata but a missing
live marker, Canvas allows this recapture only when the no-marker page body checksum still matches
the body loaded into the editor. Marker-backed pages return live published HTML/CSS as a fallback,
but the editor loads the canonical R2 project JSON first. The load path logs redacted BigCommerce
page metadata, R2 object metadata, presigned R2 fetch status, and GrapesJS state so blank-load
issues can be traced without exposing access tokens.

## Draft autosave

While a page has unpublished editor changes, Canvas writes the current GrapesJS project JSON to a
private R2 draft object every 30 seconds. Drafts are never published to BigCommerce automatically.
On the next editor load, Canvas prompts the merchant to continue the draft, keep the published page,
or discard the draft. Publishing or explicitly discarding the draft deletes the mutable draft object.
The editor also guards accidental data loss: closing the browser tab, returning to the page list, or
loading a draft while unpublished changes exist asks for confirmation before replacing the canvas.
The toolbar separates publish state from draft state with a single status pill: published content is
explicitly labelled as published, while autosave labels are shown as private drafts until the
merchant clicks Save & Publish.

The automatic draft recovery modal is currently disabled while stale draft cleanup and no-marker
recapture behavior are stabilised. Drafts may still autosave and can be deleted by publish/discard
flows, but they no longer interrupt every editor open.

The publish checklist includes a Save draft action that writes the current GrapesJS project JSON to
the private page draft object without publishing to BigCommerce. Newer private drafts load
automatically on the next editor open; the toolbar exposes a discard-draft action when such a draft
exists.

## Revision history

Starter+ plans keep immutable R2 revision snapshots according to the plan retention limit. The
history panel refreshes after each publish and lets merchants load an older revision as unpublished
editor changes after confirmation. Merchants can also inspect a saved revision and insert a single
top-level section from it into the current page, which avoids full-page overwrites when only one old
section is needed. Loading or inserting from a revision never changes the live BigCommerce page until
the merchant saves and publishes again. Full revision restore and conflict restore ask for
confirmation when the current editor has unpublished changes because those actions replace the
current canvas state.

## Reusable classes

Starter+ merchants can create Webflow-style reusable visual classes from the right sidebar.
Canvas generates safe class names with the `ap-c-*` prefix, stores friendly labels in the
GrapesJS project JSON under `canvasClasses`, and lets the merchant target a class in the
GrapesJS StyleManager so future style edits write to the CSS rule rather than the selected
component's inline style. Published stylesheet output is sanitized so class selectors must stay
inside Canvas-owned `ap-*` namespaces.

Classes are project-owned by default. Starter+ merchants can publish an applied class to the
store-level class library, which stores the friendly label and GrapesJS CSS rule JSON in private R2
at `stores/{storeHash}/classes.json`. Other pages can import those store classes from the sidebar;
importing adds both the class metadata and its saved CSS rules to the current project.
The store library can be refreshed, renamed, and pruned from the same panel. Publishing over an
existing store class asks for confirmation; deleting a store class does not remove local copies from
pages that already imported it.

The selected-element class list shows how many elements on the current page use each class. Applied
classes can also be duplicated: Canvas creates a new generated class, retargets the original class's
GrapesJS CSS rules to the new selector, applies the copy to the selected element, and selects that
copy as the active style target so merchants can branch a design without changing every element that
uses the original class.

Normal canvas selection ensures the selected element has a generated `ap-c-*` class before any
StyleManager write. Canvas wraps GrapesJS style writes so component or ID-backed targets are
retargeted to the selected element's Canvas class first; simple old `#id` rules are migrated to
that class. Published CSS also rejects ID selectors, keeping merchant styles class-based.
Merchants can still remove or duplicate applied classes from the panel, and the store library is
lazy-loaded only when opened so the class controls stay compact.

Before save and publish, Canvas normalizes the full GrapesJS project by walking every rendered
component, creating or reusing an `ap-c-*` class, and moving generated `#id` CSS rules or component
style objects onto class selectors. This preserves styling from built-in modules and templates that
entered GrapesJS through inline `style` attributes while still publishing class-only CSS.

## Style presets

Starter+ merchants can apply built-in presets such as Primary Button, Soft Section, Product Card,
Editorial Heading, and Promo Badge. Presets create generated `ap-c-*` classes and select that class
for editing rather than writing inline styles. This keeps preset styling reusable and compatible
with design tokens. Merchants can also save the selected element's current inline styles as a
project-scoped component preset. Saved presets are scoped to the component type, persisted in the
GrapesJS project JSON under `componentStylePresets`, and apply back as generated classes so future
edits remain reusable.

## Publish checklist

Before Save & Publish, Canvas runs a client-side quality checklist against the live GrapesJS
component tree. Blocking errors include empty pages and BC product/category/brand blocks without
selected catalog IDs. Warnings include placeholder copy, placeholder images, missing image alt text,
links with no destination, weak link text, missing accessible labels on icon-only links/buttons,
missing or duplicate H1 headings, skipped heading levels, large embedded data images, and oversized
page output. Checklist items can be clicked to select the related component in the editor; merchants
can publish with warnings after review, but errors must be fixed first.
When the checklist opens, Canvas also shows a sandboxed publish preview using the same compiled
HTML/CSS that will be sent to the save endpoint. Merchants can switch the preview between desktop
and mobile widths before returning to the editor or publishing anyway.

The toolbar Preview button opens the live published BigCommerce storefront page at
`{storefrontUrl}{page.url}`. It does not publish or render the current autosave draft. If the cached
storefront URL is missing, `/api/settings` fetches the store domain from BigCommerce and stores it
before returning settings to the editor. If that lookup fails, Canvas falls back to the canonical
`https://store-{storeHash}.mybigcommerce.com` domain so preview links can still open.

Each publish also records a compact quality/performance score snapshot on the `PageProject`. The
toolbar shows the latest published score, and the publish checklist breaks the score into content,
accessibility, links, catalog, and performance metrics. Static pages omit the shared Canvas runtime
script; it is only included when interactive `data-ap-*` blocks such as countdowns, tabs, accordions,
or announcement bars are present.

The server also runs a narrow publish sanity check before sanitization and BigCommerce writes. It
blocks empty compiled output and BC product/category/brand blocks with missing IDs even if a client
skips the browser checklist.

## Navigator

Canvas uses GrapesJS's native sortable layer tree, with an added selected-layer control strip.
Merchants can rename the selected layer, lock or unlock it, hide or show it, and jump to its parent
without replacing the underlying GrapesJS Layer Manager. The wrapper layer is hidden to keep the
navigator focused on merchant-authored page content.

## Responsive editing

The toolbar switches the GrapesJS canvas between Desktop, Tablet, and Mobile preview widths. The
right sidebar also exposes per-element visibility controls for those same breakpoints. Visibility
choices are stored as Canvas-owned `data-ap-hide-desktop`, `data-ap-hide-tablet`, and
`data-ap-hide-mobile` attributes and compiled with static CSS media queries in both the editor
preview and published BigCommerce page. No storefront runtime JavaScript is required for responsive
visibility.

## Command palette

Canvas exposes a curated Cmd/Ctrl+K command palette for common editor actions: save and publish,
preview, open media, save the selection as a reusable block, undo/redo, switch responsive devices,
duplicate/delete selection, select parent, and open keyboard shortcut help. The palette is wired at
both the app-shell level and the GrapesJS iframe keymap level so it works regardless of focus.

## Design tokens

Store settings include reusable tokens for colors, fonts, spacing, max content width, and radius.
Tokens are normalized server-side, injected into the editor preview, and prepended to published CSS
as `.ap-page` custom properties such as `--ap-color-primary`, `--ap-font-body`, and
`--ap-section-padding`. The existing `--brand-color` and `--brand-font` aliases remain for older
blocks and custom CSS.

Canvas pages should avoid relying on bare element selectors because BigCommerce themes often define
global `h1`, `a`, `button`, and section styles. Published output always includes a scoped `.ap-page`
reset before merchant CSS, and native editor styling targets generated Canvas classes by default.
Use scoped `.ap-page`/`ap-*` selectors for system CSS when custom rules are still needed.

## Media library

- Free: browse only (no uploads)
- Starter+: direct browser → R2 upload via presigned PUT URL (no bytes through Railway)
- SVG uploads are rejected; media accepts JPEG, PNG, GIF, WebP, and AVIF. Logo upload accepts JPEG,
  PNG, and WebP.
- Per-tier quotas enforced server-side by summing object sizes in the store's R2 prefix
- Delete route verifies the key starts with `stores/{storeHash}/media/` before deleting
- The media picker supports filename search, sorting by date/name/size, CDN URL copy, image
  dimension display after thumbnail load, and warnings for images larger than 1 MB. Inserted images
  still require descriptive alt text in the Content panel so accessibility checks can pass.

## Onboarding

First-run modal appears when `GET /api/settings` returns `brandColor: null`. Three steps:
1. Brand color picker with quick-pick swatches
2. Brand font selector (8 curated options)
3. Optional logo upload (presigned PUT to `stores/{storeHash}/settings/logo`)

Completing or skipping saves defaults to `/api/settings` (PUT) so the modal never re-appears.

## Billing

Monetized via BigCommerce Unified Billing. Plan changes go through the `@arcane/billing-routes` package. Canvas has no per-channel pricing — `channelPolicy: { includedChannels: 1, mode: 'none' }` on all plan definitions.

Free tier publishes pages with a "Built with Canvas" badge appended to the compiled HTML at save time.
