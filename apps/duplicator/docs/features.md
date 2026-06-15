# Page Duplicator Features

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/client/components/page-duplicator/**`, `src/client/features/**`, `src/server/**`, `lib/services/`, `types/`

## Core Features

- Copy content between BigCommerce pages using the same or different template files
- Support existing destination pages or newly created pages in the selected channel
- Three merge strategies: overwrite, append, smart (uuid-deduplication)
- Filter out `--global` regions before copy or merge
- Show source content snapshots before duplication
- Log duplication outcomes for store-level history
- Auto-snapshot destination before every copy for rollback

## Plan-Based Features

### Free

- Up to 5 total duplications
- Locked to the first channel used successfully
- Full copy only (overwrite/append/smart strategies)

### Starter

- Unlimited duplications
- History page (`/history`) backed by `DuplicationLog`
- Restore page (`/restore`) backed by `RestorePoint` — roll back any page to its pre-copy state
- Paid channel support through channel add-ons

### Pro

- Starter features
- Widget Editor (`/editor`): selective copy, drag-drop staging, rearranging
- Rearrange page (`/rearrange`): drag-and-drop reorder without a full copy
- Export / Import (`/layouts`): download layout as JSON, re-import to selected-channel pages
- SEO copy option: copies `meta_title`, `meta_description`, `search_keywords` on `pages/page`

### Plus

- Pro features
- Multi-Page Copy (`/multipage`): copy one source layout to many destination pages in one action

## Editing Features In Pro

- Stage both widgets and whole layouts
- Seed all missing top-level source widgets/layouts from the source panel into the draft
- Drag from the source panel into destination regions
- Reorder staged items inside a region
- Save the current destination draft directly

## Operational Features

- Feature home grid at `/` — all features as navigable cards with plan tier badges
- Dedicated routes for every feature under `src/client/features/`; shared `AppNav` for navigation
- Billing page and upgrade prompt with Unified Billing checkout integration
- Channel state preserved across routes via `AppShellProvider` React context

## Recommended Future Features

- Compare route: side-by-side region diff before committing a copy. Older docs mentioned this as
  active, but the current SPA route map does not register `/compare`.
- Saved layout library: store exported layouts in the app database instead of only local JSON files.
- Dry-run duplicate preview: show affected regions, widget counts, missing templates, and SEO-copy
  availability before publishing.
- Restore diff: compare a restore point with the current live page before applying it.
- Server-side jobs for multi-page copy and large layout imports.

## Billing Catalog Notes

- Plan copy, feature entitlements, prices, BigCommerce product levels, and channel add-on pricing
  are defined in `lib/billing/catalog.ts`.
- Billing routes accept legacy `tier` input and canonical `planKey` input during the migration.
- Paid channel access uses explicit selected channel IDs, with deterministic eligible-channel
  fallback only for legacy records.
