# Canvas — Task List

## In Progress / Upcoming

- [x] **Task 7 — Fix Block Drag/Drop onto Canvas** (S)
  - `src/client/components/editor/BlockPanel.tsx` — added `e.dataTransfer.setData('text', '')` to `startDrag`; updated `onDragStart` prop types on `BlockItem` and `TemplateBlockItem` to `(e: React.DragEvent) => void`
  - `src/client/components/editor/SavedBlocksPanel.tsx` — same fix applied to `SavedBlockItem`

- [x] **Task 8 — Block Category Rename + Blog Posts Category** (S)
  - `src/client/components/editor/BlockPanel.tsx` — `CATEGORY_ORDER`: `General→Content`, `Ecommerce→Marketing`, `BC Products→Products`, added `Blog Posts`; `CATEGORY_TIER_GATE`: removed old keys, Products=growth, Blog Posts ungated
  - `src/client/components/editor/blocks/content.ts` — `'General'` → `'Content'`
  - `src/client/components/editor/blocks/ecommerce.ts` — `'Ecommerce'` → `'Marketing'`
  - `src/client/components/editor/blocks/bc-product.ts` — `'BC Products'` → `'Products'`; `blog-posts` → `'Blog Posts'`

- [x] **Task 9 — Replace color pickers with `@uiw/react-color` (Sketch variant)** (M)
  - Install: `pnpm --filter @arcane/canvas add @uiw/react-color`
  - New `src/client/components/ColorInput.tsx` — shared component wrapping `<Sketch>` in a popover; props: `value`, `onChange`, `swatches?`, `compact?`
  - `src/client/components/SettingsPage.tsx` — replace 6 native `type="color"` inputs (brand color + 5 design token colors) with `<ColorInput>`
  - `src/client/components/OnboardingModal.tsx` — replace 1 native picker; pass 6 quick-pick hex values as `swatches`
  - `src/client/components/editor/StylePanel.tsx` — replace `ColorPicker` component (~line 645) and `ColorSwatch` component (~line 667) with `<ColorInput>` / `<ColorInput compact>`; pass brand token colours as swatches

- [x] **Task 10 — CSS Animations panel in editor (Phase 1: on-load + Phase 2: scroll-triggered)** (M-L)
  - New `src/client/components/editor/animations.ts` — `ANIMATION_CSS` static string (7 `@keyframes` + `[data-ap-animation]` selectors using CSS vars for duration/delay/easing), `ANIMATION_PRESETS` array
  - New `src/client/components/editor/AnimationPanel.tsx` — preset select, trigger (On load / On scroll), duration, delay, easing controls; reads/writes `data-ap-animation*` attrs on selected component (same pattern as `ResponsiveVisibilityPanel.tsx`)
  - `src/client/components/editor/RightSidebar.tsx` — add Animations section rendering `<AnimationPanel>`
  - `src/client/components/editor/Editor.tsx` — add `ANIMATION_CSS` to `canvas.styles` for editor preview
  - `src/server/routes/project-routes.ts` — prepend `ANIMATION_CSS` to `compiledCss` at publish time
  - `runtime/ap-editor-v1.js` — add Intersection Observer block for `[data-ap-animation-trigger="scroll"]` → adds `is-visible` class on viewport entry (one-shot, then disconnects)
  - `lib/sanitize.ts` — add comment noting `animation`/`@keyframes`/`transition` pass through intentionally (no code change needed)

- [x] **Task 11 — Fix remaining block drag/drop failures (FAQ, Announcement Bar, Countdown Timer)** (S-M)
  - **Root cause:** GrapesJS marks `<button>` as non-droppable by default; blocks whose HTML root has `<button>` as a direct/near-direct child are silently rejected on drop
  - `src/client/components/editor/blocks/ecommerce.ts` — add `editor.Components.addType()` registrations for `ap-announcement`, `ap-faq`, `ap-countdown` with `droppable: false, draggable: true` on root and button children; add `const cm = editor.Components` alias
  - **Countdown Timer fix:** replace hardcoded `data-ap-end="${new Date(Date.now() + ...).toISOString()}"` (stale at module load) with `data-ap-end=""` + a `date` trait on the component type so merchants set the end date via Traits panel
  - No server or publish-transforms changes needed

## Completed

- [x] **Task 1 — PagePicker: Status Badge + Last Published Date** (S)
  - `src/client/components/PagePicker.tsx` — `CanvasProjectBadges`: added status badge (`draft`/`published`/`conflict`) with `AlertTriangle` icon for conflicts, and rendered `lastPublishedAt` as visible inline `<time>` element
  - Narrowed `CanvasPageMetadata.status` type from `string` to `'draft' | 'published' | 'conflict'`

- [x] **Task 2 — Command Palette Expansion** (S)
  - `src/client/components/editor/CommandPalette.tsx` — added 5 commands: Lock/Unlock, Show/Hide, Rename Layer, Page Options, Open Settings; tracks `isLocked`/`isHidden` state
  - `src/client/components/editor/EditorPage.tsx` — wired `onOpenPageOptions` → `handleRailPanelChange('page-options')` and `onOpenSettings` → `/settings`

- [x] **Task 3 — Single Category Showcase Block** (S-M)
  - `src/client/components/editor/blocks/thumbnails.ts` — added `THUMB_CATEGORY_SHOWCASE`
  - `src/client/components/editor/blocks/bc-product.ts` — added `ap-category-showcase` component type + block with single `data-ap-category-id` trait
  - `lib/publish-transforms.ts` — collects singular `data-ap-category-id`, added `renderCategoryShowcase()` helper and transform pass
  - `src/client/components/editor/page-quality.ts` — added catalog error check for empty `data-ap-category-id`

- [x] **Task 4 — Featured Products with Sort Block** (M)
  - `lib/services/bigcommerce.ts` — added `getProductsSorted()` + `FeaturedProductSort` type, maps sort to BC v3 query params
  - `src/client/components/editor/blocks/thumbnails.ts` — added `THUMB_FEATURED_PRODUCTS`
  - `src/client/components/editor/blocks/bc-product.ts` — added `ap-featured-products` component type + block with sort/limit/heading traits
  - `lib/publish-transforms.ts` — collects featured nodes before early-return, added `renderFeaturedProductsGrid()` helper and sort-driven sequential fetch pass

- [x] **Task 5 — Quality Checklist Quick-Win Hint** (S)
  - `src/client/components/editor/PublishChecklistModal.tsx` — added `QuickWinHint` component with amber styling, first-match hints for alt text / placeholder copy / broken links

- [x] **Task 6 — "My Styles" Store Class Library in Settings** (M)
  - `src/client/components/SettingsPage.tsx` — added `StoreClassLibrary` section component with inline rename (PATCH) and delete (DELETE) against existing `/api/classes` routes
